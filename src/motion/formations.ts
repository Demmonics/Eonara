import { clamp, rand } from './timeline'
import type { Point } from './painter'

/** Independent static formation families, not recovered vendor topology.
 * Reference tracks support fixed stars with winding/returning paths, not an
 * orbiting camera. The seed chooses a silhouette ONCE per section.
 */
export function formationPoints(count: number, seed: number, lane: number, height: number, unit: number, centerY: number): Point[] {
  if (count <= 0) return []
  if (count === 1) return [[0, centerY]]
  const family = seed % 3
  const turn = 3.7 + rand(seed, 40) * 1.25
  const rotation = (rand(seed, 41) - .5) * .8
  const flip = seed & 4 ? -1 : 1
  const raw = Array.from({length:count}, (_, i): Point => {
    const s = i / (count - 1), a = -.9 + s * turn
    const r = (family === 1 ? .65 + .22 * Math.cos(2 * a) : 1) * (.84 + rand(seed, i+60)*.32)
    const x = family === 2 ? Math.sin(a) * r * .75 + s * .7 : Math.sin(a) * r
    const y = family === 2 ? Math.cos(a * 1.6) * r * .65 : Math.cos(a) * r
    return [flip * (x * Math.cos(rotation) - y * Math.sin(rotation)),
      x * Math.sin(rotation) + y * Math.cos(rotation)]
  })
  const xs = raw.map(p => p[0]), ys = raw.map(p => p[1])
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys)
  const width = clamp(count * 48 * unit, lane * .24, lane * .80)
  const tall = clamp(count * 25 * unit, height * .16, height * .38)
  const points: Point[] = []
  for (const [x,y] of raw) {
    let px = ((x - minX) / Math.max(.01,maxX-minX) - .5) * width
    let py = centerY + ((y - minY) / Math.max(.01,maxY-minY) - .5) * tall
    for (let pass=0; pass<5; pass++) for (const [ax,ay] of points) {
      const dx=px-ax, dy=py-ay, d=Math.hypot(dx,dy)
      const minD=Math.min(38*unit,width/count*.85)
      if (d<minD) {
        const a=d>.01?Math.atan2(dy,dx):pass+1
        px=clamp(px+Math.cos(a)*(minD-d),-width*.52,width*.52)
        py=clamp(py+Math.sin(a)*(minD-d),centerY-tall*.54,centerY+tall*.54)
      }
    }
    points.push([px,py])
  }
  return points
}
