import { describe, expect, it, beforeEach } from 'vitest'
import { defaults, loadSettings } from '../model'
import { cacheKey, clearLyricsCache, getCached, setCached } from './cache'
import {
  acceptGeneratedSegment,
  buildLiveCaptionDocument,
  detectDigitalSilenceWindow,
  DRM_SILENCE_MESSAGE,
  GENERATED_CAPTION_BADGE,
  MAX_TRANSIENT_CUES,
  shouldActivateLiveCaptions,
  type LiveCaptionSegment,
} from './liveCaptions'

const cleanSegment = (over: Partial<LiveCaptionSegment> = {}): LiveCaptionSegment => ({
  id: 1,
  startMs: 1200,
  endMs: 2800,
  text: 'Neon reflections across the glass',
  avgLogprob: -0.38,
  noSpeechProb: 0.08,
  compressionRatio: 1.32,
  vadProb: 0.91,
  timingQuality: 'generated-asr',
  ...over,
})

describe('Opt-in live captioning fallback (P4)', () => {
  beforeEach(() => {
    clearLyricsCache()
  })

  it('defaults liveCaptions strictly to false (opt-in only)', () => {
    expect(defaults.liveCaptions).toBe(false)
    expect(loadSettings().liveCaptions).toBe(false)
  })

  it('never caches generated-asr results in authentic LRCLIB storage', () => {
    const doc = buildLiveCaptionDocument([cleanSegment()])!
    expect(doc.quality).toBe('generated-asr')
    const key = cacheKey({ title: 'Instrumental Dub', artist: 'Unknown Artist', durationMs: 190000 })
    setCached(key, doc)
    expect(getCached(key)).toBeUndefined()
  })

  it('gates Silero VAD and Whisper/Moonshine hallucination thresholds strictly', () => {
    expect(acceptGeneratedSegment(cleanSegment())).toBe(true)
    expect(acceptGeneratedSegment(cleanSegment({ vadProb: 0.34 }))).toBe(false)
    expect(acceptGeneratedSegment(cleanSegment({ avgLogprob: -1.16 }))).toBe(false)
    expect(acceptGeneratedSegment(cleanSegment({ noSpeechProb: 0.66 }))).toBe(false)
    expect(acceptGeneratedSegment(cleanSegment({ compressionRatio: 2.41 }))).toBe(false)
    expect(acceptGeneratedSegment(cleanSegment({ text: '   ' }))).toBe(false)
    expect(acceptGeneratedSegment(cleanSegment({ timingQuality: 'word' }))).toBe(false)
    expect(acceptGeneratedSegment(cleanSegment({ endMs: 1200 }))).toBe(false)
  })

  it('bounds transient caption cues and preserves non-overlapping generated-asr provenance', () => {
    const segments: LiveCaptionSegment[] = Array.from({ length: 10 }, (_, i) =>
      cleanSegment({
        id: i + 1,
        startMs: i * 1500,
        endMs: i * 1500 + 2100,
        text: `Line ${i + 1}`,
      }),
    )
    // Inject a hallucination that must be dropped.
    segments.push(cleanSegment({ id: 99, startMs: 20000, endMs: 21500, vadProb: 0.1, text: 'phantom' }))

    const doc = buildLiveCaptionDocument(segments)!
    expect(doc.quality).toBe('generated-asr')
    expect(doc.message).toBe(GENERATED_CAPTION_BADGE)
    expect(doc.lines.length).toBe(MAX_TRANSIENT_CUES)
    expect(doc.lines.every(line => line.timingOrigin === 'generated-asr')).toBe(true)
    expect(doc.lines.some(line => line.text === 'phantom')).toBe(false)
    for (let i = 0; i < doc.lines.length - 1; i++) {
      expect(doc.lines[i]!.endMs).toBeLessThanOrEqual(doc.lines[i + 1]!.startMs)
    }
  })

  it('only activates when opted-in, live playing, and authentic lyrics are unavailable', () => {
    expect(shouldActivateLiveCaptions({
      liveCaptionsEnabled: false, demo: false, rehearsal: false, playing: true, authenticQuality: 'unavailable',
    })).toBe(false)
    expect(shouldActivateLiveCaptions({
      liveCaptionsEnabled: true, demo: true, rehearsal: false, playing: true, authenticQuality: 'unavailable',
    })).toBe(false)
    expect(shouldActivateLiveCaptions({
      liveCaptionsEnabled: true, demo: false, rehearsal: true, playing: true, authenticQuality: 'unavailable',
    })).toBe(false)
    expect(shouldActivateLiveCaptions({
      liveCaptionsEnabled: true, demo: false, rehearsal: false, playing: false, authenticQuality: 'unavailable',
    })).toBe(false)
    for (const q of ['word', 'line', 'estimated', 'plain', 'instrumental'] as const) {
      expect(shouldActivateLiveCaptions({
        liveCaptionsEnabled: true, demo: false, rehearsal: false, playing: true, authenticQuality: q,
      })).toBe(false)
    }
    expect(shouldActivateLiveCaptions({
      liveCaptionsEnabled: true, demo: false, rehearsal: false, playing: true, authenticQuality: 'unavailable',
    })).toBe(true)
    expect(shouldActivateLiveCaptions({
      liveCaptionsEnabled: true, demo: false, rehearsal: false, playing: true, authenticQuality: undefined,
    })).toBe(true)
  })

  it('detects sustained digital silence (< -75 dBFS > 2.5s while playing) for PUMA DRM fallback', () => {
    expect(DRM_SILENCE_MESSAGE).toContain('protected audio stream')
    let acc = detectDigitalSilenceWindow(-92, 1000, true, 0)
    expect(acc).toEqual({ triggered: false, silentMs: 1000 })
    acc = detectDigitalSilenceWindow(-92, 1000, true, acc.silentMs)
    expect(acc).toEqual({ triggered: false, silentMs: 2000 })
    acc = detectDigitalSilenceWindow(-92, 700, true, acc.silentMs)
    expect(acc.triggered).toBe(true)
    expect(acc.silentMs).toBe(2700)

    // Paused resets cleanly and audible samples reset cleanly.
    expect(detectDigitalSilenceWindow(-92, 1000, false, acc.silentMs)).toEqual({ triggered: false, silentMs: 0 })
    expect(detectDigitalSilenceWindow(-18, 500, true, acc.silentMs)).toEqual({ triggered: false, silentMs: 0 })
  })
})
