import type { Frame } from './frame'
import type { Point } from './painter'
import { clamp, mix } from './timeline'

/**
 * Restored b5d445f pearl/bronze silk-weaver crest, not the later raster insect.
 * Original six sculptural arms/body proportions retained; only local articulation
 * is new. No eyes, stacked abdomen sprites, frame integration or moving anchors.
 */
export function drawNormalWeaver(f: Frame, [cx, cy]: Point, r: number, onset: number) {
  const { p } = f
  const age = Math.max(0, (f.time - onset) * f.speed)
  const tension = f.quiet ? 0 : Math.sin(Math.PI * clamp(age / 580)) * Math.exp(-age / 330) * f.motion
  const arms: Point[][] = [
    [[cx - r * .18, cy - r * .20], [cx - r * .62, cy - r * .56], [cx - r * .94, cy - r * .26]],
    [[cx - r * .22, cy - r * .02], [cx - r * .76, cy - r * .12], [cx - r * 1.04, cy + r * .26]],
    [[cx - r * .18, cy + r * .14], [cx - r * .62, cy + r * .48], [cx - r * .78, cy + r * .94]],
    [[cx + r * .18, cy - r * .20], [cx + r * .62, cy - r * .56], [cx + r * .94, cy - r * .26]],
    [[cx + r * .22, cy - r * .02], [cx + r * .76, cy - r * .12], [cx + r * 1.04, cy + r * .26]],
    [[cx + r * .18, cy + r * .14], [cx + r * .62, cy + r * .48], [cx + r * .78, cy + r * .94]],
  ]
  arms.forEach(([hip, knee, foot], i) => {
    // A smooth, bounded knee flex: the feet stay planted on their silk supports.
    const control: Point = [knee[0] + (i < 3 ? -1 : 1) * tension * r * .075,
      knee[1] + tension * r * .06 * (i % 2 ? -1 : 1)]
    const points: Point[] = Array.from({ length: 17 }, (_, j) => {
      const u = j / 16, v = 1 - u
      // Slightly eased original angular crest, with a defined sculptural elbow.
      const mid: Point = [mix(hip[0], foot[0], u), mix(hip[1], foot[1], u)]
      const bend = 4 * u * v
      return [mid[0] + (control[0] - (hip[0] + foot[0]) / 2) * bend,
        mid[1] + (control[1] - (hip[1] + foot[1]) / 2) * bend]
    })
    p.path(points.map(([x, y]): Point => [x + r * .04, y - r * .12]), '#120804', Math.max(2, r * .11), { opacity: .28 })
    p.path(points, '#29180e', Math.max(1.8, r * .095), { opacity: .82 })
    p.path(points, '#efe2d4', Math.max(1.05, r * .055), { opacity: .92 })
  })
  p.card(cx + r * .04, cy - r * .10, r * .58, r * .86, '#120804', { radius: r * .30, opacity: .28, border: 0 })
  p.card(cx, cy + r * .04, r * .48, r * .76, '#ccb9a8', { radius: r * .26, accent: '#fff7ee', border: 1, sheen: .82, opacity: .94 })
  p.card(cx, cy - r * .34, r * .28, r * .30, '#e9ddd0', { radius: r * .15, accent: '#42291c', border: .85, sheen: .60, opacity: .96 })
  f.circle(cx, cy + r * .12, r * .14, '#fff9f2', { opacity: .55 })
}
