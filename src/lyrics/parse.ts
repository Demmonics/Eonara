import { parseLrc } from './lrc'
import { parseLyricsfile } from './lyricsfile'
import { parseTtml } from './ttml'
import { plainResult } from './timing'
import { unavailable, type LyricsFormat, type LyricsResult } from './types'

export const MAX_LYRIC_BYTES = 256_000
export const LYRIC_SIZE_ERROR = 'Lyric text exceeds the supported size (256,000 UTF-8 bytes).'

/** Parses local or provider text. Untimed text stays untimed by default. */
export function parseLyrics(source: string, format: LyricsFormat, options?: { durationMs?: number | undefined }): LyricsResult {
  if (new TextEncoder().encode(source).byteLength > MAX_LYRIC_BYTES) return unavailable(LYRIC_SIZE_ERROR)
  const durationMs = options?.durationMs
  const duration = Number.isFinite(durationMs) && durationMs! > 0 ? Math.round(durationMs!) : undefined
  const text = source.replace(/^\uFEFF/, '')
  switch (format) {
    case 'lrc': case 'standard-lrc': case 'enhanced-lrc': return parseLrc(text, duration)
    case 'ttml': return parseTtml(text, duration)
    case 'lyricsfile': return parseLyricsfile(text, duration)
    case 'plain': return plainResult(text)
    default: return unavailable('Unsupported lyric format.')
  }
}
