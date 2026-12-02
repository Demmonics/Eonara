import { describe, expect, it } from 'vitest'
import { estimateLyrics, parseLyrics, timingCoverage } from './index'
import { graphemeCount, segmentWords, wordWeight } from './segmentation'
import { activeToken, buildTimeline, displayCue, findCue } from '../motion/timeline'
import type { LyricsResult } from './types'

const texts = [
  'Moonlight gathers by the quiet river.',
  'Raaste mein hawa aur ek naya ghar',
  'खिड़की से सूरज और हवा आए',
  'यह रास्ता leads us home',
  'نعود إلى البيت تحت القمر',
  '静かな川に月が映る', '별빛 아래 집으로',
  'Cafe\u0301 👩🏽‍🚀 family 👨‍👩‍👧‍👦 rises!',
  'Again, again, again!', 'Go', 'one '.repeat(160).trim(),
]

describe('Live lyric timing and linguistic/presentation separation', () => {
  for (const text of texts) it(`segments and estimates intact clusters: ${text.slice(0, 35)}`, () => {
    const raw: LyricsResult = { quality: 'line', lines: [{ text, startMs: 1200, endMs: 5300 }] }
    const units = segmentWords(text)
    const boundaries = new Set(Array.from(new Intl.Segmenter(undefined, {granularity:'grapheme'}).segment(text), s => s.index))
    boundaries.add(text.length)
    for (const unit of units) {
      expect(boundaries.has(unit.from) && boundaries.has(unit.to)).toBe(true)
      expect(text.slice(unit.from, unit.to)).toBe(unit.text)
    }
    const estimated = estimateLyrics(raw)
    expect(estimated).toEqual(estimateLyrics(raw))
    expect(estimated.quality).toBe('estimated')
    expect(raw.lines[0].words).toBeUndefined()
    const words = estimated.lines[0].words!
    expect(words.length).toBe(units.length)
    for (let i = 0; i < words.length; i++) {
      expect(words[i].timingOrigin).toBe('estimated')
      expect(words[i].startMs).toBeGreaterThanOrEqual(i ? words[i - 1].endMs : 1200)
      expect(words[i].endMs).toBeGreaterThan(words[i].startMs)
      expect(words[i].endMs).toBeLessThanOrEqual(5300)
      expect(words[i].endMs - words[i].startMs).toBeLessThanOrEqual(1400)
    }
    const [line] = buildTimeline(raw.lines)
    expect(line.timed).toBe(false)
    expect(line.tokens.length).toBe(units.length)
    expect(activeToken(line, 2000)).toBeUndefined()
    expect(line.tokens.every(t => t.origin === 'presentation')).toBe(true)
    const [timed] = buildTimeline(estimated.lines)
    expect(timed.timingQuality).toBe('estimated')
    expect(activeToken(timed, 1200)?.origin).toBe('estimated')
  })

  it('compares uniform and weighted allocation, compresses rapid lines and caps held tails', () => {
    expect(wordWeight('extraordinary,')).toBeGreaterThan(wordWeight('a'))
    expect(graphemeCount('👨‍👩‍👧‍👦')).toBe(1)
    for (const endMs of [120, 500, 60_000]) {
      const result = estimateLyrics({quality:'line', lines:[{text:'a river, extraordinary light',startMs:0,endMs}]})
      const w = result.lines[0].words!
      expect(w.at(-1)!.endMs).toBeLessThanOrEqual(Math.min(endMs, 4 * 720))
      expect(w.every(t => t.endMs > t.startMs)).toBe(true)
      if (endMs > 500) expect(new Set(w.map(t => t.endMs - t.startMs)).size).toBeGreaterThan(1)
    }
  })

  it('keeps genuine and partial timing untouched in mixed documents', () => {
    const source = parseLyrics('[00:01]<00:01>Moon <00:01.4>river<00:02>\n[00:03]Hawa takes us home', 'lrc')
    const sourceWords = structuredClone(source.lines[0].words)
    const mixed = estimateLyrics(source)
    expect(mixed.quality).toBe('word')
    expect(mixed.message).toContain('Mixed')
    expect(mixed.lines[0].words).toEqual(sourceWords)
    expect(mixed.lines[1].words!.every(w => w.timingOrigin === 'estimated')).toBe(true)
    const partial: LyricsResult = {quality:'word',lines:[{text:'Moon by the river',startMs:0,endMs:2000,
      words:[{text:'Moon',startMs:100,endMs:400},{text:'river',startMs:1400,endMs:1800}]}]}
    expect(estimateLyrics(partial)).toBe(partial)
    expect(timingCoverage(partial)).toEqual({sourceWordSpans:2,estimatedWords:0,lineOnlyLines:0,partialLines:1})
    const [cue] = buildTimeline(partial.lines)
    expect(cue.tokens.map(t => t.origin)).toEqual(['source-word','presentation','presentation','source-word'])
    expect(cue.tokens[1].startMs).toBeGreaterThanOrEqual(400)
    expect(cue.tokens[2].startMs).toBeLessThan(1400)
    expect(activeToken(cue, 800)).toBeUndefined()
  })

  it('splits authentic phrase spans geometrically without inventing word onsets', () => {
    const [cue] = buildTimeline([{text:'Under the moon',startMs:100,endMs:3000,
      words:[{text:'Under the moon',startMs:200,endMs:2800}]}])
    expect(cue.tokens.map(t => t.text)).toEqual(['Under','the','moon'])
    expect(cue.tokens.every(t => t.startMs === 200 && t.endMs === 2800 && t.origin === 'presentation')).toBe(true)
    expect(cue.timed).toBe(false)
    expect(activeToken(cue, 300)).toBeUndefined()
  })

  it('does not erase genuine neighbours when a provider word is malformed or missing timing', () => {
    const result = parseLyrics(`version: "1.0"
metadata: { title: Original, artist: QA }
lines:
  - text: Moon by the river
    start_ms: 100
    end_ms: 3000
    words:
      - {text: Moon, start_ms: 100, end_ms: 500}
      - {text: by}
      - {text: the, start_ms: 1000, end_ms: 1000}
      - {text: river, start_ms: 1800, end_ms: 2800}
`, 'lyricsfile')
    expect(result.quality).toBe('word')
    expect(result.lines[0].words?.map(w => w.text)).toEqual(['Moon','river'])
    expect(estimateLyrics(result)).toBe(result)
    expect(timingCoverage(result).partialLines).toBe(1)
  })

  it('bridges realistic breaths up to 2600 ms without an active or future cue', () => {
    for (const gap of [100,250,500,1000,1500,2000,2600,3000,8000]) {
      const cues = buildTimeline([{text:'Previous river',startMs:100,endMs:1000},
        {text:'Future sunlight',startMs:1000+gap,endMs:12000}])
      const t = 1000 + gap / 2
      expect(findCue(cues,t)).toBeUndefined()
      expect(displayCue(cues,t)?.index).toBe(gap <= 2600 ? 0 : undefined)
      if (gap <= 2600) expect(activeToken(cues[0],t)).toBeUndefined()
      expect(displayCue(cues,1000+gap)?.index).toBe(1)
    }
    expect(buildTimeline([{text:'Plain',startMs:0,endMs:0}])).toEqual([])
  })
})
