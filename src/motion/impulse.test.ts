import { describe, expect, it } from 'vitest'
import { cardImpulse } from './impulse'
import { formationPoints } from './formations'
import { buildConstellationCluster } from './spatial'
import { buildTimeline } from './timeline'

describe('event choreography', () => {
  it('accelerates from rest, settles and supplies the actual blur derivative', () => {
    expect(cardImpulse(0).progress).toBe(0)
    expect(cardImpulse(0).velocity).toBe(0)
    expect(cardImpulse(28).velocity).toBeGreaterThan(cardImpulse(5).velocity)
    expect(cardImpulse(28).velocity).toBeGreaterThan(cardImpulse(80).velocity)
    for (const t of [10, 28, 65, 150, 250]) {
      const numerical = (cardImpulse(t + .01).progress-cardImpulse(t - .01).progress)/.02
      expect(cardImpulse(t).velocity).toBeCloseTo(numerical, 6)
    }
    expect(cardImpulse(190).progress).toBeGreaterThan(.99)
    expect(cardImpulse(420)).toEqual({ progress: 1, velocity: 0, turn: 0, rim: 0 })
    expect(cardImpulse(0, 1, true)).toEqual(cardImpulse(900))
    expect(cardImpulse(100, 2).progress).toEqual(cardImpulse(200).progress)
  })

  it('builds bounded repeatable silhouettes with returning horizontal paths', () => {
    for (let seed = 0; seed < 30; seed++) {
      const points = formationPoints(11, seed, 800, 680, 1, 40)
      expect(points).toEqual(formationPoints(11, seed, 800, 680, 1, 40))
      expect(points.every(([x,y]) => Number.isFinite(x+y) && Math.abs(x)<420 && Math.abs(y-40)<160)).toBe(true)
      const dx = points.slice(1).map((p,i) => p[0]-points[i][0])
      expect(dx.some(x => x>0) && dx.some(x => x<0)).toBe(true)
    }
  })

  it('pages long source lines without moving any points within a page', () => {
    const words = Array.from({length:37}, (_,i) => `word${i}`)
    const cues = buildTimeline([{text:words.join(' '), startMs:0, endMs:7400,
      words:words.map((text,i) => ({text,startMs:i*200,endMs:(i+1)*200}))}])
    for (const lane of [400, 800]) {
      const max = lane<520?7:11
      for (let i=0; i<37; i++) {
        const plan = buildConstellationCluster(cues,0,lane,680,40,1,i)
        expect(plan.nodes.length).toBeLessThanOrEqual(max)
        expect(plan.nodes.some(n => n.token.tokenIndex===i)).toBe(true)
        const start = Math.floor(i/max)*max
        const first = buildConstellationCluster(cues,0,lane,680,40,1,start)
        expect(plan.nodes).toEqual(first.nodes)
        expect(plan.links.every(([a,b]) => a>=0 && b<plan.nodes.length)).toBe(true)
      }
    }
  })
})
