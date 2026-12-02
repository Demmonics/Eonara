import { describe, expect, it } from 'vitest'
import { astronomicalFormations, catalogStar, projectFormation, selectFormation, starRadius } from './astronomy'

describe('licensed astronomical formations', () => {
  it('includes twelve recognizable original graphs on genuine J2000 star records', () => {
    expect(astronomicalFormations).toHaveLength(12)
    for (const graph of astronomicalFormations) {
      expect(new Set(graph.stars).size).toBe(graph.stars.length)
      for (const [a, b] of graph.edges) {
        expect(a).not.toBe(b)
        expect(graph.stars[a]).toBeDefined()
        expect(graph.stars[b]).toBeDefined()
      }
      for (const hip of graph.stars) {
        const star = catalogStar(hip)
        expect(star.ra).toBeGreaterThanOrEqual(0)
        expect(star.ra).toBeLessThan(360)
        expect(Math.abs(star.dec)).toBeLessThanOrEqual(90)
      }
    }
    expect(catalogStar(27989).ra).toBeCloseTo(88.7929, 3)
    expect(catalogStar(24436).dec).toBeCloseTo(-8.2016, 3)
  })

  it('uniformly fits graphs and preserves all relative distances including the RA seam', () => {
    for (const graph of astronomicalFormations) {
      const a = projectFormation(graph, 800, 420)
      const b = projectFormation(graph, 240, 130, 15)
      const distance = (v: typeof a, i: number, j: number) => Math.hypot(v[i].x - v[j].x, v[i].y - v[j].y)
      const ratio = distance(b, 0, 1) / distance(a, 0, 1)
      for (let i = 1; i < a.length; i++) {
        expect(distance(b, 0, i) / distance(a, 0, i)).toBeCloseTo(ratio, 8)
        expect(Math.abs(b[i].x)).toBeLessThanOrEqual(120.001)
        expect(Math.abs(b[i].y - 15)).toBeLessThanOrEqual(65.001)
      }
    }
  })

  it('supports manual, semantic automatic and seek-stable seeded astronomical selection', () => {
    expect(selectFormation(41, 'a song to sing').id).toBe('lyra')
    expect(selectFormation(41, 'anything', 'astronomical', 'orion').id).toBe('orion')
    expect(selectFormation(41, 'anything', 'astronomical')).toEqual(selectFormation(41, 'anything', 'astronomical'))
    expect(selectFormation(41, 'anything', 'astronomical', 'untrusted')).toBeDefined()
    expect(starRadius(.2)).toBeGreaterThan(starRadius(3))
  })
})
