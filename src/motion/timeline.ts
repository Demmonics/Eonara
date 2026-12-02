import type { LyricLine, LyricWord } from './types'
import { segmentWords } from '../lyrics/segmentation'

export function upperBound<T extends LyricWord>(items: readonly T[], t: number): number {
  let a = 0, b = items.length
  while (a < b) {
    const m = (a + b) >>> 1
    if (items[m].startMs <= t) a = m + 1
    else b = m
  }
  return a
}

export interface Token extends LyricWord {
  startMs: number
  id: string
  tokenIndex: number
  from: number
  to: number
  /** A presentation onset is never an authoritative/estimated/generated singing cue. */
  origin?: 'source-word' | 'estimated' | 'generated-asr' | 'presentation'
  sourceSpan?: readonly [number, number]
}

export interface Cue extends LyricLine {
  id: string
  index: number
  tokens: readonly Token[]
  timed: boolean
  rtl: boolean
  mixed: boolean
  prefixEnd: number
  timingQuality?: 'word' | 'estimated' | 'generated-asr' | 'line' | 'mixed'
}

export const rtlScript = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u
const strongLtr = /[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Devanagari}\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
const lineBreaks = new Intl.Segmenter(undefined, { granularity: 'word' })

export function safePieces(text: string): string[] {
  return Array.from(graphemes.segment(text), ({ segment }) => segment)
}

export function breakPoints(text: string): number[] {
  return Array.from(lineBreaks.segment(text), ({ index, segment }) => index + segment.length)
}

function alignTokens(line: LyricLine, cueIndex: number): Token[] {
  const tokens: Token[] = []
  let cursor = 0
  const boundaries = new Set(Array.from(graphemes.segment(line.text), ({ index }) => index))
  boundaries.add(line.text.length)
  const lower = line.text.toLowerCase()
  for (const word of line.words ?? []) {
    const text = word.text.trim()
    if (!text || !Number.isFinite(word.startMs) || !Number.isFinite(word.endMs)) continue
    const startMs = Math.max(line.startMs, word.startMs)
    const endMs = Math.min(line.endMs, word.endMs)
    if (endMs <= startMs || startMs < (tokens.at(-1)?.startMs ?? -Infinity)) continue
    let from = line.text.indexOf(text, cursor)
    if (from < 0 && lower.length === line.text.length) from = lower.indexOf(text.toLowerCase(), cursor)
    const to = from + text.length
    if (from < 0 || !boundaries.has(from) || !boundaries.has(to)) continue
    // A timestamped span may be a phrase, not a linguistic word. Split its
    // geometry but keep exactly the same authentic interval on every child.
    const pieces = segmentWords(line.text.slice(from, to))
    for (const unit of pieces) {
      const tokenIndex = tokens.length
      tokens.push({
        id: `c${cueIndex}:t${tokenIndex}`, tokenIndex, startMs, endMs,
        text: unit.text, from: from + unit.from, to: from + unit.to,
        origin: pieces.length > 1 ? 'presentation' : word.timingOrigin ?? 'source-word',
        sourceSpan: [word.startMs, word.endMs],
      })
    }
    cursor = to
  }
  return tokens
}

export function buildTimeline(lines: readonly LyricLine[]): Cue[] {
  let prefixEnd = -Infinity
  return lines
    .filter(line => line.text.trim() && Number.isFinite(line.startMs) && Number.isFinite(line.endMs) && line.endMs > line.startMs)
    .slice()
    .sort((a, b) => a.startMs - b.startMs)
    .map((line, index) => {
      const words = alignTokens(line, index)
      const units = segmentWords(line.text)
      // Untimed units get a short line-entry cascade, not a singing estimate.
      // No token from this cascade can become active or produce a word mask.
      const entrance = Math.min(900, (line.endMs - line.startMs) * .28)
      const tokens = units.map((unit, i): Token => {
        const covered = words.filter(word => word.from < unit.to && word.to > unit.from)
        const source = covered[0]
        if (source) return { ...source, ...unit, endMs: covered.at(-1)!.endMs,
          id: `c${index}:t${i}`, tokenIndex: i }
        const startMs = line.startMs + Math.round(entrance * i / Math.max(1, units.length - 1))
        return { ...unit, id: `c${index}:t${i}`, tokenIndex: i,
          startMs, endMs: line.endMs, origin: 'presentation' }
      })
      // Partial coverage: put an explicitly non-synchronized entry cascade in
      // the available hole, rather than stealing focus from a genuine word at
      // its onset. Source intervals are never moved or replaced.
      if (words.length) for (let i = 0; i < tokens.length;) {
        if (tokens[i].origin !== 'presentation' || tokens[i].sourceSpan) { i++; continue }
        let end = i + 1
        while (end < tokens.length && tokens[end].origin === 'presentation' && !tokens[end].sourceSpan) end++
        const previous = tokens[i - 1], next = tokens[end]
        const right = next?.startMs ?? line.endMs
        let left = previous ? Math.min(right, previous.endMs) : line.startMs
        if (!next && left >= right) left = Math.max(previous?.startMs ?? line.startMs, right - entrance)
        const span = Math.min(900, Math.max(0, right - left))
        for (let k = i; k < end; k++) tokens[k].startMs = Math.round(left + span * (k - i) / (end - i))
        i = end
      }
      const rtl = rtlScript.test(line.text), mixed = rtl && strongLtr.test(line.text)
      prefixEnd = Math.max(prefixEnd, line.endMs)
      return {
        ...line,
        id: `c${index}`,
        index,
        prefixEnd,
        rtl,
        mixed,
        timed: words.some(w => w.origin !== 'presentation'),
        timingQuality: words.some(w => w.origin !== 'presentation')
          ? words.every(w => w.origin === 'estimated') ? 'estimated'
          : words.every(w => w.origin === 'generated-asr') ? 'generated-asr'
          : tokens.some(w => w.origin !== 'source-word') ? 'mixed' : 'word'
          : 'line',
        tokens,
      }
    })
}

export function findCue(cues: readonly Cue[], t: number): Cue | undefined {
  for (let i = upperBound(cues, t) - 1; i >= 0 && cues[i].prefixEnd > t; i--) {
    if (t < cues[i].endMs) return cues[i]
  }
  return undefined
}

/** Presentation-only bridge. Never changes source timing or selects a future cue.
 * A known next onset must be within 2600 ms; longer rests and the final tail clear.
 */
export function displayCue(cues: readonly Cue[], t: number): Cue | undefined {
  const active = findCue(cues, t)
  if (active || !Number.isFinite(t)) return active
  const i = upperBound(cues, t) - 1
  const previous = cues[i], next = cues[i + 1]
  return previous && next && next.startMs - previous.endMs <= 2600
    && t >= previous.endMs ? previous : undefined
}

/** Return cues within a deterministic history window ending at `cueIndex` inside `maxAgeMs`. */
export function cueWindow(cues: readonly Cue[], cueIndex: number, timeMs: number, maxCues = 5, maxAgeMs = 12_000): Cue[] {
  const out: Cue[] = []
  for (let i = Math.max(0, cueIndex - maxCues + 1); i <= cueIndex; i++) {
    const c = cues[i]
    if (!c) continue
    if (i === cueIndex || timeMs - c.endMs <= maxAgeMs) out.push(c)
  }
  return out
}

export function tokenIndex(cue: Cue, t: number): number {
  return Math.max(0, upperBound(cue.tokens, t) - 1)
}

export function activeToken(cue: Cue, t: number): Token | undefined {
  let i = upperBound(cue.tokens, t) - 1
  if (t < cue.startMs || t >= cue.endMs) return undefined
  for (; i >= 0; i--) if (cue.tokens[i].origin !== 'presentation' && t < cue.tokens[i].endMs) return cue.tokens[i]
  return undefined
}

export const clamp = (n: number, l = 0, h = 1) => Math.min(h, Math.max(l, n))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (t: number) => { const x = clamp(t); return x * x * (3 - 2 * x) }
export const smoother = (t: number) => { const x = clamp(t); return x * x * x * (x * (x * 6 - 15) + 10) }
export const settle = (t: number) => { const x = clamp(t); return 1 - (1 - x) ** 3 }
export const impulse = (t: number) => { const x = clamp(t); return 1 - (1 - x) ** 4 }
export const spring = (t: number) => { const x = clamp(t); return 1 - (1 - x) ** 3 * Math.cos(x * 5.2) }
/** Spring-shaped approach with zero-slope settle; weights below .5 do not overshoot unity. */
export const recoil = (t: number, weight = .28) => mix(settle(t), spring(t), clamp(weight))

/**
 * Windowed 2nd-order underdamped step response with C2 quintic settle tail on [0.78, 1].
 * Normalized so peak occurs near u = 0.45:
 *   zeta = 0.73   -> ~+3.49% overshoot
 *   zeta = 0.6901 -> ~+5.00% overshoot
 *   zeta = 0.62   -> ~+8.35% overshoot
 */
export function overshootImpulse(u: number, zeta = .6901): number {
  const x = clamp(u)
  if (x <= 0) return 0
  if (x >= 1) return 1
  const z = clamp(zeta, .35, .98)
  const sq = Math.sqrt(Math.max(1e-6, 1 - z * z))
  const wn = Math.PI / (.45 * sq)
  const wd = wn * sq
  const decay = Math.exp(-z * wn * x)
  const raw = 1 - decay * (Math.cos(wd * x) + (z / sq) * Math.sin(wd * x))
  if (x <= .78) return raw
  return mix(raw, 1, smoother((x - .78) / .22))
}

/** Exact analytic derivative d/du overshootImpulse(u, zeta) over (0, 1). */
export function overshootSlope(u: number, zeta = .6901): number {
  if (u <= 0 || u >= 1) return 0
  const z = clamp(zeta, .35, .98)
  const sq = Math.sqrt(Math.max(1e-6, 1 - z * z))
  const wn = Math.PI / (.45 * sq)
  const wd = wn * sq
  const decay = Math.exp(-z * wn * u)
  const raw = 1 - decay * (Math.cos(wd * u) + (z / sq) * Math.sin(wd * u))
  const rawSlope = (wn / sq) * decay * Math.sin(wd * u)
  if (u <= .78) return rawSlope
  const w = (u - .78) / .22
  const blend = smoother(w)
  const dBlend = (30 * w * w * (1 - w) * (1 - w)) / .22
  return rawSlope * (1 - blend) + (1 - raw) * dBlend
}

export function hash(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

export function rand(seed: number, slot: number): number {
  let h = seed ^ Math.imul(slot + 1, 0x9e3779b1)
  h = Math.imul(h ^ (h >>> 16), 0x21f0aaad)
  h = Math.imul(h ^ (h >>> 15), 0x735a2d97)
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296
}
