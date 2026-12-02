import { describe, expect, it } from 'vitest'
import { cityEdges, cityRoute, cueTravel, journeyProgress, mapCamera, routeLength, routePoint } from './cartography'
import { activeToken, buildTimeline, displayCue, findCue } from './timeline'

const cues = buildTimeline([
  { text: 'Blue hours', startMs: 100, endMs: 1100, words: [
    { text: 'Blue', startMs: 100, endMs: 400 }, { text: 'hours', startMs: 600, endMs: 1100 },
  ] },
  { text: 'Stay here', startMs: 2100, endMs: 3100 },
  { text: 'After a rest', startMs: 6000, endMs: 7100 },
])

describe('Original city topology and deterministic navigation', () => {
  it('places every route segment on an actual connected street edge', () => {
    expect(routeLength).toBeGreaterThan(2000)
    const key = (p: readonly number[]) => p.join(',')
    for (let i = 1; i < cityRoute.length; i++) {
      const a = key(cityRoute[i - 1]), b = key(cityRoute[i])
      expect(cityEdges.some(([x, y]) => (key(x) === a && key(y) === b) || (key(x) === b && key(y) === a))).toBe(true)
    }
    expect(routePoint(0)).toEqual(cityRoute[0])
    expect(routePoint(1)).toEqual(cityRoute.at(-1))
  })
  it('advances monotonically through onsets, holds gaps, and has no boundary camera jump', () => {
    let previous = 0
    for (let t = 100; t <= 2099; t += 7) {
      const progress = journeyProgress(cues, cues[0], t)
      expect(progress).toBeGreaterThanOrEqual(previous)
      previous = progress
    }
    const before = journeyProgress(cues, cues[0], 2099.99)
    const after = journeyProgress(cues, cues[1], 2100)
    expect(before).toBeCloseTo(after, 6)
    expect(mapCamera(before, false, false)).toEqual(mapCamera(after, false, false))
    expect(cueTravel(cues[0], 1100)).toBe(1)
  })
  it('reconstructs direct seeks and keeps reduced-motion framing fixed', () => {
    const at = (t: number) => mapCamera(journeyProgress(cues, displayCue(cues, t)!, t), false, false)
    const direct = at(800)
    at(2200); at(200)
    expect(at(800)).toEqual(direct)
    expect(mapCamera(.1, true, false)).toEqual(mapCamera(.9, true, false))
  })
})

describe('Presentation retention without timing fabrication', () => {
  it('retains only previous content during an ordinary short gap, with no active token', () => {
    for (const t of [1100, 1350, 1800, 2099.99]) {
      expect(findCue(cues, t)).toBeUndefined()
      expect(displayCue(cues, t)).toBe(cues[0])
      expect(activeToken(displayCue(cues, t)!, t)).toBeUndefined()
    }
    expect(displayCue(cues, 2100)).toBe(cues[1])
  })
  it('preserves pre-roll, instrumental rests, final tails, empty/new tracks and invalid time clearing', () => {
    for (const t of [-1, 0, 3100, 3900, 5999, 7100, 9000, NaN]) expect(displayCue(cues, t)).toBeUndefined()
    expect(displayCue([], 1400)).toBeUndefined()
    expect(displayCue(buildTimeline([{ text: 'New track', startMs: 5000, endMs: 6000 }]), 1400)).toBeUndefined()
  })
  it('does not alter authoritative timestamps or select a future word on overlap', () => {
    expect(cues[0].endMs).toBe(1100)
    const overlapping = buildTimeline([
      { text: 'Long lane', startMs: 0, endMs: 3000 },
      { text: 'Short lane', startMs: 1000, endMs: 1200 },
      { text: 'Next', startMs: 3500, endMs: 4000 },
    ])
    expect(displayCue(overlapping, 1500)?.text).toBe('Long lane')
    expect(displayCue(overlapping, 1000)?.text).toBe('Short lane')
  })
})
