import { describe, expect, it } from 'vitest'
import { buildTimeline } from './timeline'
import { evalBranchesArc, layoutBranchesScene } from './spatial'
import { solveLeg, weaverPose } from './weaver'
import type { Point } from './painter'

describe('organic spatial growth and articulated silk weaver', () => {
  it('retains a curving trunk for sparse phrases and gives every offshoot secondary growth', () => {
    const cue = buildTimeline([{ text: 'Original branches', startMs: 100, endMs: 1400 }])[0]
    const layout = layoutBranchesScene(cue.tokens, 35, 840, 741, 40, 1)
    expect(layout.spine.points.length).toBeGreaterThan(90)
    const ys = layout.spine.points.map(p => p[1])
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(50)
    expect(layout.nodes).toHaveLength(2)
    expect(layout.nodes.every(n => n.secondary.length === 3)).toBe(true)
    expect(layout.nodes[0].twig[0]).toEqual(layout.nodes[0].junction)
    let prev = 0
    for (let t = 0; t < 2000; t += 20) {
      const arc = evalBranchesArc(layout, t, 1, false)
      expect(arc).toBeGreaterThanOrEqual(prev)
      prev = arc
    }
  })

  it('solves fixed bone lengths and clamps unreachable goals without NaNs', () => {
    for (const target of [[75, 32], [0, 0], [1000, -20]] as const) {
      const leg = solveLeg([0, 0], target, 47, 53, -1)
      expect(Math.hypot(...leg.knee)).toBeCloseTo(47, 6)
      expect(Math.hypot(leg.knee[0] - leg.foot[0], leg.knee[1] - leg.foot[1])).toBeCloseTo(53, 6)
    }
  })

  it('has eight pose-dependent legs, a reach/grip/pull sequence and deterministic quiet stance', () => {
    const rays: Point[] = Array.from({ length: 8 }, (_, i) => [Math.cos(i * .7) * 200, Math.sin(i * .7) * 170])
    const early = weaverPose([0, 0], 52, rays, rays[3], 50, false)
    const gripping = weaverPose([0, 0], 52, rays, rays[3], 260, false)
    expect(early.legs).toHaveLength(8)
    expect(early.activeLeg).toBe(3)
    expect(early.legs[3].gripping).toBe(false)
    expect(gripping.legs[3].gripping).toBe(true)
    expect(early.legs[3].foot).not.toEqual(gripping.legs[3].foot)
    expect(weaverPose([0, 0], 52, rays, rays[3], 50, false)).toEqual(early)
    expect(weaverPose([0, 0], 52, rays, rays[3], 50, true)).toEqual(weaverPose([0, 0], 52, rays, rays[3], 420, true))
  })
})
