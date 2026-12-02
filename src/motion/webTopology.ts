import type { Point } from './painter'
import { mix, rand } from './timeline'

export const webTopologies = ['orb', 'broken', 'corner', 'dense', 'decayed'] as const
export type WebTopology = typeof webTopologies[number]

/** Original bounded silk grammars. A seed owns a whole phrase, never a frame. */
export function webTopology(seed: number, hub: Point, rx: number, ry: number,
  haunted = false, low = false, forced?: WebTopology) {
  const kind = forced ?? webTopologies[Math.floor(rand(seed, 917) * webTopologies.length)]
  const corner = kind === 'corner'
  const count = low ? 8 : kind === 'dense' ? 14 : 10
  const start = corner ? -.16 * Math.PI : rand(seed, 71) * Math.PI * 2
  const span = corner ? Math.PI * .88 : Math.PI * 2
  const rays: Point[] = Array.from({ length: count }, (_, i) => {
    const a = start + i / (corner ? count - 1 : count) * span + (rand(seed, i + 50) - .5) * .12
    const stretch = .72 + rand(seed, i + 90) * .27
    return [hub[0] + Math.cos(a) * rx * stretch, hub[1] + Math.sin(a) * ry * stretch]
  })
  const rings: Point[][] = []
  const levels = low ? 3 : kind === 'dense' ? 8 : 5
  for (let level = 0; level < levels; level++) {
    const radius = .18 + level / Math.max(1, levels - 1) * .78
    for (let i = 0; i < (corner ? count - 1 : count); i++) {
      const broken = kind === 'broken' || kind === 'decayed'
      if (broken && rand(seed, level * 83 + i + 302) < (haunted ? .29 : .15)) continue
      const next = rays[(i + 1) % count]
      const a: Point = [mix(hub[0], rays[i][0], radius), mix(hub[1], rays[i][1], radius)]
      const b: Point = [mix(hub[0], next[0], radius), mix(hub[1], next[1], radius)]
      const sag = (kind === 'decayed' ? .31 : .10) + rand(seed, i + level * 37) * .14
      rings.push(Array.from({ length: 7 }, (_, k): Point => {
        const u = k / 6, pull = Math.sin(Math.PI * u) * sag
        return [mix(mix(a[0], b[0], u), hub[0], pull),
          mix(mix(a[1], b[1], u), hub[1], pull) - (kind === 'decayed' ? Math.sin(Math.PI * u) * ry * .045 : 0)]
      }))
    }
  }
  return { kind, rays, rings }
}
