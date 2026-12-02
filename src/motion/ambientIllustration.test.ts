import { describe, expect, it } from 'vitest'
import { resolveAmbientMotifs } from './ambientSilhouette'
import { buildTimeline } from './timeline'

describe('ambient semantic event ownership', () => {
  it('holds through ordinary words, never selects future subjects, and reconstructs after seeking', () => {
    const cues = buildTimeline([
      { text: 'sun', startMs: 100, endMs: 900, words: [{ text: 'sun', startMs: 100, endMs: 900 }] },
      { text: 'and so here', startMs: 1000, endMs: 1800 },
      { text: 'moon', startMs: 2000, endMs: 2900, words: [{ text: 'moon', startMs: 2000, endMs: 2900 }] },
    ])
    const held = resolveAmbientMotifs(cues, 1, 1200)
    expect(held.current?.spec.id).toBe('sun')
    expect(resolveAmbientMotifs(cues, 2, 1900).current?.spec.id).toBe('sun')
    expect(resolveAmbientMotifs(cues, 2, 2200).current?.spec.id).toBe('moon')
    expect(resolveAmbientMotifs(cues, 1, 1200)).toEqual(held)
  })
  it('does not leak an earlier section beyond the 2600ms known-gap bound', () => {
    const cues = buildTimeline([
      { text: 'sun', startMs: 100, endMs: 900 },
      { text: 'and so here', startMs: 3501, endMs: 4300 },
    ])
    expect(resolveAmbientMotifs(cues, 1, 3700).current).toBeUndefined()
  })
})
