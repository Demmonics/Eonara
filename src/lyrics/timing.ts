import { unavailable, type LyricsResult } from './types'
import { segmentWords, wordWeight } from './segmentation'

export interface RawCue {
  startMs: number
  endMs?: number | undefined
  text: string
  words?: RawCue[] | undefined
}

export function timedResult(raw: RawCue[], durationMs?: number): LyricsResult {
  // Copy before sorting. Equal-start and overlapping cues are legitimate
  // translations/duets; preserve stable source order and authentic boundaries.
  const cues = raw.filter(c => Number.isFinite(c.startMs) && c.startMs >= 0
    && (c.endMs === undefined || (Number.isFinite(c.endMs) && c.endMs > c.startMs)))
    .sort((a, b) => a.startMs - b.startMs)
  let nextStart = Infinity
  const lines = cues.map((cue, i) => {
    const { startMs, text } = cue
    return { startMs, endMs: startMs, text, i }
  })
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i]!
    if (lines[i + 1] && lines[i + 1]!.startMs > line.startMs) nextStart = lines[i + 1]!.startMs
    const cue = cues[i]!
    const wordBoundary = cue.words?.reduce((last, word) => Number.isFinite(word.startMs) && word.startMs >= line.startMs
      && (word.endMs === undefined || (Number.isFinite(word.endMs) && word.endMs > word.startMs))
      ? Math.max(last, word.endMs ?? word.startMs + 1) : last, line.startMs)
    const inferred = Number.isFinite(nextStart) ? nextStart : Number.isFinite(durationMs) && (durationMs ?? 0) > line.startMs ? durationMs! : line.startMs + 4000
    line.endMs = cue.endMs ?? Math.max(inferred, wordBoundary ?? 0)
  }
  const visible = lines.filter(({ text }) => text.trim()).map(({ i, ...line }) => {
    const rawWords = cues[i]!.words
    if (!rawWords?.length) return line
    let cursor = 0, previousStart = line.startMs
    // Validate spans individually. A missing/malformed neighbour must not erase
    // valid authentic coverage and cause the estimator to replace it wholesale.
    const words = rawWords.flatMap((word, j) => {
      const endMs = word.endMs ?? rawWords.slice(j + 1).find(next =>
        Number.isFinite(next.startMs) && next.startMs > word.startMs)?.startMs ?? line.endMs
      const text = word.text.trim()
      const from = text ? line.text.indexOf(text, cursor) : -1
      if (from < 0 || !Number.isFinite(word.startMs) || !Number.isFinite(endMs)
        || word.startMs < previousStart || word.startMs < line.startMs
        || endMs <= word.startMs || endMs > line.endMs) return []
      cursor = from + text.length
      previousStart = word.startMs
      return [{startMs:word.startMs,endMs,text:word.text}]
    })
    return words.length ? { ...line, words } : line
  })
  return visible.length
    ? { lines: visible, quality: visible.some(line => 'words' in line
      && line.words?.some(word => segmentWords(word.text).length === 1)) ? 'word' : 'line' }
    : unavailable('No timed lyrics in the file.')
}

export function plainResult(source: string): LyricsResult {
  const lines = source.replace(/^\uFEFF/, '').trim().split(/\r\n?|\n/).map(text => ({ startMs: 0, endMs: 0, text }))
  return lines.some(line => line.text.trim()) ? { lines, quality: 'plain' } : unavailable('No lyrics in the file.')
}

/** Presentation-time estimate inside synchronized line boundaries only.
 * Authentic (including partial) word lists are never rewritten. No audio access.
 * Long provider intervals are capped rather than stretched across instrumentals.
 */
export function estimateLyrics(result: LyricsResult, _durationMs?: number): LyricsResult {
  if (!['line', 'word', 'estimated'].includes(result.quality)) return result
  let changed = false
  const lines = result.lines.map(line => {
    if (line.words?.length || !Number.isFinite(line.startMs) || !Number.isFinite(line.endMs) || line.endMs <= line.startMs) return line
    const units = segmentWords(line.text)
    if (!units.length) return line
    const weights = units.map(u => wordWeight(u.text))
    const total = weights.reduce((a, b) => a + b, 0)
    // 90ms floor when feasible; rapid delivery compresses proportionally.
    // Per-word mass is bounded to prevent one spelling swallowing the phrase.
    const span = Math.min(line.endMs - line.startMs, Math.max(1200, units.length * 720))
    if (span < units.length) return line // No positive integer intervals exist.
    const floor = Math.min(90, span / units.length)
    const remaining = span - floor * units.length
    let cursor = line.startMs
    const words = units.map((unit, i) => {
      const startMs = Math.round(cursor)
      cursor += Math.min(1400, floor + remaining * weights[i]! / total)
      return { text: unit.text, startMs, endMs: Math.round(cursor), timingOrigin: 'estimated' as const }
    })
    changed = true
    return { ...line, words }
  })
  if (!changed) return result
  const source = lines.some(line => line.words?.some(word => word.timingOrigin !== 'estimated'))
  return { ...result, lines, quality: source ? 'word' : 'estimated',
    message: source ? 'Mixed timing: source word spans plus estimated words on line-only cues.'
      : 'Estimated words from synchronized lines; not provider word synchronization. Turn off in Player settings.' }
}

/** Content-free coverage for diagnostics/UI; a document-wide "word" flag does
 * not imply every line/word is synchronized. Timing remains per source span.
 */
const coverageCache = new WeakMap<LyricsResult, { sourceWordSpans: number; estimatedWords: number; lineOnlyLines: number; partialLines: number }>()
export function timingCoverage(result: LyricsResult) {
  const cached = coverageCache.get(result)
  if (cached) return cached
  const coverage = { sourceWordSpans: 0, estimatedWords: 0, lineOnlyLines: 0, partialLines: 0 }
  coverageCache.set(result, coverage)
  if (!['word','line','estimated'].includes(result.quality)) return coverage
  for (const line of result.lines) {
    const units = segmentWords(line.text)
    let cursor = 0
    const spans = (line.words ?? []).flatMap(word => {
      const text = word.text.trim()
      const from = text ? line.text.indexOf(text, cursor) : -1
      if (from < 0) return []
      const to = from + text.length
      cursor = to
      if (word.timingOrigin === 'estimated') coverage.estimatedWords++
      else if (segmentWords(text).length === 1) coverage.sourceWordSpans++
      else return []
      return [{from,to}]
    })
    const covered = units.filter(unit => spans.some(span => span.from < unit.to && span.to > unit.from)).length
    if (!covered) coverage.lineOnlyLines++
    else if (covered < units.length) coverage.partialLines++
  }
  return coverage
}
