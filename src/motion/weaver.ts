import type { Frame } from './frame'
import type { Point } from './painter'
import { clamp, mix, smooth } from './timeline'

/** Two-link planar IK, with stable side-selected elbow and bounded reach. */
export function solveLeg(hip: Point, goal: Point, upper: number, lower: number, bend: number) {
  const dx = goal[0] - hip[0], dy = goal[1] - hip[1]
  const raw = Math.hypot(dx, dy)
  const d = clamp(raw, Math.abs(upper - lower) + .001, upper + lower - .001)
  const ux = raw < .0001 ? 1 : dx / raw, uy = raw < .0001 ? 0 : dy / raw
  const along = (upper * upper - lower * lower + d * d) / (2 * d)
  const across = Math.sqrt(Math.max(0, upper * upper - along * along)) * Math.sign(bend || 1)
  return {
    hip,
    knee: [hip[0] + ux * along - uy * across, hip[1] + uy * along + ux * across] as Point,
    foot: [hip[0] + ux * d, hip[1] + uy * d] as Point,
  }
}

/** Eight legs grip real radial supports; a single cue-owned foot reaches/pulls. */
export function weaverPose(hub: Point, r: number, rays: readonly Point[], target: Point | undefined,
  ageMs: number, quiet: boolean) {
  const age = Math.max(0, ageMs)
  const attack = quiet ? 0 : Math.sin(Math.PI * clamp(age / 540)) * Math.exp(-age / 360)
  const body: Point = [hub[0] + attack * r * .035, hub[1] - attack * r * .055]
  let activeLeg = -1, nearest = Infinity
  if (target) rays.forEach((ray, i) => {
    const d = Math.hypot(ray[0] - target[0], ray[1] - target[1])
    if (d < nearest) { activeLeg = i; nearest = d }
  })
  const legs = Array.from({ length: 8 }, (_, i) => {
    const ray = rays[i % rays.length] ?? [hub[0] + r, hub[1]]
    const dx = ray[0] - hub[0], dy = ray[1] - hub[1]
    const dist = Math.max(1, Math.hypot(dx, dy))
    const side = dx < 0 ? -1 : 1
    const hip: Point = [body[0] + side * r * .10, body[1] + (i - 3.5) * r * .038]
    const base = Math.min(.72, (1.02 + .19 * (i % 3)) * r / dist)
    const reachU = quiet ? 1 : smooth(clamp(age / 170))
    const pullU = quiet ? 1 : smooth(clamp((age - 260) / 250))
    const excursion = i === activeLeg && !quiet ? (reachU - pullU) * r * .20 / dist : 0
    const goal: Point = [mix(hub[0], ray[0], base + excursion), mix(hub[1], ray[1], base + excursion)]
    const pose = solveLeg(hip, goal, r * .90, r * .97, i < 4 ? -1 : 1)
    return { ...pose, gripping: quiet || i !== activeLeg || age >= 170, ray: i }
  })
  return { body, legs, activeLeg, pull: attack }
}

/** Original pearl/graphite abdomen and thorax, rasterized once in Painter's cache. */
function bodyArt(ctx: CanvasRenderingContext2D, r: number) {
  const ellipsoid = (x: number, y: number, rx: number, ry: number) => {
    const light = ctx.createRadialGradient(x - rx * .45, y - ry * .32, rx * .04, x, y, ry * 1.05)
    light.addColorStop(0, '#ffffff')
    light.addColorStop(.35, '#e5e6e5')
    light.addColorStop(.73, '#9fa7ad')
    light.addColorStop(1, '#394650')
    ctx.fillStyle = light
    ctx.beginPath()
    ctx.ellipse(x, y, rx, ry, -.16, 0, Math.PI * 2)
    ctx.fill()
  }
  ellipsoid(r * .02, r * .15, r * .135, r * .265)
  ellipsoid(-r * .015, -r * .095, r * .12, r * .135)
  ellipsoid(-r * .03, -r * .215, r * .078, r * .075)
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#182633'
    ctx.beginPath()
    ctx.ellipse((-.03 + side * .032) * r, -r * .24, r * .014, r * .019, 0, 0, Math.PI * 2)
    ctx.fill()
  }
}

function bent(a: Point, b: Point, bow: number): Point[] {
  const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.max(1, Math.hypot(dx, dy))
  return Array.from({ length: 9 }, (_, i) => {
    const u = i / 8, v = Math.sin(Math.PI * u) * bow
    return [mix(a[0], b[0], u) - dy / d * v, mix(a[1], b[1], u) + dx / d * v] as Point
  })
}

export function drawWeaver(f: Frame, hub: Point, r: number, rays: readonly Point[], target: Point | undefined, onset: number, haunted = false) {
  const pose = weaverPose(hub, r, rays, target, (f.time - onset) * f.speed, f.quiet)
  const { p } = f
  pose.legs.forEach((leg, i) => {
    const upper = bent(leg.hip, leg.knee, (i < 4 ? -1 : 1) * r * .055)
    const lower = bent(leg.knee, leg.foot, (i < 4 ? 1 : -1) * r * .04)
    for (const [points, width] of [[upper, r * .055], [lower, r * .034]] as const) {
      p.path(points.map(([x, y]) => [x + 1.1 * f.unit, y - 2.4 * f.unit] as Point), '#111b24', width + 2 * f.unit, { opacity: haunted ? .48 : .25 })
      p.path(points, '#8296a4', width + 1 * f.unit, { opacity: .94 })
      p.path(points, '#f5f6f3', Math.max(.6, width * .47), { opacity: haunted ? .96 : .72 })
    }
    if (leg.gripping) f.circle(leg.foot[0], leg.foot[1], 1.7 * f.unit, '#f5f6f3', { opacity: .8 })
  })
  const pulling = pose.legs[pose.activeLeg]
  if (target && pulling && !f.quiet) {
    const age = Math.max(0, (f.time - onset) * f.speed)
    const reveal = smooth(clamp((age - 110) / 180))
    const fade = 1 - smooth(clamp((age - 560) / 350))
    p.path(bent(pulling.foot, target, pose.pull * 8 * f.unit), '#fbefd9', 1.35 * f.unit,
      { opacity: .75 * fade }, reveal)
  }
  p.icon('eonara-weaver-body:v1', bodyArt, pose.body[0], pose.body[1], r * (haunted ? 2.8 : 1.8), '#ffffff',
    { opacity: .98, z: 4 * f.unit, colored: true })
}
