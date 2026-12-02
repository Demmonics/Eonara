import type { LyricLine, LyricsQuality, LyricsResult } from './types'

export type CaptionStatusState =
  | 'idle'
  | 'listening'
  | 'active'
  | 'drm-silent'
  | 'unsupported'
  | 'model-missing'
  | 'error'

export interface LiveCaptionStatus {
  enabled: boolean
  state: CaptionStatusState
  targetProcess?: string | null
  targetPid?: number | null
  message: string
  modelAvailable: boolean
  minWindowsBuildSupported: boolean
  osBuild: number
  drmSilenceDetected: boolean
}

export interface LiveCaptionSegment {
  id: number
  startMs: number
  endMs: number
  text: string
  avgLogprob: number
  noSpeechProb: number
  compressionRatio: number
  vadProb: number
  timingQuality: 'generated-asr' | string
}

export const GENERATED_CAPTION_BADGE = 'Generated Captions · Local AI'
export const DRM_SILENCE_MESSAGE =
  'Live audio capture unavailable (protected audio stream or muted output)'
export const DRM_SILENCE_DBFS_THRESHOLD = -75
export const DRM_SILENCE_TRIGGER_MS = 2_500
export const MAX_TRANSIENT_CUES = 6

export const VAD_MIN_PROB = 0.35
export const MIN_AVG_LOGPROB = -1.15
export const MAX_NO_SPEECH_PROB = 0.65
export const MAX_COMPRESSION_RATIO = 2.4

/**
 * Gates Silero VAD and Whisper/Moonshine confidence markers so instrumental loops
 * or breath noise never appear as fabricated lyrics.
 */
export function acceptGeneratedSegment(segment: LiveCaptionSegment): boolean {
  if (segment.timingQuality !== 'generated-asr') return false
  if (!segment.text || !segment.text.trim()) return false
  if (!Number.isFinite(segment.startMs) || !Number.isFinite(segment.endMs)) return false
  if (segment.startMs < 0 || segment.endMs <= segment.startMs) return false
  if (
    !Number.isFinite(segment.vadProb) ||
    !Number.isFinite(segment.avgLogprob) ||
    !Number.isFinite(segment.noSpeechProb) ||
    !Number.isFinite(segment.compressionRatio)
  ) {
    return false
  }
  return (
    segment.vadProb >= VAD_MIN_PROB &&
    segment.avgLogprob >= MIN_AVG_LOGPROB &&
    segment.noSpeechProb <= MAX_NO_SPEECH_PROB &&
    segment.compressionRatio <= MAX_COMPRESSION_RATIO
  )
}

/**
 * Mirrors Rust PUMA DRM digital-silence accumulation (-75 dBFS for > 2.5s while playing)
 * cleanly for shared frontend tests and diagnostics consistency.
 */
export function detectDigitalSilenceWindow(
  rmsDbfs: number,
  chunkMs: number,
  playing: boolean,
  prevSilentMs: number,
): { triggered: boolean; silentMs: number } {
  if (!playing || !Number.isFinite(chunkMs) || chunkMs <= 0) {
    return { triggered: false, silentMs: 0 }
  }
  if (!Number.isFinite(rmsDbfs) || rmsDbfs < DRM_SILENCE_DBFS_THRESHOLD) {
    const silentMs = Math.max(0, prevSilentMs) + chunkMs
    return { triggered: silentMs > DRM_SILENCE_TRIGGER_MS, silentMs }
  }
  return { triggered: false, silentMs: 0 }
}

/**
 * Strict opt-in fallback rule: generated captions NEVER activate in Demo/Rehearsal,
 * while paused, when opt-in toggle is off, or when any authentic/imported/instrumental
 * track result exists.
 */
export function shouldActivateLiveCaptions(opts: {
  liveCaptionsEnabled: boolean
  demo: boolean
  rehearsal: boolean
  playing: boolean
  authenticQuality?: LyricsQuality
}): boolean {
  if (!opts.liveCaptionsEnabled || opts.demo || opts.rehearsal || !opts.playing) return false
  return !opts.authenticQuality || opts.authenticQuality === 'unavailable'
}

/**
 * Builds a rolling, bounded transient caption document (`<= 6` cues) strictly stamped
 * `quality: 'generated-asr'`. Caller must never write this output into `cache.ts`.
 */
export function buildLiveCaptionDocument(
  segments: readonly LiveCaptionSegment[],
): LyricsResult | undefined {
  const accepted = segments
    .filter(acceptGeneratedSegment)
    .slice(-MAX_TRANSIENT_CUES)
    .sort((a, b) => a.startMs - b.startMs)

  if (!accepted.length) return undefined

  const lines: LyricLine[] = accepted.map((seg, idx) => {
    const next = accepted[idx + 1]
    const clampedEnd = next && next.startMs > seg.startMs
      ? Math.min(seg.endMs, next.startMs)
      : seg.endMs
    return {
      startMs: seg.startMs,
      endMs: Math.max(seg.startMs + 120, clampedEnd),
      text: seg.text.trim(),
      timingOrigin: 'generated-asr',
    }
  })

  return {
    lines,
    quality: 'generated-asr',
    source: 'Local Audio AI',
    message: GENERATED_CAPTION_BADGE,
  }
}
