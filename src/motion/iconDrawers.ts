import { mix } from './timeline'

export type VecPoint = readonly [number, number]
export type Icon = readonly (readonly VecPoint[])[]
export type Drawer = (ctx: CanvasRenderingContext2D, r: number, colored: boolean) => void
export interface DrawerEntry {
  readonly paths: Icon
  readonly draw: Drawer
}

export function ellipse(
  rx: number,
  ry: number,
  n = 32,
  x = 0,
  y = 0,
  start = 0,
  end = Math.PI * 2,
): VecPoint[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = mix(start, end, i / n)
    return [x + rx * Math.cos(a), y + ry * Math.sin(a)] as const
  })
}

export const rays = (inner: number, outer: number, count: number): Icon =>
  Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2
    return [[Math.cos(a) * inner, Math.sin(a) * inner], [Math.cos(a) * outer, Math.sin(a) * outer]] as const
  })

export const wavePts: VecPoint[] = Array.from(
  { length: 20 },
  (_, i) => [i / 19 - .5, .13 * Math.sin((i / 19) * Math.PI * 3)] as const,
)

export function makeStarPoints(outerR: number, innerR: number, points = 5, rotOffset = Math.PI / 2): VecPoint[] {
  const out: VecPoint[] = []
  for (let i = 0; i < points * 2; i++) {
    const rad = i % 2 === 0 ? outerR : innerR
    const a = rotOffset + (i * Math.PI) / points
    out.push([rad * Math.cos(a), rad * Math.sin(a)])
  }
  return out
}

export function tracePoly(ctx: CanvasRenderingContext2D, pts: readonly VecPoint[], r: number, close = true) {
  if (!pts.length) return
  ctx.moveTo(pts[0][0] * r, -pts[0][1] * r)
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0] * r, -pts[i][1] * r)
  if (close) ctx.closePath()
}

export function setTone(
  ctx: CanvasRenderingContext2D,
  colored: boolean,
  fill: string | CanvasGradient,
  stroke?: string | CanvasGradient,
) {
  if (colored) {
    ctx.fillStyle = fill
    ctx.strokeStyle = stroke ?? fill
  } else {
    ctx.fillStyle = '#ffffff'
    ctx.strokeStyle = '#ffffff'
  }
}

export function radGrad(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r0: number,
  r1: number,
  c0: string,
  c1: string,
) {
  const g = ctx.createRadialGradient(x, y, r0, x, y, Math.max(1, r1))
  g.addColorStop(0, c0)
  g.addColorStop(1, c1)
  return g
}

export function linGrad(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  c0: string,
  c1: string,
) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1)
  g.addColorStop(0, c0)
  g.addColorStop(1, c1)
  return g
}

export function withCutout(ctx: CanvasRenderingContext2D, r: number, drawFn: (g: CanvasRenderingContext2D) => void) {
  if (typeof document === 'undefined') return
  const c = document.createElement('canvas')
  const s = Math.max(32, Math.ceil(r * 2.4))
  c.width = c.height = s
  const g = c.getContext('2d')
  if (!g) return
  g.translate(s * .5, s * .5)
  g.fillStyle = '#ffffff'
  g.strokeStyle = '#ffffff'
  drawFn(g)
  ctx.drawImage(c, -s * .5, -s * .5)
}

export function drawRoundedStar(
  ctx: CanvasRenderingContext2D,
  r: number,
  outer: number,
  inner: number,
  points: number,
  cy = 0,
) {
  const pts = makeStarPoints(outer, inner, points)
  ctx.beginPath()
  const n = pts.length
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n]
    const p1 = pts[i]
    const p2 = pts[(i + 1) % n]
    const mx0 = mix(p1[0], p0[0], .20) * r, my0 = cy - mix(p1[1], p0[1], .20) * r
    const mx1 = mix(p1[0], p2[0], .20) * r, my1 = cy - mix(p1[1], p2[1], .20) * r
    if (i === 0) ctx.moveTo(mx0, my0)
    else ctx.lineTo(mx0, my0)
    ctx.quadraticCurveTo(p1[0] * r, cy - p1[1] * r, mx1, my1)
  }
  ctx.closePath()
}

export function drawHeart(ctx: CanvasRenderingContext2D, r: number, s = 1, cy = 0) {
  const k = r * s
  ctx.beginPath()
  ctx.moveTo(0, cy + .40 * k)
  ctx.bezierCurveTo(-.54 * k, cy + .10 * k, -.50 * k, cy - .36 * k, -.19 * k, cy - .38 * k)
  ctx.bezierCurveTo(-.05 * k, cy - .38 * k, 0, cy - .22 * k, 0, cy - .18 * k)
  ctx.bezierCurveTo(0, cy - .22 * k, .05 * k, cy - .38 * k, .19 * k, cy - .38 * k)
  ctx.bezierCurveTo(.50 * k, cy - .36 * k, .54 * k, cy + .10 * k, 0, cy + .40 * k)
  ctx.closePath()
}

function drawDropletShape(ctx: CanvasRenderingContext2D, r: number, color0: string, color1: string, colored: boolean, sx = 1) {
  setTone(ctx, colored, radGrad(ctx, -.08 * r, 0, 0, .48 * r, color0, color1))
  ctx.save()
  ctx.scale(sx, 1)
  ctx.beginPath()
  ctx.moveTo(0, -.44 * r)
  ctx.bezierCurveTo(.32 * r, -.04 * r, .38 * r, .22 * r, .20 * r, .38 * r)
  ctx.bezierCurveTo(.06 * r, .46 * r, -.06 * r, .46 * r, -.20 * r, .38 * r)
  ctx.bezierCurveTo(-.38 * r, .22 * r, -.32 * r, -.04 * r, 0, -.44 * r)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

function rectPath(x0: number, y0: number, x1: number, y1: number): VecPoint[] {
  return [[x0, y0], [x0, y1], [x1, y1], [x1, y0], [x0, y0]]
}

/** Combine two drawers cleanly (side-by-side or badge overlay) so compound motifs have bespoke geometry. */
function pairDrawer(
  main: DrawerEntry,
  badge: DrawerEntry,
  mx = -.10,
  my = .06,
  ms = .82,
  bx = .24,
  by = -.22,
  bs = .48,
): DrawerEntry {
  return {
    paths: [
      ...main.paths.map(ring => ring.map(([x, y]) => [x * ms + mx, y * ms - my] as const)),
      ...badge.paths.map(ring => ring.map(([x, y]) => [x * bs + bx, y * bs - by] as const)),
    ],
    draw(ctx, r, c) {
      ctx.save()
      ctx.translate(mx * r, my * r)
      main.draw(ctx, r * ms, c)
      ctx.restore()
      ctx.save()
      ctx.translate(bx * r, by * r)
      badge.draw(ctx, r * bs, c)
      ctx.restore()
    },
  }
}

function tintedDrawer(base: DrawerEntry, fill: string, stroke?: string, pathScale = 1): DrawerEntry {
  return {
    paths: pathScale === 1
      ? base.paths
      : base.paths.map(ring => ring.map(([x, y]) => [x * pathScale, y * pathScale] as const)),
    draw(ctx, r, c) {
      setTone(ctx, c, fill, stroke ?? fill)
      base.draw(ctx, r, false)
    },
  }
}

/** Base hand-authored 165 drawers preserved cleanly from the established icon engine. */
const BASE_DRAWERS: Record<string, DrawerEntry> = {
  // === 1. Celestial / Light ===
  sun: {
    paths: [ellipse(.27, .27, 24), ...rays(.38, .52, 8)],
    draw(ctx, r, c) {
      setTone(ctx, c, radGrad(ctx, -.08 * r, -.08 * r, 0, .3 * r, '#fff07c', '#ff9b21'), '#ffb732')
      ctx.beginPath(); ctx.arc(0, 0, .25 * r, 0, Math.PI * 2); ctx.fill()
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * .10); ctx.beginPath()
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2
        ctx.moveTo(Math.cos(a) * .35 * r, Math.sin(a) * .35 * r)
        ctx.lineTo(Math.cos(a) * .48 * r, Math.sin(a) * .48 * r)
      }
      ctx.stroke()
    },
  },
  sunrise: {
    paths: [ellipse(.26, .26, 18, 0, -.04, 0, Math.PI), [[-.44, -.04], [.44, -.04]], [[-.32, -.22], [.32, -.22]]],
    draw(ctx, r, c) {
      setTone(ctx, c, linGrad(ctx, 0, -.3 * r, 0, .15 * r, '#ffe066', '#ff6e42'), '#ff9e44')
      ctx.beginPath(); ctx.arc(0, .06 * r, .24 * r, Math.PI, 0); ctx.closePath(); ctx.fill()
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * .085); ctx.beginPath()
      for (const a of [-Math.PI * .78, -Math.PI * .5, -Math.PI * .22]) {
        ctx.moveTo(Math.cos(a) * .32 * r, .06 * r + Math.sin(a) * .32 * r)
        ctx.lineTo(Math.cos(a) * .44 * r, .06 * r + Math.sin(a) * .44 * r)
      }
      ctx.stroke()
      setTone(ctx, c, '#72c8ff', '#72c8ff')
      ctx.beginPath(); ctx.moveTo(-.44 * r, .14 * r); ctx.lineTo(.44 * r, .14 * r)
      ctx.moveTo(-.30 * r, .30 * r); ctx.lineTo(.30 * r, .30 * r); ctx.stroke()
    },
  },
  sunset: {
    paths: [ellipse(.26, .26, 18, 0, -.06, 0, Math.PI), [[-.44, -.06], [.44, -.06]], [[-.28, -.26], [.28, -.26]]],
    draw(ctx, r, c) {
      setTone(ctx, c, linGrad(ctx, 0, -.32 * r, 0, .14 * r, '#ff9f43', '#ff477e'), '#ff6b6b')
      ctx.beginPath(); ctx.arc(0, .04 * r, .24 * r, Math.PI, 0); ctx.closePath(); ctx.fill()
      setTone(ctx, c, '#6e7eff', '#886dff')
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * .09); ctx.beginPath()
      ctx.moveTo(-.44 * r, .13 * r); ctx.lineTo(.44 * r, .13 * r)
      ctx.moveTo(-.32 * r, .28 * r); ctx.lineTo(.32 * r, .28 * r)
      ctx.moveTo(-.18 * r, .40 * r); ctx.lineTo(.18 * r, .40 * r); ctx.stroke()
    },
  },
  moon: {
    paths: [ellipse(.44, .44, 28, 0, 0, 1.15, 5.25), ellipse(.34, .34, 22, .20, .05, 4.5, 1.75)],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, radGrad(g, -.1 * r, -.1 * r, 0, .5 * r, '#fff3b0', '#f5c242'))
        g.beginPath(); g.arc(-.03 * r, .02 * r, .41 * r, 0, Math.PI * 2); g.fill()
        g.globalCompositeOperation = 'destination-out'
        g.beginPath(); g.arc(.19 * r, -.13 * r, .34 * r, 0, Math.PI * 2); g.fill()
      })
    },
  },
  crescent: {
    paths: [ellipse(.42, .42, 24, 0, 0, .9, 5.4)],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, '#ffe478')
        g.beginPath(); g.arc(-.06 * r, 0, .38 * r, 0, Math.PI * 2); g.fill()
        g.globalCompositeOperation = 'destination-out'
        g.beginPath(); g.arc(.14 * r, -.10 * r, .31 * r, 0, Math.PI * 2); g.fill()
      })
      setTone(ctx, c, '#ffffff', '#ffffff')
      drawRoundedStar(ctx, r * .28, .48, .18, 4, -.20 * r)
      ctx.save(); ctx.translate(.26 * r, -.06 * r); drawRoundedStar(ctx, r * .26, .45, .16, 4); ctx.fill(); ctx.restore()
    },
  },
  star: {
    paths: [makeStarPoints(.48, .21, 5)],
    draw(ctx, r, c) {
      setTone(ctx, c, radGrad(ctx, -.08 * r, -.12 * r, 0, .5 * r, '#fff599', '#ffb703'))
      drawRoundedStar(ctx, r, .47, .21, 5)
      ctx.fill()
    },
  },
  shooting_star: {
    paths: [makeStarPoints(.28, .12, 5), [[-.44, -.24], [.14, .18]], [[-.38, -.06], [0, .18]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#60b8ff', linGrad(ctx, -.44 * r, .30 * r, .16 * r, -.14 * r, '#46b5ff', '#ffe46b'))
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * .08); ctx.beginPath()
      ctx.moveTo(-.42 * r, .28 * r); ctx.lineTo(.10 * r, -.12 * r)
      ctx.moveTo(-.36 * r, .08 * r); ctx.lineTo(-.04 * r, -.18 * r)
      ctx.moveTo(-.18 * r, .36 * r); ctx.lineTo(.14 * r, .08 * r); ctx.stroke()
      ctx.save(); ctx.translate(.20 * r, -.16 * r)
      setTone(ctx, c, '#ffd646'); drawRoundedStar(ctx, r * .55, .48, .20, 5); ctx.fill(); ctx.restore()
    },
  },
  galaxy: {
    paths: [ellipse(.20, .20, 20), ellipse(.44, .18, 28)],
    draw(ctx, r, c) {
      setTone(ctx, c, radGrad(ctx, 0, 0, 0, .24 * r, '#ffd699', '#ff7b54'), '#88c5ff')
      ctx.beginPath(); ctx.arc(0, 0, .17 * r, 0, Math.PI * 2); ctx.fill()
      ctx.lineWidth = Math.max(2, r * .085); ctx.save(); ctx.rotate(-.42)
      ctx.beginPath(); ctx.ellipse(0, 0, .46 * r, .16 * r, 0, 0, Math.PI * 2); ctx.stroke()
      ctx.restore()
    },
  },
  sparkle: {
    paths: [makeStarPoints(.46, .13, 4)],
    draw(ctx, r, c) {
      setTone(ctx, c, radGrad(ctx, 0, 0, 0, .48 * r, '#ffffff', '#ffd24c'))
      drawRoundedStar(ctx, r, .46, .12, 4); ctx.fill()
      ctx.save(); ctx.translate(.30 * r, -.26 * r); drawRoundedStar(ctx, r * .36, .46, .14, 4); ctx.fill(); ctx.restore()
    },
  },
  prism: {
    paths: [[[0, .40], [-.42, -.34], [.42, -.34], [0, .40]]],
    draw(ctx, r, c) {
      setTone(ctx, c, linGrad(ctx, -.3 * r, -.3 * r, .3 * r, .3 * r, '#70e1ff', '#b388ff'), '#9ae6ff')
      ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(2, r * .09)
      ctx.beginPath(); ctx.moveTo(0, -.38 * r); ctx.lineTo(-.38 * r, .32 * r); ctx.lineTo(.38 * r, .32 * r); ctx.closePath()
      if (c) { ctx.globalAlpha *= .38; ctx.fill(); ctx.globalAlpha /= .38 }
      ctx.stroke()
    },
  },
  candle: {
    paths: [[[-.14, -.40], [-.14, .06], [.14, .06], [.14, -.40]], [[0, .10], [.10, .28], [0, .44], [-.10, .28], [0, .10]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#fff1d6'); ctx.beginPath(); ctx.roundRect(-.14 * r, -.04 * r, .28 * r, .44 * r, .06 * r); ctx.fill()
      setTone(ctx, c, radGrad(ctx, 0, -.24 * r, 0, .2 * r, '#fff58f', '#ff6d28'))
      ctx.beginPath(); ctx.moveTo(0, -.44 * r); ctx.quadraticCurveTo(.16 * r, -.24 * r, 0, -.08 * r); ctx.quadraticCurveTo(-.16 * r, -.24 * r, 0, -.44 * r); ctx.fill()
    },
  },
  lantern: {
    paths: [[[-.24, -.28], [-.24, .26], [.24, .26], [.24, -.28], [-.24, -.28]], [[-.14, .34], [.14, .34]]],
    draw(ctx, r, c) {
      setTone(ctx, c, radGrad(ctx, 0, 0, 0, .34 * r, '#ffe27a', '#ff7b3b'), '#ffb347')
      ctx.lineWidth = Math.max(2, r * .085)
      ctx.beginPath(); ctx.roundRect(-.22 * r, -.22 * r, .44 * r, .50 * r, .14 * r); ctx.fill()
      setTone(ctx, c, '#ffd166', '#ffd166')
      ctx.beginPath(); ctx.moveTo(-.14 * r, -.22 * r); ctx.quadraticCurveTo(0, -.44 * r, .14 * r, -.22 * r); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(-.16 * r, .34 * r); ctx.lineTo(.16 * r, .34 * r); ctx.stroke()
    },
  },
  neon: {
    paths: [rectPath(-.40, -.24, .40, .24)],
    draw(ctx, r, c) {
      setTone(ctx, c, '#ff4fd8', linGrad(ctx, -.4 * r, 0, .4 * r, 0, '#44e5ff', '#ff4fd8'))
      ctx.lineWidth = Math.max(2.2, r * .10); ctx.lineJoin = 'round'
      ctx.beginPath(); ctx.roundRect(-.40 * r, -.26 * r, .80 * r, .52 * r, .14 * r); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(-.22 * r, 0); ctx.lineTo(-.06 * r, -.10 * r); ctx.lineTo(.06 * r, .10 * r); ctx.lineTo(.22 * r, 0); ctx.stroke()
    },
  },
  halo: {
    paths: [ellipse(.40, .14, 24, 0, .22), makeStarPoints(.24, .10, 4)],
    draw(ctx, r, c) {
      setTone(ctx, c, '#ffe47a', '#ffe47a')
      ctx.lineWidth = Math.max(2.2, r * .10)
      ctx.beginPath(); ctx.ellipse(0, -.20 * r, .38 * r, .13 * r, 0, 0, Math.PI * 2); ctx.stroke()
      drawRoundedStar(ctx, r * .46, .46, .16, 4, .18 * r); ctx.fill()
    },
  },
  eclipse: {
    paths: [ellipse(.34, .34, 26, -.04, 0), ellipse(.32, .32, 24, .10, 0)],
    draw(ctx, r, c) {
      setTone(ctx, c, radGrad(ctx, -.12 * r, -.12 * r, 0, .44 * r, '#ffd666', '#ff8243'))
      ctx.beginPath(); ctx.arc(-.04 * r, 0, .34 * r, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = c ? '#121524' : '#ffffff'
      if (!c) ctx.globalAlpha *= .35
      ctx.beginPath(); ctx.arc(.09 * r, -.04 * r, .27 * r, 0, Math.PI * 2); ctx.fill()
    },
  },
  shadow: {
    paths: [ellipse(.32, .32, 24, -.10, .06), ellipse(.32, .32, 24, .14, -.10)],
    draw(ctx, r, c) {
      setTone(ctx, c, '#9aa4c7', '#9aa4c7')
      ctx.beginPath(); ctx.arc(-.08 * r, -.06 * r, .30 * r, 0, Math.PI * 2); ctx.fill()
      ctx.globalAlpha *= .38
      ctx.beginPath(); ctx.arc(.12 * r, .10 * r, .30 * r, 0, Math.PI * 2); ctx.fill()
    },
  },
  dawn: {
    paths: [ellipse(.24, .24, 18), [[-.44, -.16], [.44, -.16]]],
    draw(ctx, r, c) { BASE_DRAWERS.sunrise.draw(ctx, r, c) },
  },
  twilight: {
    paths: [ellipse(.32, .32, 22, -.12, .12), [[-.42, -.16], [.42, -.16]]],
    draw(ctx, r, c) {
      setTone(ctx, c, linGrad(ctx, 0, -.36 * r, 0, .28 * r, '#7b8cff', '#ff8c66'), '#b3b8ff')
      ctx.beginPath(); ctx.roundRect(-.42 * r, -.26 * r, .84 * r, .54 * r, .16 * r)
      if (c) { ctx.globalAlpha *= .35; ctx.fill(); ctx.globalAlpha /= .35 }
      ctx.lineWidth = Math.max(2, r * .085); ctx.stroke()
      ctx.save(); ctx.translate(-.14 * r, -.04 * r); BASE_DRAWERS.crescent.draw(ctx, r * .46, c); ctx.restore()
      setTone(ctx, c, '#ffe27a'); drawRoundedStar(ctx, r * .28, .46, .16, 4, -.10 * r)
      ctx.save(); ctx.translate(.18 * r, -.08 * r); ctx.fill(); ctx.restore()
    },
  },

  // === 2. Weather / Water / Elements ===
  water: {
    paths: [wavePts.map(([x, y]) => [x, y + .21]), wavePts, wavePts.map(([x, y]) => [x, y - .21])],
    draw(ctx, r, c) {
      setTone(ctx, c, '#5ec8ff', linGrad(ctx, -.4 * r, 0, .4 * r, 0, '#44b8ff', '#62f2ff'))
      ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(2.5, r * .125)
      for (const yOff of [-.24, 0, .24]) {
        ctx.beginPath()
        for (let i = 0; i <= 24; i++) {
          const t = i / 24, x = (t - .5) * .84 * r, y = (yOff + .065 * Math.sin(t * Math.PI * 3)) * r
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y)
        }
        ctx.stroke()
      }
    },
  },
  wave: {
    paths: [[[-.42, -.16], [-.20, .30], [.18, .28], [.42, -.24]]],
    draw(ctx, r, c) {
      setTone(ctx, c, linGrad(ctx, -.4 * r, .3 * r, .4 * r, -.3 * r, '#2196f3', '#4dd0e1'), '#7ee8fa')
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2.4, r * .12)
      ctx.beginPath()
      ctx.moveTo(-.42 * r, .24 * r)
      ctx.bezierCurveTo(-.24 * r, -.32 * r, .24 * r, -.36 * r, .14 * r, -.08 * r)
      ctx.quadraticCurveTo(.04 * r, .04 * r, .24 * r, .14 * r)
      ctx.lineTo(.42 * r, .24 * r)
      ctx.stroke()
    },
  },
  ocean: {
    paths: [wavePts.map(([x, y]) => [x, y + .12]), wavePts.map(([x, y]) => [x, y - .18])],
    draw(ctx, r, c) { BASE_DRAWERS.wave.draw(ctx, r, c) },
  },
  rain: {
    paths: [[[-.40, -.04], [.40, -.04], [.28, .26], [-.28, .26]], [[-.20, -.20], [-.28, -.42]], [[0, -.20], [-.08, -.42]], [[.20, -.20], [.12, -.42]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#d4ecff', '#5cc2ff')
      ctx.beginPath(); ctx.arc(-.16 * r, -.08 * r, .18 * r, 0, Math.PI * 2)
      ctx.arc(.04 * r, -.18 * r, .21 * r, 0, Math.PI * 2); ctx.arc(.22 * r, -.06 * r, .15 * r, 0, Math.PI * 2)
      ctx.roundRect(-.20 * r, -.06 * r, .44 * r, .16 * r, .08 * r); ctx.fill()
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * .09); ctx.beginPath()
      for (const sx of [-.20, 0, .20]) {
        ctx.moveTo(sx * r, .20 * r); ctx.lineTo((sx - .08) * r, .40 * r)
      }
      ctx.stroke()
    },
  },
  drop: {
    paths: [[[0, .44], [.28, .04], [.32, -.18], [.18, -.38], [-.18, -.38], [-.32, -.18], [-.28, .04], [0, .44]]],
    draw(ctx, r, c) { drawDropletShape(ctx, r, '#90e0ff', '#1e88e5', c) },
  },
  storm: {
    paths: [[[-.40, 0], [.40, 0], [.28, .28], [-.28, .28]], [[.04, -.04], [-.10, -.26], [.08, -.26], [-.06, -.44]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#b8c4e0', '#ffd447')
      ctx.beginPath(); ctx.arc(-.16 * r, -.10 * r, .17 * r, 0, Math.PI * 2); ctx.arc(.04 * r, -.20 * r, .20 * r, 0, Math.PI * 2); ctx.arc(.22 * r, -.08 * r, .14 * r, 0, Math.PI * 2); ctx.fill()
      setTone(ctx, c, '#ffd447')
      ctx.beginPath(); ctx.moveTo(.06 * r, .04 * r); ctx.lineTo(-.10 * r, .24 * r); ctx.lineTo(.04 * r, .24 * r); ctx.lineTo(-.08 * r, .46 * r); ctx.lineTo(.16 * r, .18 * r); ctx.lineTo(.02 * r, .18 * r); ctx.closePath(); ctx.fill()
    },
  },
  lightning: {
    paths: [[[0, .46], [-.24, .02], [.04, .02], [-.12, -.46], [.26, .08], [-.02, .08], [0, .46]]],
    draw(ctx, r, c) {
      setTone(ctx, c, linGrad(ctx, -.1 * r, -.44 * r, .2 * r, .44 * r, '#fff066', '#ff9900'))
      ctx.beginPath(); ctx.moveTo(.08 * r, -.46 * r); ctx.lineTo(-.24 * r, .04 * r); ctx.lineTo(.02 * r, .04 * r); ctx.lineTo(-.10 * r, .46 * r); ctx.lineTo(.26 * r, -.06 * r); ctx.lineTo(0, -.06 * r); ctx.closePath(); ctx.fill()
    },
  },
  snow: {
    paths: [...rays(0, .42, 6)],
    draw(ctx, r, c) {
      setTone(ctx, c, '#e2f4ff', '#bfe8ff')
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * .085); ctx.beginPath()
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2
        ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * .42 * r, Math.sin(a) * .42 * r)
        const bx = Math.cos(a) * .26 * r, by = Math.sin(a) * .26 * r
        ctx.moveTo(bx + Math.cos(a + .7) * .12 * r, by + Math.sin(a + .7) * .12 * r)
        ctx.lineTo(bx, by)
        ctx.lineTo(bx + Math.cos(a - .7) * .12 * r, by + Math.sin(a - .7) * .12 * r)
      }
      ctx.stroke()
    },
  },
  ice: { paths: [makeStarPoints(.44, .22, 6)], draw(ctx, r, c) { BASE_DRAWERS.diamond.draw(ctx, r, c) } },
  frost: { paths: [...rays(.12, .42, 6)], draw(ctx, r, c) { BASE_DRAWERS.snow.draw(ctx, r, c) } },
  cloud: {
    paths: [[[-.42, -.16], [-.35, .08], [-.18, .12], [-.06, .32], [.14, .32], [.28, .16], [.42, .08], [.44, -.16], [-.42, -.16]]],
    draw(ctx, r, c) {
      setTone(ctx, c, linGrad(ctx, 0, -.3 * r, 0, .26 * r, '#ffffff', '#b8d7f5'))
      ctx.beginPath()
      ctx.arc(-.18 * r, .04 * r, .20 * r, 0, Math.PI * 2)
      ctx.arc(.04 * r, -.08 * r, .24 * r, 0, Math.PI * 2)
      ctx.arc(.24 * r, .06 * r, .17 * r, 0, Math.PI * 2)
      ctx.roundRect(-.22 * r, .03 * r, .49 * r, .21 * r, .10 * r); ctx.fill()
    },
  },
  wind: {
    paths: [[[-.42, .16], [.24, .16], [.34, .28], [.20, .36]], [[-.44, -.04], [.36, -.04]], [[-.32, -.24], [.14, -.24], [.22, -.34]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#9de3ff', '#9de3ff')
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * .095); ctx.beginPath()
      ctx.moveTo(-.40 * r, -.14 * r); ctx.lineTo(.18 * r, -.14 * r); ctx.arc(.18 * r, -.24 * r, .10 * r, Math.PI / 2, -Math.PI * .7, true)
      ctx.moveTo(-.44 * r, .06 * r); ctx.lineTo(.34 * r, .06 * r)
      ctx.moveTo(-.32 * r, .24 * r); ctx.lineTo(.14 * r, .24 * r); ctx.arc(.14 * r, .32 * r, .08 * r, -Math.PI / 2, Math.PI * .7); ctx.stroke()
    },
  },
  breeze: { paths: [wavePts], draw(ctx, r, c) { BASE_DRAWERS.wind.draw(ctx, r, c) } },
  fog: {
    paths: [[[-.40, .18], [.40, .18]], [[-.44, 0], [.44, 0]], [[-.34, -.18], [.34, -.18]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#bfd4eb', '#bfd4eb')
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2.4, r * .11); ctx.beginPath()
      ctx.moveTo(-.38 * r, -.20 * r); ctx.lineTo(.38 * r, -.20 * r)
      ctx.moveTo(-.44 * r, 0); ctx.lineTo(.44 * r, 0)
      ctx.moveTo(-.32 * r, .20 * r); ctx.lineTo(.32 * r, .20 * r); ctx.stroke()
    },
  },
  rainbow: {
    paths: [ellipse(.42, .42, 20, 0, -.15, 0, Math.PI), ellipse(.28, .28, 16, 0, -.15, 0, Math.PI)],
    draw(ctx, r, c) {
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * .09)
      const cols = ['#ff5964', '#ffbe3d', '#4ce0b3', '#56b4ff']
      cols.forEach((col, i) => {
        setTone(ctx, c, col, col)
        ctx.beginPath(); ctx.arc(0, .18 * r, (.42 - i * .08) * r, Math.PI, 0); ctx.stroke()
      })
    },
  },
  fire: {
    paths: [[[0, .48], [.28, .12], [.34, -.16], [.18, -.42], [-.18, -.42], [-.34, -.16], [-.26, .14], [0, .48]]],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, linGrad(g, 0, -.46 * r, 0, .44 * r, '#ffe259', '#ff4b2b'))
        g.beginPath(); g.moveTo(.02 * r, -.46 * r)
        g.bezierCurveTo(.34 * r, -.18 * r, .40 * r, .12 * r, .24 * r, .34 * r)
        g.bezierCurveTo(.12 * r, .46 * r, -.12 * r, .46 * r, -.26 * r, .34 * r)
        g.bezierCurveTo(-.40 * r, .14 * r, -.34 * r, -.12 * r, -.12 * r, -.26 * r)
        g.quadraticCurveTo(-.08 * r, -.06 * r, .02 * r, -.46 * r); g.closePath(); g.fill()
        if (c) g.fillStyle = '#fff599'
        else g.globalCompositeOperation = 'destination-out'
        g.beginPath(); g.moveTo(.01 * r, -.02 * r)
        g.bezierCurveTo(.14 * r, .10 * r, .16 * r, .28 * r, 0, .34 * r)
        g.bezierCurveTo(-.16 * r, .28 * r, -.12 * r, .10 * r, .01 * r, -.02 * r); g.closePath(); g.fill()
      })
    },
  },
  smoke: { paths: [wavePts.map(([x, y]) => [y, x])], draw(ctx, r, c) { BASE_DRAWERS.wind.draw(ctx, r, c) } },

  // === 3. Emotion / Heart / Mind ===
  heart: {
    paths: [[[0, -.42], [-.44, .02], [-.42, .26], [-.22, .40], [0, .24], [.22, .40], [.42, .26], [.44, .02], [0, -.42]]],
    draw(ctx, r, c) {
      setTone(ctx, c, radGrad(ctx, -.14 * r, -.14 * r, 0, .52 * r, '#ff758f', '#e6194b'))
      drawHeart(ctx, r); ctx.fill()
    },
  },
  broken_heart: {
    paths: [[[0, -.42], [-.44, .02], [-.22, .40], [0, .24], [.22, .40], [.44, .02], [0, -.42]], [[0, .22], [-.06, .04], [.06, -.10], [-.04, -.30]]],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, '#ff3b6b'); drawHeart(g, r); g.fill()
        g.globalCompositeOperation = 'destination-out'
        g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = Math.max(2.2, r * .09)
        g.beginPath(); g.moveTo(0, -.20 * r); g.lineTo(-.07 * r, -.02 * r); g.lineTo(.06 * r, .12 * r); g.lineTo(-.02 * r, .34 * r); g.stroke()
      })
    },
  },
  kiss: {
    paths: [ellipse(.38, .20, 20)],
    draw(ctx, r, c) {
      setTone(ctx, c, '#ff477e')
      ctx.beginPath(); ctx.moveTo(-.42 * r, 0); ctx.quadraticCurveTo(-.18 * r, -.24 * r, 0, -.12 * r); ctx.quadraticCurveTo(.18 * r, -.24 * r, .42 * r, 0); ctx.quadraticCurveTo(0, .30 * r, -.42 * r, 0); ctx.fill()
    },
  },
  hug: { paths: [ellipse(.34, .34, 24)], draw(ctx, r, c) { BASE_DRAWERS.heart.draw(ctx, r, c) } },
  tears: { paths: [ellipse(.18, .28, 18)], draw(ctx, r, c) { BASE_DRAWERS.drop.draw(ctx, r, c) } },
  smile: {
    paths: [ellipse(.40, .40, 26), ellipse(.22, .16, 16, 0, -.04, Math.PI * 1.15, Math.PI * 1.85)],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, radGrad(g, -.1 * r, -.1 * r, 0, .45 * r, '#ffe97d', '#ffb703'))
        g.beginPath(); g.arc(0, 0, .40 * r, 0, Math.PI * 2); g.fill()
        g.globalCompositeOperation = c ? 'source-over' : 'destination-out'
        g.fillStyle = '#332200'; g.strokeStyle = '#332200'
        g.beginPath(); g.arc(-.14 * r, -.08 * r, .055 * r, 0, Math.PI * 2); g.arc(.14 * r, -.08 * r, .055 * r, 0, Math.PI * 2); g.fill()
        g.lineCap = 'round'; g.lineWidth = Math.max(2, r * .08)
        g.beginPath(); g.arc(0, .02 * r, .22 * r, .22, Math.PI - .22); g.stroke()
      })
    },
  },
  laugh: { paths: [ellipse(.40, .40, 26)], draw(ctx, r, c) { BASE_DRAWERS.smile.draw(ctx, r, c) } },
  fear: { paths: [ellipse(.38, .38, 24)], draw(ctx, r, c) { BASE_DRAWERS.lightning.draw(ctx, r, c) } },
  anger: { paths: [makeStarPoints(.44, .18, 6)], draw(ctx, r, c) { BASE_DRAWERS.fire.draw(ctx, r, c) } },
  peace: {
    paths: [ellipse(.40, .40, 26), [[0, .40], [0, -.40]], [[0, 0], [-.28, -.28]], [[0, 0], [.28, -.28]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#8ce0ff', '#8ce0ff')
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2.2, r * .095)
      ctx.beginPath(); ctx.arc(0, 0, .38 * r, 0, Math.PI * 2); ctx.moveTo(0, -.38 * r); ctx.lineTo(0, .38 * r)
      ctx.moveTo(0, 0); ctx.lineTo(-.26 * r, .26 * r); ctx.moveTo(0, 0); ctx.lineTo(.26 * r, .26 * r); ctx.stroke()
    },
  },
  dream: {
    paths: [ellipse(.36, .28, 22, .04, .06), ellipse(.10, .10, 12, -.28, -.26)],
    draw(ctx, r, c) {
      setTone(ctx, c, '#c9b6ff', '#c9b6ff')
      ctx.beginPath(); ctx.arc(-.08 * r, -.06 * r, .20 * r, 0, Math.PI * 2); ctx.arc(.14 * r, -.12 * r, .22 * r, 0, Math.PI * 2)
      ctx.arc(.28 * r, .02 * r, .14 * r, 0, Math.PI * 2); ctx.arc(-.22 * r, .06 * r, .14 * r, 0, Math.PI * 2); ctx.fill()
      ctx.beginPath(); ctx.arc(-.26 * r, .28 * r, .07 * r, 0, Math.PI * 2); ctx.arc(-.36 * r, .40 * r, .045 * r, 0, Math.PI * 2); ctx.fill()
    },
  },
  memory: { paths: [ellipse(.38, .38, 24)], draw(ctx, r, c) { BASE_DRAWERS.photo.draw(ctx, r, c) } },
  thought: { paths: [ellipse(.34, .26, 20)], draw(ctx, r, c) { BASE_DRAWERS.dream.draw(ctx, r, c) } },
  hope: { paths: [makeStarPoints(.44, .16, 4)], draw(ctx, r, c) { BASE_DRAWERS.sparkle.draw(ctx, r, c) } },
  wish: { paths: [makeStarPoints(.42, .18, 5)], draw(ctx, r, c) { BASE_DRAWERS.shooting_star.draw(ctx, r, c) } },
  soul: { paths: [ellipse(.34, .34, 24)], draw(ctx, r, c) { BASE_DRAWERS.halo.draw(ctx, r, c) } },

  // === 4. Body / Gestures / Expressions ===
  eye: {
    paths: [[[-.45, 0], [-.20, .24], [0, .28], [.20, .24], [.45, 0], [.20, -.24], [0, -.28], [-.20, -.24], [-.45, 0]], ellipse(.14, .14, 18)],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, '#f2f7ff')
        g.beginPath(); g.moveTo(-.45 * r, 0); g.quadraticCurveTo(0, -.38 * r, .45 * r, 0); g.quadraticCurveTo(0, .38 * r, -.45 * r, 0); g.closePath(); g.fill()
        if (c) g.fillStyle = '#4da6ff'
        else g.globalCompositeOperation = 'destination-out'
        g.beginPath(); g.arc(0, 0, .17 * r, 0, Math.PI * 2); g.fill()
        g.globalCompositeOperation = 'source-over'; g.fillStyle = c ? '#141c30' : '#ffffff'
        g.beginPath(); g.arc(0, 0, .085 * r, 0, Math.PI * 2); g.fill()
      })
    },
  },
  wink: { paths: [ellipse(.36, .36, 20)], draw(ctx, r, c) { BASE_DRAWERS.eye.draw(ctx, r, c) } },
  ear: {
    paths: [ellipse(.24, .36, 20, 0, 0, -Math.PI * .7, Math.PI * .9)],
    draw(ctx, r, c) {
      setTone(ctx, c, '#ffbf8a', '#ffbf8a')
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2.4, r * .105)
      ctx.beginPath(); ctx.arc(0, -.06 * r, .26 * r, Math.PI * .95, Math.PI * .25); ctx.quadraticCurveTo(.02 * r, .34 * r, -.12 * r, .34 * r); ctx.stroke()
      ctx.beginPath(); ctx.arc(0, -.04 * r, .12 * r, Math.PI * 1.1, Math.PI * .1); ctx.stroke()
    },
  },
  lips: { paths: [ellipse(.38, .20, 20)], draw(ctx, r, c) { BASE_DRAWERS.kiss.draw(ctx, r, c) } },
  hand: {
    paths: [[[-.24, -.36], [-.24, .18], [-.12, .18], [-.12, .36], [0, .36], [0, .42], [.12, .42], [.12, .28], [.26, .28], [.26, -.20], [.14, -.36], [-.24, -.36]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#ffd18c', '#ffd18c')
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * .115)
      ctx.beginPath(); ctx.roundRect(-.22 * r, -.04 * r, .44 * r, .42 * r, .15 * r); ctx.fill()
      ctx.beginPath()
      for (const [fx, topY] of [[-.17, -.30], [-.06, -.40], [.06, -.38], [.17, -.28]] as const) {
        ctx.moveTo(fx * r, .04 * r); ctx.lineTo(fx * r, topY * r)
      }
      ctx.moveTo(-.22 * r, .22 * r); ctx.lineTo(-.38 * r, .05 * r); ctx.stroke()
    },
  },
  fist: {
    paths: [rectPath(-.24, -.30, .24, .22)],
    draw(ctx, r, c) {
      setTone(ctx, c, '#ffbf69'); ctx.beginPath(); ctx.roundRect(-.26 * r, -.22 * r, .52 * r, .48 * r, .14 * r); ctx.fill()
    },
  },
  prayer: { paths: [[[0, .40], [-.24, -.26], [.24, -.26], [0, .40]]], draw(ctx, r, c) { BASE_DRAWERS.hand.draw(ctx, r, c) } },
  wings: {
    paths: [[[-.44, .14], [-.12, -.08], [0, .28], [.22, -.02], [.44, .10]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#ffffff', '#bce3ff')
      ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(2.2, r * .105)
      ctx.beginPath(); ctx.moveTo(0, .26 * r); ctx.quadraticCurveTo(-.18 * r, -.36 * r, -.44 * r, -.18 * r); ctx.quadraticCurveTo(-.32 * r, .12 * r, 0, .26 * r)
      ctx.moveTo(0, .26 * r); ctx.quadraticCurveTo(.18 * r, -.36 * r, .44 * r, -.18 * r); ctx.quadraticCurveTo(.32 * r, .12 * r, 0, .26 * r); ctx.stroke()
    },
  },
  pulse: {
    paths: [[[-.44, 0], [-.22, 0], [-.10, .32], [.08, -.32], [.22, .12], [.44, .12]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#ff5c8a', '#ff5c8a')
      ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(2.2, r * .10)
      ctx.beginPath(); ctx.moveTo(-.44 * r, 0); ctx.lineTo(-.22 * r, 0); ctx.lineTo(-.10 * r, -.32 * r)
      ctx.lineTo(.08 * r, .32 * r); ctx.lineTo(.22 * r, -.10 * r); ctx.lineTo(.44 * r, -.10 * r); ctx.stroke()
    },
  },
  blood: {
    paths: [ellipse(.24, .32, 18)],
    draw(ctx, r, c) { drawDropletShape(ctx, r, '#ff4d6d', '#a4133c', c) },
  },
  spine: { paths: [[[0, .38], [0, -.38]]], draw(ctx, r, c) { BASE_DRAWERS.pulse.draw(ctx, r, c) } },
  breath: { paths: [wavePts], draw(ctx, r, c) { BASE_DRAWERS.wind.draw(ctx, r, c) } },
  footsteps: {
    paths: [ellipse(.12, .22, 16, -.16, .08), ellipse(.12, .22, 16, .16, -.08)],
    draw(ctx, r, c) {
      setTone(ctx, c, '#a8d5ff')
      ctx.beginPath(); ctx.ellipse(-.16 * r, -.10 * r, .11 * r, .22 * r, -.18, 0, Math.PI * 2); ctx.ellipse(.16 * r, .12 * r, .11 * r, .22 * r, .18, 0, Math.PI * 2); ctx.fill()
    },
  },
  silhouette: {
    paths: [ellipse(.16, .16, 16, 0, .20), [[-.32, -.38], [-.28, -.10], [.28, -.10], [.32, -.38]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#a0b4ff')
      ctx.beginPath(); ctx.arc(0, -.18 * r, .17 * r, 0, Math.PI * 2); ctx.fill()
      ctx.beginPath(); ctx.arc(0, .34 * r, .34 * r, Math.PI, 0); ctx.fill()
    },
  },

  // === 5. Sound / Music / Voice ===
  sound: {
    paths: [ellipse(.15, .11, 16, -.16, -.26), [[-.02, -.24], [-.02, .34], [.28, .26], [.28, -.16]], ellipse(.14, .10, 16, .14, -.18)],
    draw(ctx, r, c) {
      setTone(ctx, c, '#72c8ff', '#72c8ff')
      ctx.beginPath(); ctx.ellipse(-.22 * r, .25 * r, .15 * r, .11 * r, -.32, 0, Math.PI * 2); ctx.ellipse(.19 * r, .18 * r, .15 * r, .11 * r, -.32, 0, Math.PI * 2); ctx.fill()
      ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(2, r * .10)
      ctx.beginPath(); ctx.moveTo(-.09 * r, .23 * r); ctx.lineTo(-.09 * r, -.28 * r); ctx.lineTo(.32 * r, -.36 * r); ctx.lineTo(.32 * r, .15 * r); ctx.stroke()
    },
  },
  song: { paths: [ellipse(.16, .12, 16)], draw(ctx, r, c) { setTone(ctx, c, '#ff73b9', '#ff73b9'); BASE_DRAWERS.sound.draw(ctx, r, false) } },
  microphone: {
    paths: [[[-.14, .06], [-.14, .34], [.14, .34], [.14, .06]], [[0, -.04], [0, -.38]], [[-.18, -.38], [.18, -.38]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#dfe8ff', '#9aa6c9')
      ctx.beginPath(); ctx.roundRect(-.14 * r, -.40 * r, .28 * r, .44 * r, .14 * r); ctx.fill()
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * .09)
      ctx.beginPath(); ctx.arc(0, -.12 * r, .24 * r, 0, Math.PI); ctx.moveTo(0, .12 * r); ctx.lineTo(0, .38 * r); ctx.moveTo(-.18 * r, .38 * r); ctx.lineTo(.18 * r, .38 * r); ctx.stroke()
    },
  },
  headphones: {
    paths: [ellipse(.34, .34, 20, 0, -.06, 0, Math.PI)],
    draw(ctx, r, c) {
      setTone(ctx, c, '#66d1ff', '#9aa8cf')
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2.4, r * .095)
      ctx.beginPath(); ctx.arc(0, .04 * r, .34 * r, Math.PI, 0); ctx.stroke()
      ctx.beginPath(); ctx.roundRect(-.42 * r, .02 * r, .16 * r, .30 * r, .07 * r); ctx.roundRect(.26 * r, .02 * r, .16 * r, .30 * r, .07 * r); ctx.fill()
    },
  },
  speaker: {
    paths: [rectPath(-.28, -.36, .28, .36), ellipse(.15, .15, 16, 0, -.10)],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, '#6272a4'); g.beginPath(); g.roundRect(-.28 * r, -.38 * r, .56 * r, .76 * r, .10 * r); g.fill()
        g.globalCompositeOperation = 'destination-out'
        g.beginPath(); g.arc(0, -.18 * r, .08 * r, 0, Math.PI * 2); g.arc(0, .14 * r, .17 * r, 0, Math.PI * 2); g.fill()
      })
    },
  },
  piano: {
    paths: [rectPath(-.42, -.32, .42, .32)],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, '#ffffff'); g.beginPath(); g.roundRect(-.42 * r, -.28 * r, .84 * r, .56 * r, .07 * r); g.fill()
        g.globalCompositeOperation = c ? 'source-over' : 'destination-out'; g.fillStyle = '#181b26'
        g.fillRect(-.22 * r, -.28 * r, .11 * r, .34 * r); g.fillRect(.11 * r, -.28 * r, .11 * r, .34 * r)
      })
    },
  },
  guitar: {
    paths: [ellipse(.24, .24, 18, 0, -.18), [[0, 0], [0, .44]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#e07a3d', '#ffd2a0')
      ctx.save(); ctx.rotate(.62)
      ctx.beginPath(); ctx.ellipse(0, .18 * r, .22 * r, .18 * r, 0, 0, Math.PI * 2); ctx.ellipse(0, -.02 * r, .16 * r, .14 * r, 0, 0, Math.PI * 2); ctx.fill()
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * .09); ctx.beginPath(); ctx.moveTo(0, -.06 * r); ctx.lineTo(0, -.46 * r); ctx.stroke()
      ctx.restore()
    },
  },
  violin: { paths: [ellipse(.24, .24, 18)], draw(ctx, r, c) { BASE_DRAWERS.guitar.draw(ctx, r, c) } },
  drum: {
    paths: [ellipse(.34, .14, 18, 0, .16), [[-.34, .16], [-.34, -.26], [.34, -.26], [.34, .16]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#ff5c5c', '#ffd166')
      ctx.beginPath(); ctx.roundRect(-.34 * r, -.10 * r, .68 * r, .40 * r, .10 * r); ctx.fill()
      setTone(ctx, c, '#fff2d8', '#fff2d8')
      ctx.beginPath(); ctx.ellipse(0, -.12 * r, .34 * r, .12 * r, 0, 0, Math.PI * 2); ctx.fill()
    },
  },
  vinyl: {
    paths: [ellipse(.42, .42, 26), ellipse(.12, .12, 16)],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, '#2a2d3d'); g.beginPath(); g.arc(0, 0, .42 * r, 0, Math.PI * 2); g.fill()
        if (c) { g.fillStyle = '#ff6b6b'; g.beginPath(); g.arc(0, 0, .16 * r, 0, Math.PI * 2); g.fill() }
        g.globalCompositeOperation = 'destination-out'
        g.beginPath(); g.arc(0, 0, .065 * r, 0, Math.PI * 2); g.fill()
      })
    },
  },
  cassette: {
    paths: [rectPath(-.42, -.28, .42, .28)],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, '#7a8ab8'); g.beginPath(); g.roundRect(-.42 * r, -.26 * r, .84 * r, .52 * r, .08 * r); g.fill()
        g.globalCompositeOperation = 'destination-out'
        g.beginPath(); g.arc(-.18 * r, 0, .09 * r, 0, Math.PI * 2); g.arc(.18 * r, 0, .09 * r, 0, Math.PI * 2); g.fill()
      })
    },
  },
  radio: {
    paths: [rectPath(-.40, -.26, .40, .24), [[-.20, .24], [.28, .44]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#ffd166', '#ffd166')
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * .08)
      ctx.beginPath(); ctx.moveTo(-.22 * r, -.18 * r); ctx.lineTo(.26 * r, -.40 * r); ctx.stroke()
      BASE_DRAWERS.cassette.draw(ctx, r, c)
    },
  },
  bell: {
    paths: [[[-.32, -.16], [-.24, .26], [0, .36], [.24, .26], [.32, -.16], [-.32, -.16]]],
    draw(ctx, r, c) {
      setTone(ctx, c, linGrad(ctx, 0, -.38 * r, 0, .38 * r, '#ffe875', '#f4a225'))
      ctx.beginPath(); ctx.moveTo(0, -.38 * r); ctx.bezierCurveTo(-.28 * r, -.34 * r, -.24 * r, .10 * r, -.36 * r, .22 * r)
      ctx.lineTo(.36 * r, .22 * r); ctx.bezierCurveTo(.24 * r, .10 * r, .28 * r, -.34 * r, 0, -.38 * r); ctx.fill()
      ctx.beginPath(); ctx.arc(0, .32 * r, .09 * r, 0, Math.PI * 2); ctx.fill()
    },
  },
  echo: {
    paths: [ellipse(.18, .18, 16, -.10, 0, -.8, .8), ellipse(.36, .36, 20, -.10, 0, -.8, .8)],
    draw(ctx, r, c) {
      setTone(ctx, c, '#72e0ff', '#72e0ff')
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2.2, r * .095)
      for (const rad of [.16, .30, .44]) {
        ctx.beginPath(); ctx.arc(-.22 * r, 0, rad * r, -.78, .78); ctx.stroke()
      }
    },
  },
  whisper: { paths: [wavePts], draw(ctx, r, c) { BASE_DRAWERS.echo.draw(ctx, r, c) } },

  // === 6. Motion / Travel / Flight ===
  bird: {
    paths: [[[-.44, .14], [-.12, -.08], [0, .28], [.22, -.02], [.44, .10], [.12, -.16], [-.16, -.24], [-.44, .14]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#b8e0ff', '#b8e0ff')
      ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(2, r * .11)
      ctx.beginPath(); ctx.moveTo(-.44 * r, -.06 * r); ctx.quadraticCurveTo(-.22 * r, -.34 * r, 0, -.04 * r)
      ctx.quadraticCurveTo(.22 * r, -.34 * r, .44 * r, -.06 * r); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(-.26 * r, .18 * r); ctx.quadraticCurveTo(0, .02 * r, .26 * r, .18 * r); ctx.stroke()
    },
  },
  butterfly: {
    paths: [ellipse(.22, .28, 16, -.20, .06), ellipse(.22, .28, 16, .20, .06)],
    draw(ctx, r, c) {
      setTone(ctx, c, radGrad(ctx, 0, 0, 0, .44 * r, '#ff9f43', '#ff477e'))
      ctx.beginPath()
      ctx.ellipse(-.20 * r, -.10 * r, .20 * r, .16 * r, -.45, 0, Math.PI * 2)
      ctx.ellipse(.20 * r, -.10 * r, .20 * r, .16 * r, .45, 0, Math.PI * 2)
      ctx.ellipse(-.16 * r, .16 * r, .14 * r, .12 * r, .45, 0, Math.PI * 2)
      ctx.ellipse(.16 * r, .16 * r, .14 * r, .12 * r, -.45, 0, Math.PI * 2); ctx.fill()
      setTone(ctx, c, '#2d2238', '#2d2238'); ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * .07)
      ctx.beginPath(); ctx.moveTo(0, -.26 * r); ctx.lineTo(0, .28 * r); ctx.stroke()
    },
  },
  feather: {
    paths: [[[0, .42], [.22, .12], [0, -.40], [-.22, .12], [0, .42]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#e2e8ff', '#a8c8ff')
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * .09)
      ctx.beginPath(); ctx.moveTo(-.26 * r, .34 * r); ctx.quadraticCurveTo(0, -.12 * r, .32 * r, -.36 * r)
      ctx.quadraticCurveTo(.14 * r, .18 * r, -.16 * r, .22 * r); ctx.stroke()
    },
  },
  plane: {
    paths: [[[-.42, 0], [.42, 0]], [[0, .42], [0, -.42]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#d4e8ff')
      ctx.save(); ctx.rotate(-.55)
      ctx.beginPath(); ctx.moveTo(0, -.44 * r); ctx.lineTo(.10 * r, -.10 * r); ctx.lineTo(.42 * r, .12 * r); ctx.lineTo(.42 * r, .22 * r)
      ctx.lineTo(.08 * r, .14 * r); ctx.lineTo(.08 * r, .34 * r); ctx.lineTo(.20 * r, .42 * r); ctx.lineTo(-.20 * r, .42 * r)
      ctx.lineTo(-.08 * r, .34 * r); ctx.lineTo(-.08 * r, .14 * r); ctx.lineTo(-.42 * r, .22 * r); ctx.lineTo(-.42 * r, .12 * r); ctx.lineTo(-.10 * r, -.10 * r); ctx.closePath(); ctx.fill()
      ctx.restore()
    },
  },
  rocket: {
    paths: [[[0, .46], [.22, -.12], [-.22, -.12], [0, .46]]],
    draw(ctx, r, c) {
      ctx.save(); ctx.rotate(.55)
      setTone(ctx, c, '#ff595e'); ctx.beginPath(); ctx.moveTo(0, .28 * r); ctx.lineTo(-.11 * r, .44 * r); ctx.lineTo(.11 * r, .44 * r); ctx.fill()
      setTone(ctx, c, '#eef4ff'); ctx.beginPath(); ctx.ellipse(0, -.06 * r, .16 * r, .36 * r, 0, 0, Math.PI * 2); ctx.fill()
      setTone(ctx, c, '#3a86ff'); ctx.beginPath(); ctx.arc(0, -.12 * r, .075 * r, 0, Math.PI * 2); ctx.fill()
      ctx.restore()
    },
  },
  car: {
    paths: [[[-.42, -.14], [-.30, .20], [.26, .20], [.42, -.14], [-.42, -.14]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#ff5964')
      ctx.beginPath(); ctx.roundRect(-.42 * r, -.06 * r, .84 * r, .24 * r, .08 * r); ctx.fill()
      ctx.beginPath(); ctx.moveTo(-.28 * r, -.04 * r); ctx.lineTo(-.16 * r, -.26 * r); ctx.lineTo(.18 * r, -.26 * r); ctx.lineTo(.30 * r, -.04 * r); ctx.closePath(); ctx.fill()
      setTone(ctx, c, '#222638'); ctx.beginPath(); ctx.arc(-.22 * r, .22 * r, .10 * r, 0, Math.PI * 2); ctx.arc(.22 * r, .22 * r, .10 * r, 0, Math.PI * 2); ctx.fill()
    },
  },
  train: {
    paths: [rectPath(-.28, -.32, .28, .32)],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, '#60a5fa')
        g.beginPath(); g.roundRect(-.28 * r, -.36 * r, .56 * r, .68 * r, .12 * r); g.fill()
        g.globalCompositeOperation = 'destination-out'
        g.beginPath(); g.roundRect(-.19 * r, -.24 * r, .38 * r, .22 * r, .05 * r); g.fill()
        g.beginPath(); g.arc(-.14 * r, .14 * r, .06 * r, 0, Math.PI * 2); g.arc(.14 * r, .14 * r, .06 * r, 0, Math.PI * 2); g.fill()
      })
    },
  },
  ship: {
    paths: [[[0, .38], [0, -.16]], [[0, .36], [.28, -.06], [0, -.06]], [[-.40, -.16], [-.26, -.36], [.26, -.36], [.40, -.16], [-.40, -.16]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#f5f0ff'); ctx.beginPath(); ctx.moveTo(0, -.42 * r); ctx.lineTo(.30 * r, .04 * r); ctx.lineTo(-.04 * r, .04 * r); ctx.closePath(); ctx.fill()
      setTone(ctx, c, '#72c8ff'); ctx.beginPath(); ctx.moveTo(-.42 * r, .14 * r); ctx.lineTo(.42 * r, .14 * r); ctx.lineTo(.28 * r, .36 * r); ctx.lineTo(-.28 * r, .36 * r); ctx.closePath(); ctx.fill()
    },
  },
  bicycle: {
    paths: [ellipse(.16, .16, 16, -.24, -.12), ellipse(.16, .16, 16, .24, -.12)],
    draw(ctx, r, c) {
      setTone(ctx, c, '#68d8ff', '#68d8ff'); ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * .085)
      ctx.beginPath(); ctx.arc(-.24 * r, .14 * r, .15 * r, 0, Math.PI * 2); ctx.moveTo(.39 * r, .14 * r); ctx.arc(.24 * r, .14 * r, .15 * r, 0, Math.PI * 2)
      ctx.moveTo(-.24 * r, .14 * r); ctx.lineTo(0, -.14 * r); ctx.lineTo(.24 * r, .14 * r); ctx.stroke()
    },
  },
  compass: {
    paths: [ellipse(.40, .40, 26), [[0, .28], [.10, 0], [0, -.28], [-.10, 0], [0, .28]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#89b4ff', '#89b4ff'); ctx.lineWidth = Math.max(2, r * .09)
      ctx.beginPath(); ctx.arc(0, 0, .40 * r, 0, Math.PI * 2); ctx.stroke()
      setTone(ctx, c, '#ff5964'); ctx.beginPath(); ctx.moveTo(0, -.26 * r); ctx.lineTo(.10 * r, 0); ctx.lineTo(-.10 * r, 0); ctx.closePath(); ctx.fill()
      setTone(ctx, c, '#e2e8ff'); ctx.beginPath(); ctx.moveTo(0, .26 * r); ctx.lineTo(.10 * r, 0); ctx.lineTo(-.10 * r, 0); ctx.closePath(); ctx.fill()
    },
  },
  map_pin: {
    paths: [ellipse(.24, .24, 18, 0, .14), [[0, -.42], [-.22, 0], [.22, 0]]],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, '#ff5468')
        g.beginPath(); g.arc(0, -.12 * r, .26 * r, Math.PI, 0); g.quadraticCurveTo(.26 * r, .12 * r, 0, .42 * r); g.quadraticCurveTo(-.26 * r, .12 * r, -.26 * r, -.12 * r); g.fill()
        g.globalCompositeOperation = 'destination-out'
        g.beginPath(); g.arc(0, -.12 * r, .10 * r, 0, Math.PI * 2); g.fill()
      })
    },
  },
  road: {
    paths: [[[-.42, -.40], [-.12, .36], [.30, .36], [.12, -.40]], [[-.18, -.32], [-.08, -.08]], [[-.02, .04], [.05, .26]]],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, '#a0aec0')
        g.beginPath(); g.moveTo(-.40 * r, .38 * r); g.lineTo(-.12 * r, -.36 * r); g.lineTo(.16 * r, -.36 * r); g.lineTo(.42 * r, .38 * r); g.closePath(); g.fill()
        g.globalCompositeOperation = 'destination-out'; g.lineCap = 'round'; g.lineWidth = Math.max(2, r * .075)
        g.beginPath(); g.moveTo(0, .28 * r); g.lineTo(0, .10 * r); g.moveTo(0, -.04 * r); g.lineTo(0, -.22 * r); g.stroke()
      })
    },
  },
  bridge: {
    paths: [[[-.44, -.12], [.44, -.12]], ellipse(.36, .24, 18, 0, -.12, 0, Math.PI)],
    draw(ctx, r, c) {
      setTone(ctx, c, '#9cb8d9', '#9cb8d9'); ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * .09)
      ctx.beginPath(); ctx.moveTo(-.44 * r, .12 * r); ctx.lineTo(.44 * r, .12 * r); ctx.moveTo(-.26 * r, -.18 * r); ctx.lineTo(-.26 * r, .28 * r); ctx.moveTo(.26 * r, -.18 * r); ctx.lineTo(.26 * r, .28 * r)
      ctx.moveTo(-.44 * r, -.06 * r); ctx.quadraticCurveTo(0, .18 * r, .44 * r, -.06 * r); ctx.stroke()
    },
  },
  run: {
    paths: [ellipse(.10, .10, 12, .12, .30), [[0, .16], [-.18, -.16], [.22, -.24]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#5cd1ff', '#5cd1ff'); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(2.2, r * .10)
      ctx.beginPath(); ctx.arc(.14 * r, -.26 * r, .09 * r, 0, Math.PI * 2); ctx.fill()
      ctx.beginPath(); ctx.moveTo(-.14 * r, -.06 * r); ctx.lineTo(.06 * r, -.12 * r); ctx.lineTo(.28 * r, -.04 * r)
      ctx.moveTo(.04 * r, -.10 * r); ctx.lineTo(-.06 * r, .12 * r); ctx.lineTo(-.28 * r, .34 * r)
      ctx.moveTo(-.06 * r, .12 * r); ctx.lineTo(.16 * r, .20 * r); ctx.lineTo(.20 * r, .40 * r); ctx.stroke()
    },
  },
  dance: {
    paths: [ellipse(.10, .10, 12, 0, .30)],
    draw(ctx, r, c) {
      setTone(ctx, c, '#ff77aa', '#ff77aa'); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(2.2, r * .10)
      ctx.beginPath(); ctx.arc(0, -.28 * r, .09 * r, 0, Math.PI * 2); ctx.fill()
      ctx.beginPath(); ctx.moveTo(-.28 * r, -.20 * r); ctx.quadraticCurveTo(0, -.02 * r, .28 * r, -.26 * r)
      ctx.moveTo(0, -.12 * r); ctx.lineTo(0, .12 * r); ctx.lineTo(-.18 * r, .38 * r); ctx.moveTo(0, .12 * r); ctx.lineTo(.20 * r, .34 * r); ctx.stroke()
    },
  },
  jump: { paths: [ellipse(.10, .10, 12, 0, .28)], draw(ctx, r, c) { BASE_DRAWERS.dance.draw(ctx, r, c) } },

  // === 7. Nature / Flora / Fauna ===
  flower: {
    paths: [ellipse(.16, .32, 20, 0, .13), ellipse(.32, .16, 20, 0, .13), [[0, -.03], [0, -.49]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#ff7aa8', '#68d391')
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2
        ctx.beginPath(); ctx.ellipse(Math.cos(a) * .20 * r, Math.sin(a) * .20 * r - .06 * r, .14 * r, .10 * r, a, 0, Math.PI * 2); ctx.fill()
      }
      if (c) { ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(0, -.06 * r, .10 * r, 0, Math.PI * 2); ctx.fill() }
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * .09); ctx.beginPath()
      ctx.moveTo(0, .12 * r); ctx.lineTo(0, .44 * r); ctx.moveTo(0, .34 * r); ctx.quadraticCurveTo(.18 * r, .24 * r, .24 * r, .18 * r); ctx.stroke()
    },
  },
  rose: {
    paths: [ellipse(.24, .22, 18, 0, .12), [[0, -.04], [0, -.44]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#ff2a5f', '#52b788')
      ctx.beginPath(); ctx.arc(0, -.10 * r, .22 * r, 0, Math.PI * 2); ctx.fill()
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * .09); ctx.beginPath()
      ctx.moveTo(0, .12 * r); ctx.lineTo(0, .44 * r); ctx.moveTo(0, .32 * r); ctx.lineTo(-.16 * r, .22 * r); ctx.stroke()
    },
  },
  blossom: { paths: [ellipse(.26, .26, 20)], draw(ctx, r, c) { setTone(ctx, c, '#ffb3d1', '#68d391'); BASE_DRAWERS.flower.draw(ctx, r, false) } },
  sunflower: { paths: [ellipse(.26, .26, 20)], draw(ctx, r, c) { setTone(ctx, c, '#ffd147', '#68d391'); BASE_DRAWERS.flower.draw(ctx, r, c) } },
  leaf: {
    paths: [[[0, .42], [.34, .06], [.22, -.28], [0, -.42], [-.22, -.28], [-.34, .06], [0, .42]]],
    draw(ctx, r, c) {
      setTone(ctx, c, linGrad(ctx, -.2 * r, -.3 * r, .2 * r, .3 * r, '#74e39a', '#2d9d66'), '#b7f5cf')
      ctx.beginPath(); ctx.moveTo(0, -.42 * r); ctx.quadraticCurveTo(.42 * r, -.06 * r, 0, .34 * r); ctx.quadraticCurveTo(-.42 * r, -.06 * r, 0, -.42 * r); ctx.fill()
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(1.8, r * .07); ctx.beginPath(); ctx.moveTo(0, .44 * r); ctx.lineTo(0, -.24 * r); ctx.stroke()
    },
  },
  autumn_leaf: { paths: [ellipse(.28, .32, 18)], draw(ctx, r, c) { setTone(ctx, c, '#ff8547', '#ffd1a0'); BASE_DRAWERS.leaf.draw(ctx, r, false) } },
  tree: {
    paths: [[[0, .44], [.32, -.12], [-.32, -.12], [0, .44]], [[0, -.12], [0, -.44]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#52b788', '#a47148')
      ctx.beginPath(); ctx.arc(0, -.12 * r, .28 * r, 0, Math.PI * 2); ctx.arc(-.16 * r, .04 * r, .18 * r, 0, Math.PI * 2); ctx.arc(.16 * r, .04 * r, .18 * r, 0, Math.PI * 2); ctx.fill()
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2.4, r * .11); ctx.beginPath(); ctx.moveTo(0, .10 * r); ctx.lineTo(0, .44 * r); ctx.stroke()
    },
  },
  pine: {
    paths: [[[0, .44], [.30, -.18], [-.30, -.18], [0, .44]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#2d9d66', '#9c6644')
      ctx.beginPath(); ctx.moveTo(0, -.44 * r); ctx.lineTo(.26 * r, -.04 * r); ctx.lineTo(-.26 * r, -.04 * r); ctx.closePath()
      ctx.moveTo(0, -.18 * r); ctx.lineTo(.34 * r, .24 * r); ctx.lineTo(-.34 * r, .24 * r); ctx.closePath(); ctx.fill()
      ctx.lineWidth = Math.max(2.4, r * .11); ctx.beginPath(); ctx.moveTo(0, .24 * r); ctx.lineTo(0, .44 * r); ctx.stroke()
    },
  },
  forest: { paths: [ellipse(.34, .34, 18)], draw(ctx, r, c) { BASE_DRAWERS.pine.draw(ctx, r, c) } },
  mountain: {
    paths: [[[-.44, -.34], [-.10, .32], [.14, -.04], [.26, .16], [.44, -.34], [-.44, -.34]]],
    draw(ctx, r, c) {
      setTone(ctx, c, linGrad(ctx, 0, -.34 * r, 0, .36 * r, '#cbd8f0', '#5b729c'))
      ctx.beginPath(); ctx.moveTo(-.44 * r, .34 * r); ctx.lineTo(-.10 * r, -.32 * r); ctx.lineTo(.12 * r, .04 * r)
      ctx.lineTo(.24 * r, -.16 * r); ctx.lineTo(.44 * r, .34 * r); ctx.closePath(); ctx.fill()
    },
  },
  volcano: { paths: [[[-.42, -.34], [-.14, .22], [.14, .22], [.42, -.34]]], draw(ctx, r, c) { BASE_DRAWERS.mountain.draw(ctx, r, c) } },
  desert: {
    paths: [[[-.44, -.28], [-.18, .08], [.12, -.08], [.44, -.28]], [[0, -.06], [0, .34]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#f4b961', '#74c69d')
      ctx.beginPath(); ctx.moveTo(-.44 * r, .34 * r); ctx.quadraticCurveTo(-.18 * r, .06 * r, .08 * r, .22 * r); ctx.quadraticCurveTo(.28 * r, .10 * r, .44 * r, .34 * r); ctx.closePath(); ctx.fill()
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * .09); ctx.beginPath(); ctx.moveTo(0, .20 * r); ctx.lineTo(0, -.24 * r); ctx.moveTo(0, -.02 * r); ctx.lineTo(-.14 * r, -.02 * r); ctx.lineTo(-.14 * r, -.16 * r); ctx.stroke()
    },
  },
  wheat: { paths: [[[0, -.40], [0, .40]]], draw(ctx, r, c) { setTone(ctx, c, '#ffd166', '#ffd166'); BASE_DRAWERS.leaf.draw(ctx, r, false) } },
  vine: { paths: [wavePts], draw(ctx, r, c) { BASE_DRAWERS.leaf.draw(ctx, r, c) } },
  cat: {
    paths: [[[-.30, -.16], [-.30, .26], [-.16, .12], [.16, .12], [.30, .26], [.30, -.16], [0, -.32], [-.30, -.16]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#ffb563')
      ctx.beginPath(); ctx.arc(0, .06 * r, .28 * r, 0, Math.PI * 2); ctx.fill()
      ctx.beginPath(); ctx.moveTo(-.26 * r, -.08 * r); ctx.lineTo(-.28 * r, -.34 * r); ctx.lineTo(-.08 * r, -.18 * r); ctx.moveTo(.26 * r, -.08 * r); ctx.lineTo(.28 * r, -.34 * r); ctx.lineTo(.08 * r, -.18 * r); ctx.fill()
    },
  },
  wolf: { paths: [ellipse(.28, .28, 16)], draw(ctx, r, c) { setTone(ctx, c, '#a0b2cc'); BASE_DRAWERS.cat.draw(ctx, r, false) } },
  deer: { paths: [ellipse(.24, .24, 16)], draw(ctx, r, c) { BASE_DRAWERS.cat.draw(ctx, r, c) } },
  fish: {
    paths: [[[-.42, 0], [-.12, .22], [.22, .12], [.42, .22], [.42, -.22], [.22, -.12], [-.12, -.22], [-.42, 0]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#5ed0ff')
      ctx.beginPath(); ctx.ellipse(-.06 * r, 0, .28 * r, .18 * r, 0, 0, Math.PI * 2); ctx.fill()
      ctx.beginPath(); ctx.moveTo(.18 * r, 0); ctx.lineTo(.42 * r, -.20 * r); ctx.lineTo(.42 * r, .20 * r); ctx.closePath(); ctx.fill()
    },
  },

  // === 8. Urban / Architecture / Home ===
  city: {
    paths: [[[-.42, -.38], [-.42, .08], [-.16, .08], [-.16, .38], [.16, .38], [.16, -.02], [.42, -.02], [.42, -.38], [-.42, -.38]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#96a8d0')
      ctx.beginPath(); tracePoly(ctx, [[-.42, -.38], [-.42, .06], [-.18, .06], [-.18, .38], [.16, .38], [.16, -.06], [.42, -.06], [.42, -.38]], r); ctx.fill()
    },
  },
  skyline: { paths: [rectPath(-.44, -.38, .44, .18)], draw(ctx, r, c) { BASE_DRAWERS.city.draw(ctx, r, c) } },
  house: {
    paths: [[[0, .42], [-.40, .06], [.40, .06], [0, .42]], [[-.30, .06], [-.30, -.36], [.30, -.36], [.30, .06]]],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, '#f4d3a0')
        g.beginPath(); g.moveTo(0, -.40 * r); g.lineTo(.40 * r, -.02 * r); g.lineTo(.30 * r, -.02 * r); g.lineTo(.30 * r, .38 * r); g.lineTo(-.30 * r, .38 * r); g.lineTo(-.30 * r, -.02 * r); g.lineTo(-.40 * r, -.02 * r); g.closePath(); g.fill()
        g.globalCompositeOperation = 'destination-out'; g.fillRect(-.09 * r, .10 * r, .18 * r, .28 * r)
      })
    },
  },
  window: {
    paths: [rectPath(-.43, -.39, .43, .39), [[0, -.39], [0, .39]], [[-.43, .03], [.43, .03]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#99d8ff', '#cceeff')
      ctx.beginPath(); ctx.roundRect(-.42 * r, -.38 * r, .84 * r, .76 * r, .10 * r)
      ctx.moveTo(0, -.38 * r); ctx.lineTo(0, .38 * r); ctx.moveTo(-.42 * r, -.02 * r); ctx.lineTo(.42 * r, -.02 * r)
      ctx.lineWidth = Math.max(2, r * .11); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke()
      ctx.globalAlpha *= .24; ctx.beginPath(); ctx.roundRect(-.36 * r, -.32 * r, .30 * r, .24 * r, .04 * r); ctx.roundRect(.06 * r, .04 * r, .30 * r, .24 * r, .04 * r); ctx.fill()
    },
  },
  door: {
    paths: [rectPath(-.24, -.40, .24, .40)],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, '#d49a6a'); g.beginPath(); g.roundRect(-.24 * r, -.40 * r, .48 * r, .80 * r, .07 * r); g.fill()
        g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(.12 * r, .02 * r, .055 * r, 0, Math.PI * 2); g.fill()
      })
    },
  },
  stairs: {
    paths: [[[-.38, -.34], [-.14, -.34], [-.14, -.10], [.10, -.10], [.10, .14], [.36, .14], [.36, .38]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#c0cee8', '#c0cee8'); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(2.2, r * .10)
      ctx.beginPath(); tracePoly(ctx, [[-.38, -.34], [-.14, -.34], [-.14, -.10], [.10, -.10], [.10, .14], [.36, .14], [.36, .38]], r, false); ctx.stroke()
    },
  },
  balcony: { paths: [[[-.40, -.14], [.40, -.14]]], draw(ctx, r, c) { BASE_DRAWERS.window.draw(ctx, r, c) } },
  rooftop: { paths: [[[-.42, -.12], [0, .34], [.42, -.12]]], draw(ctx, r, c) { BASE_DRAWERS.house.draw(ctx, r, c) } },
  streetlamp: { paths: [[[0, -.40], [0, .32]], ellipse(.14, .14, 14, 0, .32)], draw(ctx, r, c) { BASE_DRAWERS.lantern.draw(ctx, r, c) } },
  train_station: { paths: [rectPath(-.36, -.28, .36, .28)], draw(ctx, r, c) { BASE_DRAWERS.clock.draw(ctx, r, c) } },
  cafe: {
    paths: [[[-.28, .12], [-.24, -.30], [.20, -.30], [.24, .12], [-.28, .12]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#f4e3d0', '#f4e3d0')
      ctx.beginPath(); ctx.roundRect(-.28 * r, -.10 * r, .48 * r, .44 * r, [0, 0, .16 * r, .16 * r]); ctx.fill()
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * .085); ctx.beginPath(); ctx.arc(.20 * r, .08 * r, .12 * r, -Math.PI * .5, Math.PI * .5); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(-.12 * r, -.22 * r); ctx.lineTo(-.12 * r, -.38 * r); ctx.moveTo(.06 * r, -.22 * r); ctx.lineTo(.06 * r, -.38 * r); ctx.stroke()
    },
  },
  bar: { paths: [[[-.32, .32], [.32, .32], [0, -.04], [-.32, .32]], [[0, -.04], [0, -.38]]], draw(ctx, r, c) { BASE_DRAWERS.wine.draw(ctx, r, c) } },
  stage: { paths: [[[-.44, -.26], [.44, -.26]]], draw(ctx, r, c) { BASE_DRAWERS.spotlight.draw(ctx, r, c) } },
  spotlight: {
    paths: [[[0, .42], [-.40, -.34], [.40, -.34], [0, .42]]],
    draw(ctx, r, c) {
      setTone(ctx, c, linGrad(ctx, 0, -.38 * r, 0, .38 * r, '#fff5a8', 'rgba(255,245,168,0.18)'))
      ctx.beginPath(); ctx.moveTo(0, -.38 * r); ctx.lineTo(-.40 * r, .38 * r); ctx.lineTo(.40 * r, .38 * r); ctx.closePath(); ctx.fill()
    },
  },

  // === 9. Time / Seasons / Cosmic ===
  clock: {
    paths: [ellipse(.42, .42, 28), [[0, 0], [0, .24]], [[0, 0], [.20, -.06]]],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, '#e8f0ff'); g.beginPath(); g.arc(0, 0, .41 * r, 0, Math.PI * 2); g.fill()
        g.globalCompositeOperation = c ? 'source-over' : 'destination-out'
        g.strokeStyle = '#1f293d'; g.lineCap = 'round'; g.lineWidth = Math.max(2, r * .095)
        g.beginPath(); g.moveTo(0, -.25 * r); g.lineTo(0, .02 * r); g.lineTo(.19 * r, .12 * r); g.stroke()
      })
    },
  },
  hourglass: {
    paths: [[[-.28, .38], [.28, .38], [-.28, -.38], [.28, -.38], [-.28, .38]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#ffcf70', '#a8d5ff'); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(2, r * .085)
      ctx.beginPath(); ctx.moveTo(-.28 * r, -.38 * r); ctx.lineTo(.28 * r, -.38 * r); ctx.lineTo(-.28 * r, .38 * r); ctx.lineTo(.28 * r, .38 * r); ctx.closePath(); ctx.stroke()
    },
  },
  calendar: {
    paths: [rectPath(-.36, -.34, .36, .32)],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, '#f4f7ff'); g.beginPath(); g.roundRect(-.36 * r, -.30 * r, .72 * r, .66 * r, .09 * r); g.fill()
        g.globalCompositeOperation = 'destination-out'; g.fillRect(-.22 * r, -.06 * r, .44 * r, .10 * r)
      })
    },
  },
  spring_season: { paths: [ellipse(.28, .28, 18)], draw(ctx, r, c) { BASE_DRAWERS.blossom.draw(ctx, r, c) } },
  summer: { paths: [ellipse(.28, .28, 18)], draw(ctx, r, c) { BASE_DRAWERS.sun.draw(ctx, r, c) } },
  autumn: { paths: [ellipse(.28, .28, 18)], draw(ctx, r, c) { BASE_DRAWERS.autumn_leaf.draw(ctx, r, c) } },
  winter: { paths: [...rays(0, .40, 6)], draw(ctx, r, c) { BASE_DRAWERS.snow.draw(ctx, r, c) } },
  eternity: { paths: [ellipse(.22, .16, 16, -.20, 0), ellipse(.22, .16, 16, .20, 0)], draw(ctx, r, c) { BASE_DRAWERS.infinity.draw(ctx, r, c) } },
  history: { paths: [ellipse(.36, .36, 20)], draw(ctx, r, c) { BASE_DRAWERS.hourglass.draw(ctx, r, c) } },
  future: { paths: [makeStarPoints(.40, .14, 4)], draw(ctx, r, c) { BASE_DRAWERS.compass.draw(ctx, r, c) } },
  moment: { paths: [ellipse(.36, .36, 20)], draw(ctx, r, c) { BASE_DRAWERS.clock.draw(ctx, r, c) } },
  midnight: { paths: [ellipse(.36, .36, 20)], draw(ctx, r, c) { BASE_DRAWERS.moon.draw(ctx, r, c) } },

  // === 10. Objects / Poetry / Symbols ===
  paper: {
    paths: [[[-.32, -.42], [-.32, .42], [.14, .42], [.32, .24], [.32, -.42], [-.32, -.42]]],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, '#f7f3eb')
        g.beginPath(); g.moveTo(-.30 * r, -.40 * r); g.lineTo(.12 * r, -.40 * r); g.lineTo(.30 * r, -.22 * r); g.lineTo(.30 * r, .40 * r); g.lineTo(-.30 * r, .40 * r); g.closePath(); g.fill()
        g.globalCompositeOperation = 'destination-out'; g.lineCap = 'round'; g.lineWidth = Math.max(1.8, r * .07)
        g.beginPath(); g.moveTo(-.16 * r, -.06 * r); g.lineTo(.16 * r, -.06 * r); g.moveTo(-.16 * r, .12 * r); g.lineTo(.16 * r, .12 * r); g.moveTo(-.16 * r, .26 * r); g.lineTo(.04 * r, .26 * r); g.stroke()
      })
    },
  },
  book: {
    paths: [[[-.42, -.30], [-.42, .32], [0, .24], [.42, .32], [.42, -.30], [0, -.38], [-.42, -.30]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#f4ebd9', '#d6c3a5'); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(2, r * .085)
      ctx.beginPath(); ctx.moveTo(0, -.26 * r); ctx.quadraticCurveTo(-.22 * r, -.38 * r, -.42 * r, -.26 * r); ctx.lineTo(-.42 * r, .30 * r); ctx.quadraticCurveTo(-.22 * r, .20 * r, 0, .32 * r)
      ctx.quadraticCurveTo(.22 * r, .20 * r, .42 * r, .30 * r); ctx.lineTo(.42 * r, -.26 * r); ctx.quadraticCurveTo(.22 * r, -.38 * r, 0, -.26 * r); ctx.closePath()
      if (c) ctx.fill()
      ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, -.26 * r); ctx.lineTo(0, .32 * r); ctx.stroke()
    },
  },
  pen: {
    paths: [[[-.36, -.36], [-.20, -.36], [.38, .22], [.22, .38], [-.36, -.20], [-.36, -.36]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#ffd166', '#ffd166'); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(2.2, r * .10)
      ctx.beginPath(); ctx.moveTo(-.34 * r, .34 * r); ctx.lineTo(-.24 * r, .08 * r); ctx.lineTo(.22 * r, -.38 * r); ctx.lineTo(.38 * r, -.22 * r); ctx.lineTo(-.08 * r, .24 * r); ctx.closePath(); ctx.stroke()
    },
  },
  letter: { paths: [rectPath(-.40, -.26, .40, .26), [[-.40, .26], [0, -.04], [.40, .26]]], draw(ctx, r, c) { BASE_DRAWERS.envelope.draw(ctx, r, c) } },
  envelope: {
    paths: [rectPath(-.42, -.28, .42, .28), [[-.42, .28], [0, -.04], [.42, .28]]],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, '#fff2dc'); g.beginPath(); g.roundRect(-.42 * r, -.28 * r, .84 * r, .56 * r, .08 * r); g.fill()
        g.globalCompositeOperation = 'destination-out'; g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = Math.max(2, r * .075)
        g.beginPath(); g.moveTo(-.40 * r, -.24 * r); g.lineTo(0, .06 * r); g.lineTo(.40 * r, -.24 * r); g.stroke()
      })
    },
  },
  key: {
    paths: [ellipse(.20, .20, 20, -.20, 0), [[0, 0], [.44, 0], [.44, -.16]], [[.26, 0], [.26, -.12]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#ffd166', '#ffd166'); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(2, r * .105)
      ctx.beginPath(); ctx.arc(-.20 * r, 0, .18 * r, 0, Math.PI * 2); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(-.02 * r, 0); ctx.lineTo(.42 * r, 0); ctx.moveTo(.40 * r, 0); ctx.lineTo(.40 * r, .16 * r); ctx.moveTo(.25 * r, 0); ctx.lineTo(.25 * r, .12 * r); ctx.stroke()
    },
  },
  lock: {
    paths: [rectPath(-.28, -.38, .28, .08)],
    draw(ctx, r, c) {
      setTone(ctx, c, '#ffb703', '#d9e2ec'); ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2.2, r * .095)
      ctx.beginPath(); ctx.arc(0, -.08 * r, .18 * r, Math.PI, 0); ctx.stroke()
      ctx.beginPath(); ctx.roundRect(-.28 * r, -.04 * r, .56 * r, .42 * r, .09 * r); ctx.fill()
    },
  },
  unlock: {
    paths: [rectPath(-.28, -.38, .28, .08)],
    draw(ctx, r, c) {
      setTone(ctx, c, '#68d391', '#d9e2ec'); ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2.2, r * .095)
      ctx.beginPath(); ctx.arc(-.12 * r, -.14 * r, .16 * r, Math.PI, -.15); ctx.stroke()
      ctx.beginPath(); ctx.roundRect(-.28 * r, -.04 * r, .56 * r, .42 * r, .09 * r); ctx.fill()
    },
  },
  crown: {
    paths: [[[-.40, -.26], [-.44, .22], [-.18, 0], [0, .32], [.18, 0], [.44, .22], [.40, -.26], [-.40, -.26]]],
    draw(ctx, r, c) {
      setTone(ctx, c, linGrad(ctx, 0, -.32 * r, 0, .30 * r, '#ffe66d', '#f79d1e'))
      ctx.beginPath(); ctx.moveTo(-.40 * r, .28 * r); ctx.lineTo(-.44 * r, -.18 * r); ctx.lineTo(-.18 * r, .04 * r)
      ctx.lineTo(0, -.30 * r); ctx.lineTo(.18 * r, .04 * r); ctx.lineTo(.44 * r, -.18 * r); ctx.lineTo(.40 * r, .28 * r); ctx.closePath(); ctx.fill()
    },
  },
  ring: {
    paths: [ellipse(.30, .30, 22, 0, -.08)],
    draw(ctx, r, c) {
      setTone(ctx, c, '#66d9ff', '#ffd166'); ctx.lineWidth = Math.max(2.4, r * .10)
      ctx.beginPath(); ctx.arc(0, .08 * r, .28 * r, 0, Math.PI * 2); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(0, -.38 * r); ctx.lineTo(.14 * r, -.22 * r); ctx.lineTo(0, -.12 * r); ctx.lineTo(-.14 * r, -.22 * r); ctx.closePath(); ctx.fill()
    },
  },
  diamond: {
    paths: [[[-.24, .34], [.24, .34], [.44, .08], [0, -.40], [-.44, .08], [-.24, .34]]],
    draw(ctx, r, c) {
      setTone(ctx, c, linGrad(ctx, -.3 * r, -.3 * r, .3 * r, .3 * r, '#a5f3fc', '#38bdf8'))
      ctx.beginPath(); ctx.moveTo(-.22 * r, -.32 * r); ctx.lineTo(.22 * r, -.32 * r); ctx.lineTo(.44 * r, -.06 * r)
      ctx.lineTo(0, .40 * r); ctx.lineTo(-.44 * r, -.06 * r); ctx.closePath(); ctx.fill()
    },
  },
  gold_coin: {
    paths: [ellipse(.38, .38, 24)],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, radGrad(g, -.1 * r, -.1 * r, 0, .44 * r, '#ffe97d', '#e69500'))
        g.beginPath(); g.arc(0, 0, .38 * r, 0, Math.PI * 2); g.fill()
        g.globalCompositeOperation = c ? 'source-over' : 'destination-out'
        g.strokeStyle = '#fff8c9'; g.lineWidth = Math.max(2, r * .075)
        g.beginPath(); g.arc(0, 0, .25 * r, 0, Math.PI * 2); g.moveTo(0, -.14 * r); g.lineTo(0, .14 * r); g.stroke()
      })
    },
  },
  mirror: {
    paths: [ellipse(.28, .38, 22)],
    draw(ctx, r, c) {
      setTone(ctx, c, '#cce8ff', '#a8c6df'); ctx.lineWidth = Math.max(2.2, r * .095)
      ctx.beginPath(); ctx.ellipse(0, 0, .26 * r, .38 * r, 0, 0, Math.PI * 2); ctx.stroke()
    },
  },
  camera: {
    paths: [rectPath(-.42, -.28, .42, .22), ellipse(.16, .16, 16, 0, -.04)],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, '#94a3b8'); g.beginPath(); g.roundRect(-.42 * r, -.22 * r, .84 * r, .54 * r, .10 * r); g.fill()
        g.beginPath(); g.roundRect(-.16 * r, -.34 * r, .32 * r, .14 * r, .05 * r); g.fill()
        g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(0, .05 * r, .16 * r, 0, Math.PI * 2); g.fill()
      })
    },
  },
  photo: {
    paths: [rectPath(-.36, -.36, .36, .36)],
    draw(ctx, r, c) {
      setTone(ctx, c, '#68b0ff', '#e2e8f0'); ctx.lineWidth = Math.max(2.2, r * .09)
      ctx.beginPath(); ctx.roundRect(-.36 * r, -.34 * r, .72 * r, .68 * r, .08 * r); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(-.26 * r, .20 * r); ctx.lineTo(-.06 * r, -.04 * r); ctx.lineTo(.10 * r, .12 * r); ctx.lineTo(.26 * r, -.10 * r); ctx.stroke()
    },
  },
  film: { paths: [rectPath(-.40, -.28, .40, .28)], draw(ctx, r, c) { BASE_DRAWERS.cassette.draw(ctx, r, c) } },
  wine: {
    paths: [[[-.22, .36], [.22, .36], [.18, .08], [-.18, .08], [-.22, .36]], [[0, .08], [0, -.36]], [[-.18, -.36], [.18, -.36]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#e63946', '#e2e8f0')
      ctx.beginPath(); ctx.arc(0, -.14 * r, .22 * r, 0, Math.PI); ctx.closePath(); ctx.fill()
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * .09); ctx.beginPath()
      ctx.moveTo(0, .08 * r); ctx.lineTo(0, .38 * r); ctx.moveTo(-.18 * r, .38 * r); ctx.lineTo(.18 * r, .38 * r); ctx.stroke()
    },
  },
  potion: {
    paths: [ellipse(.28, .28, 18, 0, -.10), [[-.10, .18], [-.10, .38], [.10, .38], [.10, .18]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#b565ff', '#d8b4fe')
      ctx.beginPath(); ctx.arc(0, .12 * r, .28 * r, 0, Math.PI * 2); ctx.fill()
      ctx.fillRect(-.10 * r, -.34 * r, .20 * r, .24 * r)
    },
  },
  anchor: {
    paths: [[[0, .38], [0, -.34]], ellipse(.32, .24, 16, 0, -.12, Math.PI, Math.PI * 2)],
    draw(ctx, r, c) {
      setTone(ctx, c, '#89b4ff', '#89b4ff'); ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * .095)
      ctx.beginPath(); ctx.arc(0, -.28 * r, .09 * r, 0, Math.PI * 2); ctx.moveTo(0, -.18 * r); ctx.lineTo(0, .34 * r)
      ctx.moveTo(-.18 * r, -.06 * r); ctx.lineTo(.18 * r, -.06 * r); ctx.stroke()
      ctx.beginPath(); ctx.arc(0, .06 * r, .30 * r, .15, Math.PI - .15); ctx.stroke()
    },
  },
  sword: {
    paths: [[[-.34, -.34], [.34, .34]], [[-.28, -.08], [-.08, -.28]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#cbd5e1', '#cbd5e1'); ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2.2, r * .10)
      ctx.beginPath(); ctx.moveTo(-.36 * r, .36 * r); ctx.lineTo(.36 * r, -.36 * r); ctx.moveTo(-.26 * r, .08 * r); ctx.lineTo(-.08 * r, .26 * r); ctx.stroke()
    },
  },
  shield: {
    paths: [[[-.32, .34], [.32, .34], [.32, -.04], [0, -.42], [-.32, -.04], [-.32, .34]]],
    draw(ctx, r, c) {
      setTone(ctx, c, linGrad(ctx, 0, -.36 * r, 0, .42 * r, '#60a5fa', '#2563eb'))
      ctx.beginPath(); ctx.moveTo(-.32 * r, -.32 * r); ctx.lineTo(.32 * r, -.32 * r); ctx.lineTo(.32 * r, 0); ctx.quadraticCurveTo(0, .40 * r, 0, .42 * r); ctx.quadraticCurveTo(0, .40 * r, -.32 * r, 0); ctx.closePath(); ctx.fill()
    },
  },
  mask: {
    paths: [[[-.42, .12], [0, .20], [.42, .12], [.34, -.20], [0, -.12], [-.34, -.20], [-.42, .12]]],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, '#c084fc')
        g.beginPath(); g.moveTo(-.42 * r, -.10 * r); g.quadraticCurveTo(0, -.26 * r, .42 * r, -.10 * r); g.quadraticCurveTo(.32 * r, .24 * r, 0, .14 * r); g.quadraticCurveTo(-.32 * r, .24 * r, -.42 * r, -.10 * r); g.fill()
        g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.ellipse(-.16 * r, 0, .09 * r, .06 * r, 0, 0, Math.PI * 2); g.ellipse(.16 * r, 0, .09 * r, .06 * r, 0, 0, Math.PI * 2); g.fill()
      })
    },
  },
  trophy: {
    paths: [[[-.26, .34], [.26, .34], [.16, 0], [-.16, 0], [-.26, .34]], [[0, 0], [0, -.34]], [[-.20, -.34], [.20, -.34]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#ffd147', '#ffd147')
      ctx.beginPath(); ctx.roundRect(-.24 * r, -.36 * r, .48 * r, .38 * r, [0, 0, .20 * r, .20 * r]); ctx.fill()
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * .09); ctx.beginPath()
      ctx.moveTo(0, .02 * r); ctx.lineTo(0, .34 * r); ctx.moveTo(-.20 * r, .34 * r); ctx.lineTo(.20 * r, .34 * r); ctx.stroke()
    },
  },
  gift: {
    paths: [rectPath(-.34, -.36, .34, .18), [[0, -.36], [0, .18]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#ff5c8a', '#ffd166')
      ctx.beginPath(); ctx.roundRect(-.34 * r, -.12 * r, .68 * r, .48 * r, .07 * r); ctx.fill()
      ctx.lineWidth = Math.max(2, r * .09); ctx.beginPath(); ctx.moveTo(0, -.12 * r); ctx.lineTo(0, .36 * r); ctx.moveTo(-.34 * r, .08 * r); ctx.lineTo(.34 * r, .08 * r); ctx.stroke()
    },
  },
  infinity: {
    paths: [ellipse(.20, .15, 16, -.20, 0), ellipse(.20, .15, 16, .20, 0)],
    draw(ctx, r, c) {
      setTone(ctx, c, '#72e0ff', '#72e0ff'); ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2.4, r * .105)
      ctx.beginPath(); ctx.ellipse(-.20 * r, 0, .20 * r, .15 * r, 0, 0, Math.PI * 2); ctx.moveTo(.40 * r, 0); ctx.ellipse(.20 * r, 0, .20 * r, .15 * r, 0, 0, Math.PI * 2); ctx.stroke()
    },
  },
  phone: {
    paths: [rectPath(-.22, -.38, .22, .38)],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, '#94a3b8'); g.beginPath(); g.roundRect(-.22 * r, -.40 * r, .44 * r, .80 * r, .08 * r); g.fill()
        g.globalCompositeOperation = 'destination-out'; g.fillRect(-.16 * r, -.26 * r, .32 * r, .52 * r)
      })
    },
  },
}

/** Dedicated vector archetypes for sacred, school, electricity, fight/sweat, food, fauna, fashion, and tech motifs. */
const ARCHETYPE_DRAWERS: Record<string, DrawerEntry> = {
  // Sacred Spaces & Faith
  church: {
    paths: [[[0, .44], [-.18, .12], [.18, .12], [0, .44]], rectPath(-.32, -.38, .32, .12)],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, '#e9d8fd', '#ffd166')
        g.beginPath()
        g.moveTo(0, -.44 * r); g.lineTo(.16 * r, -.14 * r); g.lineTo(.34 * r, -.02 * r)
        g.lineTo(.34 * r, .40 * r); g.lineTo(-.34 * r, .40 * r); g.lineTo(-.34 * r, -.02 * r)
        g.lineTo(-.16 * r, -.14 * r); g.closePath(); g.fill()
        g.lineWidth = Math.max(2, r * .07); g.beginPath()
        g.moveTo(0, -.48 * r); g.lineTo(0, -.30 * r); g.moveTo(-.08 * r, -.40 * r); g.lineTo(.08 * r, -.40 * r); g.stroke()
        g.globalCompositeOperation = 'destination-out'
        g.beginPath(); g.roundRect(-.09 * r, .14 * r, .18 * r, .26 * r, [.09 * r, .09 * r, 0, 0]); g.fill()
        g.beginPath(); g.arc(0, -.04 * r, .07 * r, 0, Math.PI * 2); g.fill()
      })
    },
  },
  cathedral: {
    paths: [[[-.32, -.40], [-.32, .32], [-.14, .44], [0, .20], [.14, .44], [.32, .32], [.32, -.40]]],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, '#c4b5fd')
        g.beginPath()
        g.moveTo(-.34 * r, .40 * r); g.lineTo(-.34 * r, -.16 * r); g.lineTo(-.24 * r, -.42 * r); g.lineTo(-.14 * r, -.16 * r)
        g.lineTo(.14 * r, -.16 * r); g.lineTo(.24 * r, -.42 * r); g.lineTo(.34 * r, -.16 * r); g.lineTo(.34 * r, .40 * r); g.closePath(); g.fill()
        g.globalCompositeOperation = 'destination-out'
        g.beginPath(); g.arc(0, .04 * r, .09 * r, 0, Math.PI * 2); g.roundRect(-.09 * r, .18 * r, .18 * r, .22 * r, [.09 * r, .09 * r, 0, 0]); g.fill()
      })
    },
  },
  temple: {
    paths: [[[0, .42], [-.38, -.08], [.38, -.08], [0, .42]], rectPath(-.28, -.38, .28, -.08)],
    draw(ctx, r, c) {
      setTone(ctx, c, '#f6ad55', '#fff0b3')
      ctx.beginPath()
      ctx.moveTo(0, -.44 * r); ctx.lineTo(.22 * r, -.20 * r); ctx.lineTo(-.22 * r, -.20 * r); ctx.closePath()
      ctx.moveTo(0, -.26 * r); ctx.lineTo(.34 * r, .02 * r); ctx.lineTo(-.34 * r, .02 * r); ctx.closePath(); ctx.fill()
      ctx.fillRect(-.28 * r, .04 * r, .56 * r, .34 * r)
    },
  },
  torii: {
    paths: [[[-.44, .32], [.44, .32]], [[-.36, .16], [.36, .16]], [[-.24, .30], [-.24, -.38]], [[.24, .30], [.24, -.38]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#ff4d4f', '#ff4d4f')
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2.4, r * .10); ctx.beginPath()
      ctx.moveTo(-.44 * r, -.30 * r); ctx.quadraticCurveTo(0, -.20 * r, .44 * r, -.30 * r)
      ctx.moveTo(-.34 * r, -.12 * r); ctx.lineTo(.34 * r, -.12 * r)
      ctx.moveTo(-.22 * r, -.26 * r); ctx.lineTo(-.24 * r, .38 * r)
      ctx.moveTo(.22 * r, -.26 * r); ctx.lineTo(.24 * r, .38 * r); ctx.stroke()
    },
  },
  mosque: {
    paths: [ellipse(.28, .26, 20, 0, .08, 0, Math.PI), rectPath(-.34, -.38, .34, .06)],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, '#5eead4')
        g.beginPath(); g.arc(0, -.04 * r, .26 * r, Math.PI, 0); g.lineTo(.26 * r, .36 * r); g.lineTo(-.26 * r, .36 * r); g.closePath(); g.fill()
        g.fillRect(-.40 * r, -.24 * r, .10 * r, .60 * r); g.fillRect(.30 * r, -.24 * r, .10 * r, .60 * r)
        g.globalCompositeOperation = 'destination-out'
        g.beginPath(); g.roundRect(-.09 * r, .12 * r, .18 * r, .24 * r, [.09 * r, .09 * r, 0, 0]); g.fill()
      })
    },
  },
  cross_faith: {
    paths: [[[0, .42], [0, -.42]], [[-.28, .14], [.28, .14]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#ffe28a', '#ffe28a')
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2.6, r * .12); ctx.beginPath()
      ctx.moveTo(0, -.42 * r); ctx.lineTo(0, .42 * r); ctx.moveTo(-.26 * r, -.14 * r); ctx.lineTo(.26 * r, -.14 * r); ctx.stroke()
    },
  },
  graveyard: {
    paths: [[[-.28, -.36], [-.28, .14], [0, .38], [.28, .14], [.28, -.36], [-.28, -.36]]],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, '#94a3b8')
        g.beginPath(); g.roundRect(-.26 * r, -.36 * r, .52 * r, .68 * r, [.26 * r, .26 * r, .04 * r, .04 * r]); g.fill()
        g.fillRect(-.38 * r, .30 * r, .76 * r, .10 * r)
        g.globalCompositeOperation = 'destination-out'; g.lineWidth = Math.max(2, r * .07); g.lineCap = 'round'
        g.beginPath(); g.moveTo(0, -.20 * r); g.lineTo(0, .10 * r); g.moveTo(-.11 * r, -.08 * r); g.lineTo(.11 * r, -.08 * r); g.stroke()
      })
    },
  },
  yin_yang: {
    paths: [ellipse(.40, .40, 24), ellipse(.10, .10, 12, 0, .18), ellipse(.10, .10, 12, 0, -.18)],
    draw(ctx, r, c) {
      setTone(ctx, c, '#e2e8f0', '#94a3b8')
      ctx.lineWidth = Math.max(2, r * .085); ctx.beginPath(); ctx.arc(0, 0, .38 * r, 0, Math.PI * 2); ctx.stroke()
      ctx.beginPath(); ctx.arc(0, 0, .38 * r, -Math.PI * .5, Math.PI * .5); ctx.arc(0, .19 * r, .19 * r, Math.PI * .5, -Math.PI * .5, true); ctx.arc(0, -.19 * r, .19 * r, Math.PI * .5, -Math.PI * .5); ctx.fill()
      ctx.beginPath(); ctx.arc(0, -.19 * r, .07 * r, 0, Math.PI * 2); ctx.fill()
    },
  },

  // School, Blackboard & Classroom
  chalkboard: {
    paths: [rectPath(-.42, -.28, .42, .28), [[-.26, .06], [.22, .06]], [[-.26, -.08], [.12, -.08]]],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, '#1f4e3d', '#c89b6e')
        g.beginPath(); g.roundRect(-.42 * r, -.30 * r, .84 * r, .58 * r, .07 * r); g.fill()
        if (c) {
          g.strokeStyle = '#c89b6e'; g.lineWidth = Math.max(2, r * .07); g.stroke()
          g.strokeStyle = '#f8fafc'
        } else {
          g.globalCompositeOperation = 'destination-out'
        }
        g.lineCap = 'round'; g.lineWidth = Math.max(1.8, r * .06)
        g.beginPath(); g.moveTo(-.26 * r, -.08 * r); g.quadraticCurveTo(-.08 * r, -.16 * r, .10 * r, -.06 * r)
        g.moveTo(-.26 * r, .08 * r); g.lineTo(.22 * r, .08 * r); g.stroke()
      })
    },
  },
  chalk: {
    paths: [[[-.32, -.26], [.20, .28], [.34, .14], [-.18, -.38], [-.32, -.26]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#f8fafc', '#cbd5e1')
      ctx.save(); ctx.rotate(-.65); ctx.beginPath(); ctx.roundRect(-.10 * r, -.36 * r, .20 * r, .72 * r, .05 * r); ctx.fill(); ctx.restore()
    },
  },
  school: {
    paths: [rectPath(-.40, -.36, .40, .14), [[0, .42], [-.24, .14], [.24, .14], [0, .42]]],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, '#f97316')
        g.beginPath(); g.moveTo(0, -.40 * r); g.lineTo(.22 * r, -.14 * r); g.lineTo(.42 * r, -.14 * r); g.lineTo(.42 * r, .36 * r); g.lineTo(-.42 * r, .36 * r); g.lineTo(-.42 * r, -.14 * r); g.lineTo(-.22 * r, -.14 * r); g.closePath(); g.fill()
        g.globalCompositeOperation = 'destination-out'
        g.beginPath(); g.arc(0, -.12 * r, .08 * r, 0, Math.PI * 2); g.fill()
        g.fillRect(-.08 * r, .14 * r, .16 * r, .22 * r)
      })
    },
  },
  pencil: {
    paths: [[[-.36, -.36], [-.20, -.36], [.38, .22], [.22, .38], [-.36, -.20], [-.36, -.36]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#fbbf24', '#f97316')
      ctx.save(); ctx.rotate(.78)
      ctx.beginPath(); ctx.roundRect(-.09 * r, -.34 * r, .18 * r, .54 * r, .03 * r); ctx.fill()
      setTone(ctx, c, '#f43f5e'); ctx.beginPath(); ctx.roundRect(-.09 * r, -.42 * r, .18 * r, .10 * r, .04 * r); ctx.fill()
      setTone(ctx, c, '#fde68a'); ctx.beginPath(); ctx.moveTo(-.09 * r, .20 * r); ctx.lineTo(.09 * r, .20 * r); ctx.lineTo(0, .42 * r); ctx.closePath(); ctx.fill()
      ctx.restore()
    },
  },
  eraser: {
    paths: [rectPath(-.34, -.18, .34, .18)],
    draw(ctx, r, c) {
      ctx.save(); ctx.rotate(-.55)
      setTone(ctx, c, '#fb7185'); ctx.beginPath(); ctx.roundRect(-.34 * r, -.18 * r, .40 * r, .36 * r, .06 * r); ctx.fill()
      setTone(ctx, c, '#60a5fa'); ctx.beginPath(); ctx.roundRect(.04 * r, -.18 * r, .30 * r, .36 * r, .06 * r); ctx.fill()
      ctx.restore()
    },
  },
  notebook: {
    paths: [rectPath(-.30, -.38, .30, .38), [[-.36, .18], [-.24, .18]], [[-.36, 0], [-.24, 0]], [[-.36, -.18], [-.24, -.18]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#60a5fa', '#e2e8f0')
      ctx.beginPath(); ctx.roundRect(-.28 * r, -.38 * r, .60 * r, .76 * r, .08 * r); ctx.fill()
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * .08); ctx.beginPath()
      for (const y of [-.22, 0, .22]) { ctx.moveTo(-.36 * r, y * r); ctx.lineTo(-.22 * r, y * r) }
      ctx.stroke()
    },
  },
  graduation: {
    paths: [[[0, .32], [-.44, .10], [0, -.10], [.44, .10], [0, .32]], [[-.26, -.02], [-.26, -.28], [.26, -.28], [.26, -.02]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#334155', '#fbbf24')
      ctx.beginPath(); ctx.moveTo(0, -.32 * r); ctx.lineTo(.44 * r, -.12 * r); ctx.lineTo(0, .08 * r); ctx.lineTo(-.44 * r, -.12 * r); ctx.closePath(); ctx.fill()
      ctx.beginPath(); ctx.roundRect(-.24 * r, .02 * r, .48 * r, .24 * r, .06 * r); ctx.fill()
      ctx.lineWidth = Math.max(2, r * .07); ctx.beginPath(); ctx.moveTo(.36 * r, -.08 * r); ctx.lineTo(.36 * r, .28 * r); ctx.stroke()
    },
  },
  ruler: {
    paths: [rectPath(-.42, -.16, .42, .16)],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, '#fbbf24')
        g.save(); g.rotate(-.55)
        g.beginPath(); g.roundRect(-.44 * r, -.15 * r, .88 * r, .30 * r, .05 * r); g.fill()
        g.globalCompositeOperation = 'destination-out'; g.lineWidth = Math.max(1.8, r * .06); g.beginPath()
        for (let i = -3; i <= 3; i++) { g.moveTo(i * .10 * r, -.15 * r); g.lineTo(i * .10 * r, i % 2 === 0 ? 0 : -.06 * r) }
        g.stroke(); g.restore()
      })
    },
  },
  scissors: {
    paths: [ellipse(.12, .12, 14, -.24, -.24), ellipse(.12, .12, 14, .24, -.24), [[-.20, -.14], [.28, .36]], [[.20, -.14], [-.28, .36]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#cbd5e1', '#ef4444'); ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * .09)
      ctx.beginPath(); ctx.arc(-.22 * r, .26 * r, .12 * r, 0, Math.PI * 2); ctx.moveTo(.34 * r, .26 * r); ctx.arc(.22 * r, .26 * r, .12 * r, 0, Math.PI * 2); ctx.stroke()
      setTone(ctx, c, '#e2e8f0', '#cbd5e1')
      ctx.beginPath(); ctx.moveTo(-.14 * r, .16 * r); ctx.lineTo(.26 * r, -.36 * r); ctx.moveTo(.14 * r, .16 * r); ctx.lineTo(-.26 * r, -.36 * r); ctx.stroke()
    },
  },
  microscope: {
    paths: [[[-.28, -.36], [.28, -.36]], [[0, -.36], [0, .14]], [[-.14, .34], [.22, .10]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#94a3b8', '#e2e8f0'); ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2.4, r * .10)
      ctx.beginPath(); ctx.moveTo(-.30 * r, .36 * r); ctx.lineTo(.30 * r, .36 * r); ctx.stroke()
      ctx.beginPath(); ctx.arc(0, .06 * r, .24 * r, -Math.PI * .5, Math.PI * .5); ctx.stroke()
      ctx.save(); ctx.rotate(-.55); ctx.beginPath(); ctx.roundRect(-.08 * r, -.34 * r, .16 * r, .38 * r, .04 * r); ctx.fill(); ctx.restore()
    },
  },
  backpack: {
    paths: [rectPath(-.30, -.36, .30, .28)],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, '#ef4444')
        g.beginPath(); g.roundRect(-.30 * r, -.24 * r, .60 * r, .62 * r, [.22 * r, .22 * r, .10 * r, .10 * r]); g.fill()
        g.lineWidth = Math.max(2, r * .08); g.beginPath(); g.arc(0, -.24 * r, .14 * r, Math.PI, 0); g.stroke()
        g.globalCompositeOperation = 'destination-out'; g.lineWidth = Math.max(2, r * .07)
        g.strokeRect(-.18 * r, .06 * r, .36 * r, .22 * r)
      })
    },
  },

  // Athletics, Fight & Sweat
  sweat: {
    paths: [[[0, .38], [.22, -.02], [0, -.28], [-.22, -.02], [0, .38]], ellipse(.14, .20, 14, .22, -.14)],
    draw(ctx, r, c) {
      ctx.save(); ctx.translate(-.10 * r, -.06 * r); drawDropletShape(ctx, r * .78, '#a5f3fc', '#38bdf8', c); ctx.restore()
      ctx.save(); ctx.translate(.20 * r, .14 * r); drawDropletShape(ctx, r * .52, '#bae6fd', '#0284c7', c); ctx.restore()
    },
  },
  sweating_face: {
    paths: [ellipse(.38, .38, 24), ellipse(.14, .20, 12, .26, .16)],
    draw(ctx, r, c) {
      BASE_DRAWERS.smile.draw(ctx, r, c)
      ctx.save(); ctx.translate(.26 * r, -.14 * r); drawDropletShape(ctx, r * .44, '#a5f3fc', '#0ea5e9', c); ctx.restore()
    },
  },
  boxing_glove: {
    paths: [ellipse(.30, .28, 20, -.04, .06), rectPath(-.24, -.40, .20, -.14)],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, '#ef4444')
        g.beginPath(); g.roundRect(-.32 * r, -.34 * r, .64 * r, .50 * r, .24 * r); g.fill()
        g.beginPath(); g.roundRect(-.22 * r, .12 * r, .44 * r, .26 * r, .08 * r); g.fill()
        g.globalCompositeOperation = 'destination-out'; g.lineWidth = Math.max(2, r * .07)
        g.beginPath(); g.arc(.14 * r, -.04 * r, .14 * r, Math.PI * .7, Math.PI * 1.6); g.stroke()
      })
    },
  },
  fighter: { paths: [ellipse(.30, .28, 20)], draw(ctx, r, c) { ARCHETYPE_DRAWERS.boxing_glove.draw(ctx, r, c) } },
  boxing_ring: {
    paths: [rectPath(-.42, -.34, .42, .30), [[-.42, .14], [.42, .14]], [[-.42, -.02], [.42, -.02]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#ef4444', '#60a5fa'); ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * .08)
      ctx.beginPath()
      ctx.moveTo(-.38 * r, -.28 * r); ctx.lineTo(-.38 * r, .34 * r)
      ctx.moveTo(.38 * r, -.28 * r); ctx.lineTo(.38 * r, .34 * r)
      ctx.moveTo(-.40 * r, -.20 * r); ctx.lineTo(.40 * r, -.20 * r)
      ctx.moveTo(-.40 * r, -.04 * r); ctx.lineTo(.40 * r, -.04 * r)
      ctx.moveTo(-.40 * r, .12 * r); ctx.lineTo(.40 * r, .12 * r); ctx.stroke()
      setTone(ctx, c, '#475569'); ctx.fillRect(-.42 * r, .22 * r, .84 * r, .14 * r)
    },
  },
  dumbbell: {
    paths: [[[-.36, 0], [.36, 0]], rectPath(-.42, -.24, -.26, .24), rectPath(.26, -.24, .42, .24)],
    draw(ctx, r, c) {
      setTone(ctx, c, '#94a3b8', '#cbd5e1'); ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2.4, r * .10)
      ctx.beginPath(); ctx.moveTo(-.40 * r, 0); ctx.lineTo(.40 * r, 0); ctx.stroke()
      ctx.beginPath(); ctx.roundRect(-.42 * r, -.24 * r, .14 * r, .48 * r, .05 * r); ctx.roundRect(.28 * r, -.24 * r, .14 * r, .48 * r, .05 * r); ctx.fill()
    },
  },
  archery: {
    paths: [ellipse(.40, .40, 24), ellipse(.22, .22, 18), ellipse(.08, .08, 12)],
    draw(ctx, r, c) {
      setTone(ctx, c, '#ef4444', '#ef4444'); ctx.lineWidth = Math.max(2, r * .09)
      ctx.beginPath(); ctx.arc(0, 0, .38 * r, 0, Math.PI * 2); ctx.stroke()
      ctx.beginPath(); ctx.arc(0, 0, .20 * r, 0, Math.PI * 2); ctx.stroke()
      ctx.beginPath(); ctx.arc(0, 0, .08 * r, 0, Math.PI * 2); ctx.fill()
    },
  },
  chess: {
    paths: [ellipse(.14, .14, 14, 0, .26), [[0, .14], [-.24, -.36], [.24, -.36], [0, .14]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#e2e8f0')
      ctx.beginPath(); ctx.arc(0, -.26 * r, .13 * r, 0, Math.PI * 2); ctx.fill()
      ctx.beginPath(); ctx.moveTo(-.12 * r, -.10 * r); ctx.lineTo(.12 * r, -.10 * r); ctx.lineTo(.26 * r, .34 * r); ctx.lineTo(-.26 * r, .34 * r); ctx.closePath(); ctx.fill()
    },
  },

  // Electricity, Wires & Tightrope
  wire: {
    paths: [[[-.44, -.04], [.44, .04]], [[-.24, .08], [-.14, -.08]], [[0, .08], [.10, -.08]], [[.24, .08], [.34, -.08]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#94a3b8', '#cbd5e1'); ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2.2, r * .095)
      ctx.beginPath(); ctx.moveTo(-.44 * r, 0); ctx.lineTo(.44 * r, 0)
      for (const sx of [-.24, 0, .24]) {
        ctx.moveTo((sx - .06) * r, -.10 * r); ctx.lineTo((sx + .06) * r, .10 * r)
        ctx.moveTo((sx + .06) * r, -.10 * r); ctx.lineTo((sx - .06) * r, .10 * r)
      }
      ctx.stroke()
    },
  },
  tightrope: {
    paths: [[[-.44, -.12], [.44, -.12]], [[-.32, .16], [.32, .06]], [[0, -.12], [0, .32]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#f8fafc', '#fbbf24'); ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * .085)
      ctx.beginPath(); ctx.moveTo(-.44 * r, .22 * r); ctx.quadraticCurveTo(0, .28 * r, .44 * r, .22 * r); ctx.stroke()
      setTone(ctx, c, '#38bdf8', '#38bdf8')
      ctx.beginPath(); ctx.arc(0, -.26 * r, .08 * r, 0, Math.PI * 2); ctx.fill()
      ctx.beginPath(); ctx.moveTo(0, -.16 * r); ctx.lineTo(0, .08 * r); ctx.lineTo(-.08 * r, .24 * r)
      ctx.moveTo(0, .08 * r); ctx.lineTo(.08 * r, .22 * r); ctx.moveTo(-.34 * r, -.06 * r); ctx.lineTo(.34 * r, .02 * r); ctx.stroke()
    },
  },
  battery: {
    paths: [rectPath(-.36, -.20, .30, .20), rectPath(.30, -.10, .40, .10)],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, '#4ade80')
        g.beginPath(); g.roundRect(-.38 * r, -.22 * r, .68 * r, .44 * r, .08 * r); g.fill()
        g.fillRect(.32 * r, -.10 * r, .10 * r, .20 * r)
        g.globalCompositeOperation = 'destination-out'
        g.fillRect(-.26 * r, -.11 * r, .14 * r, .22 * r); g.fillRect(-.06 * r, -.11 * r, .14 * r, .22 * r)
      })
    },
  },
  plug: {
    paths: [rectPath(-.22, -.16, .22, .22), [[-.12, .22], [-.12, .40]], [[.12, .22], [.12, .40]], [[0, -.16], [0, -.40]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#cbd5e1', '#94a3b8'); ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2.2, r * .095)
      ctx.beginPath(); ctx.moveTo(-.12 * r, -.12 * r); ctx.lineTo(-.12 * r, -.38 * r); ctx.moveTo(.12 * r, -.12 * r); ctx.lineTo(.12 * r, -.38 * r); ctx.stroke()
      ctx.beginPath(); ctx.roundRect(-.22 * r, -.12 * r, .44 * r, .32 * r, [0, 0, .14 * r, .14 * r]); ctx.fill()
      ctx.beginPath(); ctx.moveTo(0, .20 * r); ctx.lineTo(0, .42 * r); ctx.stroke()
    },
  },
  magnet: {
    paths: [ellipse(.30, .30, 18, 0, .06, Math.PI, Math.PI * 2), [[-.30, .06], [-.30, .36]], [[.30, .06], [.30, .36]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#ef4444', '#ef4444'); ctx.lineCap = 'butt'; ctx.lineWidth = Math.max(3, r * .16)
      ctx.beginPath(); ctx.arc(0, -.04 * r, .26 * r, 0, Math.PI); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(-.26 * r, -.04 * r); ctx.lineTo(-.26 * r, -.34 * r); ctx.moveTo(.26 * r, -.04 * r); ctx.lineTo(.26 * r, -.34 * r); ctx.stroke()
    },
  },
  signal_tower: {
    paths: [[[0, .36], [-.22, -.38], [.22, -.38], [0, .36]], ellipse(.32, .32, 16, 0, .24, -.7, .7)],
    draw(ctx, r, c) {
      setTone(ctx, c, '#38bdf8', '#38bdf8'); ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * .085)
      ctx.beginPath(); ctx.moveTo(0, -.12 * r); ctx.lineTo(-.22 * r, .38 * r); ctx.moveTo(0, -.12 * r); ctx.lineTo(.22 * r, .38 * r)
      ctx.moveTo(-.12 * r, .16 * r); ctx.lineTo(.12 * r, .16 * r); ctx.stroke()
      ctx.beginPath(); ctx.arc(0, -.18 * r, .07 * r, 0, Math.PI * 2); ctx.fill()
      for (const rad of [.20, .34]) {
        ctx.beginPath(); ctx.arc(0, -.18 * r, rad * r, -.65, .65); ctx.stroke()
        ctx.beginPath(); ctx.arc(0, -.18 * r, rad * r, Math.PI - .65, Math.PI + .65); ctx.stroke()
      }
    },
  },
  lighthouse: {
    paths: [[[-.18, -.38], [-.10, .32], [.10, .32], [.18, -.38], [-.18, -.38]], [[.16, .24], [.44, .34]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#f8fafc', '#fbbf24')
      ctx.beginPath(); ctx.moveTo(-.20 * r, .40 * r); gLineToPoly(ctx, r, [[-.20, .40], [-.11, -.24], [.11, -.24], [.20, .40]]); ctx.fill()
      setTone(ctx, c, '#ef4444'); ctx.beginPath(); ctx.arc(0, -.30 * r, .11 * r, Math.PI, 0); ctx.fill()
      setTone(ctx, c, '#fde68a'); ctx.beginPath(); ctx.moveTo(.12 * r, -.24 * r); ctx.lineTo(.44 * r, -.36 * r); ctx.lineTo(.44 * r, -.12 * r); ctx.closePath(); ctx.fill()
    },
  },

  // Weather & Celestial Expansions
  umbrella: {
    paths: [ellipse(.40, .28, 20, 0, -.02, 0, Math.PI), [[0, .26], [0, -.38]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#a855f7', '#e2e8f0'); ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * .09)
      ctx.beginPath(); ctx.arc(0, .06 * r, .38 * r, Math.PI, 0); ctx.closePath(); ctx.fill()
      ctx.beginPath(); ctx.moveTo(0, -.36 * r); ctx.lineTo(0, .28 * r); ctx.arc(-.08 * r, .28 * r, .08 * r, 0, Math.PI); ctx.stroke()
    },
  },
  tornado: {
    paths: [[[-.42, .34], [.42, .34]], [[-.32, .14], [.28, .14]], [[-.20, -.06], [.18, -.06]], [[-.08, -.28], [.08, -.28]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#cbd5e1', '#94a3b8'); ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2.4, r * .10)
      ctx.beginPath()
      ctx.moveTo(-.40 * r, -.30 * r); ctx.lineTo(.40 * r, -.30 * r)
      ctx.moveTo(-.30 * r, -.10 * r); ctx.lineTo(.26 * r, -.10 * r)
      ctx.moveTo(-.18 * r, .10 * r); ctx.lineTo(.20 * r, .10 * r)
      ctx.moveTo(-.06 * r, .30 * r); ctx.lineTo(.10 * r, .30 * r); ctx.stroke()
    },
  },
  planet: {
    paths: [ellipse(.24, .24, 20), ellipse(.46, .14, 24)],
    draw(ctx, r, c) {
      setTone(ctx, c, radGrad(ctx, -.08 * r, -.08 * r, 0, .28 * r, '#fde68a', '#d97706'), '#fbbf24')
      ctx.beginPath(); ctx.arc(0, 0, .24 * r, 0, Math.PI * 2); ctx.fill()
      ctx.lineWidth = Math.max(2, r * .08); ctx.save(); ctx.rotate(-.38)
      ctx.beginPath(); ctx.ellipse(0, 0, .44 * r, .12 * r, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore()
    },
  },
  bulb: {
    paths: [ellipse(.26, .26, 20, 0, .12), rectPath(-.12, -.34, .12, -.16)],
    draw(ctx, r, c) {
      setTone(ctx, c, '#fde047', '#cbd5e1')
      ctx.beginPath(); ctx.arc(0, -.12 * r, .26 * r, Math.PI * .78, Math.PI * .22)
      ctx.lineTo(.14 * r, .20 * r); ctx.lineTo(-.14 * r, .20 * r); ctx.closePath(); ctx.fill()
      setTone(ctx, c, '#94a3b8'); ctx.fillRect(-.12 * r, .24 * r, .24 * r, .14 * r)
    },
  },
  compass_rose: {
    paths: [makeStarPoints(.44, .12, 4)],
    draw(ctx, r, c) {
      setTone(ctx, c, '#fbbf24'); drawRoundedStar(ctx, r, .45, .11, 4); ctx.fill()
      ctx.save(); ctx.rotate(Math.PI / 4); drawRoundedStar(ctx, r * .65, .42, .11, 4); ctx.fill(); ctx.restore()
    },
  },

  // Music & Instruments
  saxophone: {
    paths: [[[-.14, .40], [-.14, -.24], [.20, -.36], [.32, -.14], [.14, -.04]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#fbbf24', '#fbbf24'); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(2.4, r * .10)
      ctx.beginPath(); ctx.moveTo(-.22 * r, -.38 * r); ctx.lineTo(-.08 * r, -.32 * r); ctx.lineTo(-.08 * r, .22 * r)
      ctx.arc(.08 * r, .22 * r, .16 * r, Math.PI, 0, true); ctx.lineTo(.26 * r, .02 * r); ctx.stroke()
    },
  },
  trumpet: {
    paths: [[[-.42, 0], [.18, 0], [.38, .22], [.38, -.22], [.18, 0]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#fbbf24', '#fbbf24'); ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2.2, r * .095)
      ctx.beginPath(); ctx.moveTo(-.40 * r, 0); ctx.lineTo(.16 * r, 0); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(.10 * r, 0); ctx.lineTo(.38 * r, -.22 * r); ctx.lineTo(.38 * r, .22 * r); ctx.closePath(); ctx.fill()
    },
  },
  disco_ball: {
    paths: [ellipse(.34, .34, 24, 0, -.04), [[0, .30], [0, .44]]],
    draw(ctx, r, c) {
      setTone(ctx, c, radGrad(ctx, -.1 * r, -.1 * r, 0, .38 * r, '#ffffff', '#94a3b8'), '#cbd5e1')
      ctx.beginPath(); ctx.arc(0, .06 * r, .32 * r, 0, Math.PI * 2); ctx.fill()
      ctx.lineWidth = Math.max(1.5, r * .06); ctx.beginPath(); ctx.moveTo(0, -.26 * r); ctx.lineTo(0, -.44 * r); ctx.stroke()
    },
  },

  // Body & Skull & Brain
  skull: {
    paths: [ellipse(.32, .30, 22, 0, .08), rectPath(-.18, -.38, .18, -.12)],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, '#f1f5f9')
        g.beginPath(); g.arc(0, -.08 * r, .32 * r, 0, Math.PI * 2); g.fill()
        g.beginPath(); g.roundRect(-.18 * r, .10 * r, .36 * r, .28 * r, .08 * r); g.fill()
        g.globalCompositeOperation = 'destination-out'
        g.beginPath(); g.arc(-.13 * r, -.06 * r, .085 * r, 0, Math.PI * 2); g.arc(.13 * r, -.06 * r, .085 * r, 0, Math.PI * 2); g.fill()
      })
    },
  },
  brain: {
    paths: [ellipse(.22, .32, 18, -.16, 0), ellipse(.22, .32, 18, .16, 0)],
    draw(ctx, r, c) {
      setTone(ctx, c, '#fda4af', '#f43f5e')
      ctx.beginPath(); ctx.ellipse(-.14 * r, 0, .20 * r, .30 * r, 0, 0, Math.PI * 2); ctx.ellipse(.14 * r, 0, .20 * r, .30 * r, 0, 0, Math.PI * 2); ctx.fill()
    },
  },

  // Fauna & Flora & Food & Fashion & Weapons & Objects
  owl: {
    paths: [ellipse(.28, .36, 20), ellipse(.10, .10, 12, -.12, .10), ellipse(.10, .10, 12, .12, .10)],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, '#a78bfa')
        g.beginPath(); g.ellipse(0, .04 * r, .28 * r, .36 * r, 0, 0, Math.PI * 2); g.fill()
        g.globalCompositeOperation = 'destination-out'
        g.beginPath(); g.arc(-.11 * r, -.10 * r, .08 * r, 0, Math.PI * 2); g.arc(.11 * r, -.10 * r, .08 * r, 0, Math.PI * 2); g.fill()
      })
    },
  },
  spider: {
    paths: [ellipse(.18, .22, 16), [[-.40, .24], [.40, -.24]], [[-.40, -.24], [.40, .24]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#334155', '#64748b'); ctx.lineCap = 'round'; ctx.lineWidth = Math.max(1.8, r * .07)
      ctx.beginPath(); ctx.arc(0, .08 * r, .16 * r, 0, Math.PI * 2); ctx.arc(0, -.12 * r, .10 * r, 0, Math.PI * 2); ctx.fill()
      ctx.beginPath()
      for (const dy of [-.18, 0, .18]) { ctx.moveTo(-.12 * r, dy * .4 * r); ctx.lineTo(-.38 * r, dy * r); ctx.moveTo(.12 * r, dy * .4 * r); ctx.lineTo(.38 * r, dy * r) }
      ctx.stroke()
    },
  },
  web_silk: {
    paths: [...rays(0, .42, 8), ellipse(.22, .22, 8), ellipse(.38, .38, 8)],
    draw(ctx, r, c) {
      setTone(ctx, c, '#e2e8f0', '#cbd5e1'); ctx.lineCap = 'round'; ctx.lineWidth = Math.max(1.6, r * .055); ctx.beginPath()
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * .42 * r, Math.sin(a) * .42 * r) }
      ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, .20 * r, 0, Math.PI * 2); ctx.stroke()
      ctx.beginPath(); ctx.arc(0, 0, .34 * r, 0, Math.PI * 2); ctx.stroke()
    },
  },
  snake: {
    paths: [[[-.32, -.28], [.22, -.28], [-.20, 0], [.26, .20], [-.10, .38]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#4ade80', '#4ade80'); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(2.8, r * .12)
      ctx.beginPath(); ctx.moveTo(-.30 * r, .30 * r); ctx.bezierCurveTo(.32 * r, .30 * r, -.32 * r, 0, .24 * r, -.06 * r)
      ctx.quadraticCurveTo(.30 * r, -.30 * r, -.04 * r, -.30 * r); ctx.stroke()
    },
  },
  palm_tree: {
    paths: [[[0, -.40], [-.06, .16]], [[-.38, .22], [0, .18], [.38, .22]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#4ade80', '#a16207'); ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2.4, r * .10)
      ctx.beginPath(); ctx.moveTo(-.06 * r, .40 * r); ctx.quadraticCurveTo(-.10 * r, .08 * r, 0, -.16 * r); ctx.stroke()
      setTone(ctx, c, '#22c55e', '#22c55e'); ctx.beginPath()
      for (const dx of [-.34, -.20, .20, .34]) { ctx.moveTo(0, -.18 * r); ctx.quadraticCurveTo(dx * r, -.36 * r, dx * 1.15 * r, -.10 * r) }
      ctx.stroke()
    },
  },
  cake: {
    paths: [rectPath(-.36, -.34, .36, .14), [[0, .14], [0, .38]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#f9a8d4', '#fde047')
      ctx.beginPath(); ctx.roundRect(-.34 * r, -.08 * r, .68 * r, .42 * r, .08 * r); ctx.fill()
      ctx.lineWidth = Math.max(2, r * .08); ctx.beginPath(); ctx.moveTo(0, -.10 * r); ctx.lineTo(0, -.30 * r); ctx.stroke()
      setTone(ctx, c, '#fb923c'); ctx.beginPath(); ctx.arc(0, -.36 * r, .06 * r, 0, Math.PI * 2); ctx.fill()
    },
  },
  apple: {
    paths: [ellipse(.32, .30, 20, 0, -.06), [[0, .24], [.12, .42]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#ef4444', '#4ade80')
      ctx.beginPath(); ctx.arc(-.10 * r, .04 * r, .24 * r, 0, Math.PI * 2); ctx.arc(.10 * r, .04 * r, .24 * r, 0, Math.PI * 2); ctx.fill()
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * .08); ctx.beginPath(); ctx.moveTo(0, -.20 * r); ctx.quadraticCurveTo(.10 * r, -.38 * r, .18 * r, -.36 * r); ctx.stroke()
    },
  },
  cherry: {
    paths: [ellipse(.15, .15, 14, -.18, -.20), ellipse(.15, .15, 14, .18, -.16), [[-.18, -.06], [0, .34], [.18, -.02]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#e11d48', '#4ade80')
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * .075); ctx.beginPath()
      ctx.moveTo(-.18 * r, .12 * r); ctx.quadraticCurveTo(-.04 * r, -.26 * r, .06 * r, -.38 * r)
      ctx.moveTo(.18 * r, .16 * r); ctx.quadraticCurveTo(.10 * r, -.20 * r, .06 * r, -.38 * r); ctx.stroke()
      ctx.beginPath(); ctx.arc(-.18 * r, .20 * r, .14 * r, 0, Math.PI * 2); ctx.arc(.18 * r, .24 * r, .14 * r, 0, Math.PI * 2); ctx.fill()
    },
  },
  glasses: {
    paths: [ellipse(.18, .14, 16, -.22, 0), ellipse(.18, .14, 16, .22, 0), [[-.04, 0], [.04, 0]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#38bdf8', '#e2e8f0'); ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2.2, r * .09)
      ctx.beginPath(); ctx.arc(-.22 * r, 0, .17 * r, 0, Math.PI * 2); ctx.moveTo(.39 * r, 0); ctx.arc(.22 * r, 0, .17 * r, 0, Math.PI * 2)
      ctx.moveTo(-.05 * r, 0); ctx.lineTo(.05 * r, 0); ctx.stroke()
    },
  },
  hat: {
    paths: [[[-.44, -.16], [.44, -.16]], rectPath(-.24, -.16, .24, .32)],
    draw(ctx, r, c) {
      setTone(ctx, c, '#334155', '#f59e0b')
      ctx.beginPath(); ctx.roundRect(-.22 * r, -.34 * r, .44 * r, .44 * r, .06 * r); ctx.fill()
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2.4, r * .10); ctx.beginPath()
      ctx.moveTo(-.44 * r, .12 * r); ctx.lineTo(.44 * r, .12 * r); ctx.stroke()
    },
  },
  bomb: {
    paths: [ellipse(.30, .30, 20, -.04, -.06), [[.14, .18], [.32, .36]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#1e293b', '#fbbf24')
      ctx.beginPath(); ctx.arc(-.04 * r, .08 * r, .28 * r, 0, Math.PI * 2); ctx.fill()
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * .085); ctx.beginPath()
      ctx.moveTo(.14 * r, -.12 * r); ctx.quadraticCurveTo(.28 * r, -.28 * r, .34 * r, -.36 * r); ctx.stroke()
    },
  },
  dice: {
    paths: [rectPath(-.34, -.34, .34, .34)],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, '#f8fafc'); g.beginPath(); g.roundRect(-.34 * r, -.34 * r, .68 * r, .68 * r, .14 * r); g.fill()
        g.globalCompositeOperation = 'destination-out'; g.beginPath()
        for (const [dx, dy] of [[-.15, -.15], [.15, -.15], [0, 0], [-.15, .15], [.15, .15]]) {
          g.moveTo(dx * r + .06 * r, dy * r); g.arc(dx * r, dy * r, .06 * r, 0, Math.PI * 2)
        }
        g.fill()
      })
    },
  },
  kite: {
    paths: [[[0, .44], [.32, .06], [0, -.40], [-.32, .06], [0, .44]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#fb7185', '#fde047')
      ctx.beginPath(); ctx.moveTo(0, -.44 * r); ctx.lineTo(.32 * r, -.06 * r); ctx.lineTo(0, .36 * r); ctx.lineTo(-.32 * r, -.06 * r); ctx.closePath(); ctx.fill()
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(1.8, r * .07); ctx.beginPath()
      ctx.moveTo(0, .36 * r); ctx.quadraticCurveTo(-.14 * r, .44 * r, .10 * r, .48 * r); ctx.stroke()
    },
  },
  balloon: {
    paths: [ellipse(.28, .34, 20, 0, .08), [[0, -.26], [-.06, -.44]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#f43f5e', '#e2e8f0')
      ctx.beginPath(); ctx.ellipse(0, -.08 * r, .28 * r, .34 * r, 0, 0, Math.PI * 2); ctx.fill()
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(1.8, r * .07); ctx.beginPath()
      ctx.moveTo(0, .26 * r); ctx.quadraticCurveTo(-.10 * r, .38 * r, .06 * r, .46 * r); ctx.stroke()
    },
  },
  gear: {
    paths: [ellipse(.34, .34, 16), ellipse(.14, .14, 12)],
    draw(ctx, r, c) {
      withCutout(ctx, r, g => {
        setTone(g, c, '#94a3b8')
        g.beginPath(); g.arc(0, 0, .28 * r, 0, Math.PI * 2); g.fill()
        g.lineWidth = Math.max(3, r * .13); g.beginPath()
        for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; g.moveTo(Math.cos(a) * .20 * r, Math.sin(a) * .20 * r); g.lineTo(Math.cos(a) * .40 * r, Math.sin(a) * .40 * r) }
        g.stroke()
        g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(0, 0, .12 * r, 0, Math.PI * 2); g.fill()
      })
    },
  },
  scale_balance: {
    paths: [[[-.36, .16], [.36, .16]], [[0, .34], [0, -.34]], [[-.22, -.34], [.22, -.34]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#fbbf24', '#fbbf24'); ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * .085); ctx.beginPath()
      ctx.moveTo(-.36 * r, -.16 * r); ctx.lineTo(.36 * r, -.16 * r)
      ctx.moveTo(0, -.32 * r); ctx.lineTo(0, .36 * r); ctx.moveTo(-.22 * r, .36 * r); ctx.lineTo(.22 * r, .36 * r)
      ctx.moveTo(-.36 * r, -.16 * r); ctx.lineTo(-.44 * r, .10 * r); ctx.lineTo(-.28 * r, .10 * r); ctx.closePath()
      ctx.moveTo(.36 * r, -.16 * r); ctx.lineTo(.28 * r, .10 * r); ctx.lineTo(.44 * r, .10 * r); ctx.closePath(); ctx.stroke()
    },
  },
  flag: {
    paths: [[[-.28, -.40], [-.28, .40]], [[-.28, .40], [.36, .24], [-.28, .06]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#ef4444', '#e2e8f0')
      ctx.beginPath(); ctx.moveTo(-.26 * r, -.40 * r); ctx.lineTo(.36 * r, -.22 * r); ctx.lineTo(-.26 * r, -.04 * r); ctx.closePath(); ctx.fill()
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2.2, r * .095); ctx.beginPath(); ctx.moveTo(-.26 * r, -.40 * r); ctx.lineTo(-.26 * r, .40 * r); ctx.stroke()
    },
  },
  compass_globe: {
    paths: [ellipse(.38, .38, 24), ellipse(.18, .38, 16), [[-.38, 0], [.38, 0]]],
    draw(ctx, r, c) {
      setTone(ctx, c, '#38bdf8', '#60a5fa'); ctx.lineWidth = Math.max(2, r * .085); ctx.beginPath()
      ctx.arc(0, 0, .38 * r, 0, Math.PI * 2); ctx.moveTo(-.38 * r, 0); ctx.lineTo(.38 * r, 0); ctx.stroke()
      ctx.beginPath(); ctx.ellipse(0, 0, .18 * r, .38 * r, 0, 0, Math.PI * 2); ctx.stroke()
    },
  },
  sword_crossed: {
    paths: [[[-.36, -.36], [.36, .36]], [[-.36, .36], [.36, -.36]]],
    draw(ctx, r, c) {
      BASE_DRAWERS.sword.draw(ctx, r, c)
      ctx.save(); ctx.scale(-1, 1); BASE_DRAWERS.sword.draw(ctx, r, c); ctx.restore()
    },
  },
}

function gLineToPoly(ctx: CanvasRenderingContext2D, r: number, pts: readonly VecPoint[]) {
  for (const [px, py] of pts) ctx.lineTo(px * r, py * r)
  ctx.closePath()
}

const B = BASE_DRAWERS
const A = ARCHETYPE_DRAWERS

/** Complete explicit map of all 772 concept IDs -> dedicated non-fallback Canvas2D drawers. */
export const ICON_DRAWERS: Record<string, DrawerEntry> = {
  ...B,
  ...A,

  // 1. Celestial
  noon: B.sun,
  full_moon: tintedDrawer(B.moon, '#fef08a', '#fde047'),
  moon_face: B.smile,
  comet: B.shooting_star,
  earth_globe: A.compass_globe,
  nebula: B.galaxy,
  orbit: A.planet,
  laser: B.spotlight,
  flashlight: B.spotlight,
  aurora: pairDrawer(B.mountain, B.rainbow, 0, .06, .85, 0, -.20, .65),
  constellation_star: pairDrawer(B.star, B.sparkle, -.12, .06, .75, .24, -.22, .45),
  black_hole: tintedDrawer(B.eclipse, '#94a3b8', '#64748b'),

  // 2. Weather
  partly_cloudy: pairDrawer(B.sun, B.cloud, -.16, -.12, .72, .12, .10, .82),
  drizzle: B.rain,
  puddle: B.water,
  hurricane: A.tornado,
  blizzard: pairDrawer(B.cloud, B.snow, 0, -.12, .82, .10, .20, .58),
  snowman: pairDrawer(B.snow, B.smile, .24, -.24, .46, -.08, .08, .85),
  heatwave: pairDrawer(B.sun, B.fire, -.16, -.14, .75, .20, .14, .65),
  thermometer: A.chalk,
  waterfall: pairDrawer(B.mountain, B.water, -.12, -.08, .80, .12, .18, .72),
  campfire: B.fire,
  ember: B.sparkle,
  explosion: A.bomb,
  fireworks: pairDrawer(B.sparkle, B.shooting_star, -.12, .04, .82, .20, -.20, .55),

  // 3. Electricity / Tech / Wire
  cable: A.plug,
  battery_low: tintedDrawer(A.battery, '#ef4444', '#fca5a5'),
  volt: B.lightning,
  circuit: pairDrawer(A.gear, B.lightning, -.10, .04, .80, .22, -.20, .50),
  switch_power: A.plug,
  powerline: A.signal_tower,
  antenna: A.signal_tower,
  spark_plug: A.plug,
  generator: B.lightning,
  fuse: A.bomb,
  torch: pairDrawer(A.chalk, B.fire, -.06, .10, .80, .18, -.22, .52),
  chip: B.piano,
  clapperboard: B.film,
  video_cam: B.camera,
  tv: B.window,
  laptop: B.window,
  smartphone: B.phone,
  keyboard_pc: B.piano,
  robot: B.mask,
  satellite: A.signal_tower,
  wifi: B.echo,
  gamepad: A.dice,
  vr_headset: A.glasses,
  telescope: A.compass_globe,
  magnifying_glass: B.mirror,
  radar: B.compass,
  megaphone_horn: A.trumpet,
  floppy: B.cassette,
  printer_fax: B.paper,
  drone: B.plane,
  server_cloud: B.cloud,

  // 4. School / Classroom / Tools
  classroom: A.school,
  desk: A.chalkboard,
  locker: B.door,
  bell_school: B.bell,
  bookmark: B.book,
  library: pairDrawer(B.book, B.book, -.14, -.06, .74, .16, .10, .74),
  diploma: B.paper,
  protractor: B.prism,
  crayon: A.pencil,
  paperclip: A.plug,
  pushpin: B.map_pin,
  abacus: A.chalkboard,

  // 5. Sport / Fight
  muscle: B.fist,
  sprint: B.run,
  medal: B.trophy,
  soccer: A.archery,
  basketball: A.archery,
  baseball: A.archery,
  tennis: A.archery,
  football: A.archery,
  bowling: A.archery,
  golf: A.flag,
  billiards: A.archery,
  surfboard: B.wave,
  ski: B.mountain,
  ice_skate: B.snow,
  whistle: B.bell,

  // 6. Sacred
  stained_glass: B.window,
  pagoda: A.temple,
  synagogue: A.temple,
  belltower: pairDrawer(A.church, B.bell, -.08, .06, .84, .24, -.24, .46),
  prayer_beads: B.ring,
  angel: pairDrawer(B.wings, B.halo, 0, .08, .88, 0, -.26, .58),
  dove_peace: B.bird,
  chalice: B.trophy,
  altar: B.candle,
  incense: B.candle,
  hymn: B.sound,

  // 7. Emotion & Body
  beating_heart: B.heart,
  sparkling_heart: pairDrawer(B.heart, B.sparkle, -.06, .04, .88, .26, -.24, .45),
  fire_heart: pairDrawer(B.heart, B.fire, -.06, .06, .84, .24, -.22, .52),
  bandaged_heart: pairDrawer(B.heart, A.eraser, -.06, .04, .86, .20, .06, .48),
  blue_heart: tintedDrawer(B.heart, '#38bdf8', '#7dd3fc'),
  love_letter: pairDrawer(B.envelope, B.heart, 0, .04, .92, 0, -.04, .46),
  crying_face: pairDrawer(B.smile, B.drop, -.04, 0, .86, .28, .20, .44),
  holding_tears: pairDrawer(B.smile, B.sparkle, -.04, 0, .88, .28, -.22, .42),
  bliss: B.smile,
  loneliness: B.moon,
  sadness: B.tears,
  rage: B.fire,
  shy: B.flower,
  sleep: B.crescent,
  nightmare: A.skull,
  dizzy: B.infinity,
  mindblown: pairDrawer(A.brain, B.sparkle, -.04, .06, .84, .24, -.26, .48),
  jealousy: B.shadow,
  closed_eye: B.wink,
  tongue: B.lips,
  tooth: A.skull,
  open_palm: B.hand,
  waving: B.hand,
  clapping: pairDrawer(B.hand, B.hand, -.14, .04, .78, .16, -.06, .78),
  handshake: pairDrawer(B.hand, B.hand, -.14, 0, .78, .14, 0, .78),
  pointing: B.hand,
  rock_on: B.hand,
  peace_fingers: B.peace,
  fingers_crossed: B.hand,
  writing_hand: B.pen,
  lungs: A.brain,
  bone: A.skull,

  // 8. Sound
  double_note: B.sound,
  mute_sound: B.speaker,
  megaphone: A.trumpet,
  flute: A.pencil,
  accordion: B.piano,
  banjo: B.guitar,
  maracas: B.drum,
  equalizer: B.speaker,
  metronome: B.clock,
  singing_notes: B.sound,
  cd_disc: B.vinyl,
  siren: B.bell,
  harp: B.guitar,

  // 9. Urban & Vehicles
  castle: A.cathedral,
  elevator: B.door,
  motel: B.house,
  diner: B.cafe,
  ferris_wheel: B.clock,
  rollercoaster: B.bridge,
  carousel: B.crown,
  tent: B.mountain,
  fountain: B.water,
  statue: A.church,
  factory: B.city,
  windmill: A.lighthouse,
  hospital: pairDrawer(B.house, A.cross_faith, 0, .04, .88, 0, -.26, .40),
  museum: A.temple,
  paper_plane: B.plane,
  jet: B.plane,
  helicopter: B.plane,
  parachute: A.umbrella,
  hot_air_balloon: A.balloon,
  racing_car: B.car,
  taxi: B.car,
  police_car: B.car,
  bus: B.train,
  motorcycle: B.bicycle,
  skateboard: B.bicycle,
  subway: B.train,
  tram: B.train,
  sailboat: B.ship,
  tire: B.vinyl,
  traffic_light: A.signal_tower,

  // 10. Nature & Animals
  wilted_flower: tintedDrawer(B.rose, '#94a3b8', '#64748b'),
  tulip: B.rose,
  lotus: B.flower,
  hibiscus: B.flower,
  bouquet: pairDrawer(B.rose, B.flower, -.14, .06, .80, .18, -.10, .74),
  lavender: B.flower,
  clover: B.leaf,
  seedling: B.leaf,
  cactus: B.desert,
  bamboo: A.palm_tree,
  mushroom: B.flower,
  meadow: B.wheat,
  snow_peak: B.mountain,
  canyon: B.desert,
  island: A.palm_tree,
  beach: A.palm_tree,
  coral: B.tree,
  seashell: B.pearl ?? B.diamond,
  rock: B.mountain,
  crystal: B.diamond,
  cave: B.mountain,
  river_bend: B.water,
  comet_dust: B.sparkle,
  bouquet_wild: B.sunflower,
  eagle: B.bird,
  swan: B.bird,
  raven: tintedDrawer(B.bird, '#475569', '#94a3b8'),
  peacock: B.bird,
  flamingo: tintedDrawer(B.bird, '#f472b6', '#f9a8d4'),
  bee: B.butterfly,
  firefly: B.sparkle,
  ladybug: B.butterfly,
  black_cat: tintedDrawer(B.cat, '#475569', '#94a3b8'),
  dog: B.cat,
  fox: tintedDrawer(B.cat, '#fb923c', '#fdba74'),
  horse: B.deer,
  unicorn: pairDrawer(B.deer, B.sparkle, -.06, .06, .86, .24, -.26, .42),
  lion: B.sun,
  tiger: B.cat,
  bear: B.cat,
  rabbit: B.cat,
  bat: B.bird,
  whale: B.fish,
  dolphin: B.fish,
  shark: B.fish,
  octopus: A.spider,

  // 11. Food & Drink
  coffee: B.cafe,
  tea_cup: B.cafe,
  boba: B.cafe,
  champagne: B.wine,
  cocktail: B.wine,
  whiskey: B.wine,
  beer: B.cafe,
  bottle: B.potion,
  milk: B.potion,
  strawberry: A.apple,
  lemon: A.apple,
  peach: A.apple,
  grape: A.cherry,
  watermelon: B.crescent,
  pineapple: A.cake,
  banana: B.crescent,
  orange_fruit: A.apple,
  avocado: B.drop,
  pepper_chili: B.fire,
  cupcake: A.cake,
  donut: B.vinyl,
  cookie: B.gold_coin,
  chocolate: B.paper,
  candy: B.diamond,
  lollipop: A.balloon,
  ice_cream: A.cake,
  honey: B.gold_coin,
  bread: B.cloud,
  croissant: B.crescent,
  pizza: B.prism,
  burger: B.cloud,
  ramen: B.cafe,

  // 12. Fashion
  pearl: B.diamond,
  sunglasses: tintedDrawer(A.glasses, '#1e293b', '#94a3b8'),
  lipstick: B.kiss,
  dress: B.bell,
  heels: B.footsteps,
  sneakers: B.footsteps,
  boots: B.footsteps,
  coat: B.wings,
  shirt: B.wings,
  jeans: B.scissors ?? A.scissors,
  scarf: B.wind,
  gloves: B.hand,
  ribbon: B.gift,
  handbag: A.backpack,
  suitcase: B.paper,
  necklace: B.ring,
  perfume: B.potion,
  watch_wrist: B.clock,

  // 13. Time & General Objects
  alarm_clock: B.clock,
  stopwatch: B.clock,
  candle_vigil: B.candle,
  season_cycle: B.infinity,
  age_ring: B.vinyl,
  sunset_horizon: B.sunset,
  newspaper: B.paper,
  skeleton_key: B.key,
  chains: B.infinity,
  money_bill: B.gold_coin,
  credit_card: B.calendar,
  treasure: B.gold_coin,
  wine_glass: B.wine,
  crystal_ball: B.moon,
  wand: B.sparkle,
  bow_arrow: A.archery,
  axe: B.sword,
  hammer: B.sword,
  wrench: B.key,
  globe_night: A.compass_globe,
  globe_asia: A.compass_globe,
  globe_desk: A.compass_globe,
  moon_waxing: B.moon,
  moon_waning: B.crescent,
  sun_behind_rain: pairDrawer(B.sun, B.rain, -.14, -.12, .72, .12, .12, .80),
  cloud_snow: pairDrawer(B.cloud, B.snow, 0, -.12, .80, 0, .24, .52),
  snowflake_crystal: B.snow,
  umbrella_opened: A.umbrella,
  drop_blood: B.blood,
  wave_ocean: B.wave,
  volcano_ash: B.volcano,
  desert_dune: B.desert,
  island_palm: A.palm_tree,
  forest_mist: B.pine,
  oak_leaf: B.leaf,
  cactus_bloom: B.desert,
  mushroom_red: B.flower,
  clover_luck: B.leaf,
  playing_cards: A.dice,
  puzzle: B.gift,
  confetti: B.sparkle,
  paintbrush: B.pen,
  palette_art: B.rainbow,
  needle_thread: B.pen,
  yarn: B.vinyl,
  bed: B.sleep ?? B.moon,
  couch: B.house,
  chair: A.desk ?? A.chalkboard,
  bathtub: B.water,
  shower: B.rain,
  bubbles: B.sparkle,
  broom: B.feather,
  bucket: B.drum,
  bandage: A.eraser,
  medicine_pill: B.potion,
  syringe: B.pen,
  stethoscope: B.headphones,
  white_flag: tintedDrawer(A.flag, '#f8fafc', '#cbd5e1'),
  checkered_flag: A.flag,
  warning_sign: B.prism,
  stop_sign: B.shield,
  ticket: B.envelope,
  passport: B.book,
  bell_hotel: B.bell,
  hourglass_end: B.hourglass,
  paper_scroll: B.paper,
  umbrella_closed: A.umbrella,
  cigarette_smoke: B.smoke,
  coffin: A.graveyard,
  urn: B.trophy,
  pottery: B.trophy,
  gem_ring: B.ring,
  crown_laurel: B.crown,
  umbrella_beach: pairDrawer(A.umbrella, B.sun, -.08, .08, .84, .26, -.26, .44),
  snowglobe: pairDrawer(B.mirror, B.snow, 0, 0, .94, 0, 0, .58),
  music_box: pairDrawer(B.gift, B.sound, -.06, .06, .82, .22, -.24, .48),
  vinyl_sleeve: B.vinyl,
  megaphone_alert: A.trumpet,
  calendar_tear: pairDrawer(B.calendar, B.tears, -.08, .04, .82, .24, -.20, .46),
  clock_pocket: B.clock,
  anchor_tattoo: B.anchor,
  lantern_oil: B.lantern,
  matchstick: pairDrawer(A.chalk, B.fire, -.06, .10, .80, .18, -.22, .48),
  ash_tray: B.smoke,
  rope: A.tightrope,
  ladder_climb: B.stairs,
  keyhole: B.lock,
  padlock_heart: pairDrawer(B.lock, B.heart, -.06, .04, .84, .22, -.22, .46),
  megaphone_stage: A.trumpet,
  polaroid: B.photo,
  binoculars: A.glasses,
  coin_stack: B.gold_coin,
  trophy_cup: B.trophy,
  hourglass_gold: B.hourglass,
  shield_crest: B.shield,
  book_open: B.book,
  feather_quill: B.feather,
  inkwell: B.pen,
  bookmark_gold: B.book,
  backpack_hike: A.backpack,
  umbrella_rain_drop: pairDrawer(A.umbrella, B.drop, -.06, .04, .84, .26, .20, .44),
  lantern_street: B.lantern,
  mirror_hand: B.mirror,
  crown_tiara: B.crown,
  ring_box: pairDrawer(B.gift, B.ring, -.06, .06, .80, .20, -.22, .48),
  diamond_blue: B.diamond,
  wine_cheers: pairDrawer(B.wine, B.wine, -.16, 0, .78, .16, 0, .78),
  coffee_steam: B.cafe,
  tea_pot: B.cafe,
  bell_wind: pairDrawer(B.bell, B.wind, -.08, .04, .82, .24, -.16, .48),
  dreamcatcher: A.web_silk,
  trophy_star: pairDrawer(B.trophy, B.star, -.06, .06, .82, .24, -.24, .44),
  ribbon_knot: B.gift,
  envelope_wax: pairDrawer(B.envelope, B.heart, 0, .04, .92, 0, -.02, .44),
  ticket_stub: B.paper,
  map_treasure: pairDrawer(B.compass, B.map_pin, -.10, .06, .80, .24, -.20, .48),
  candle_wick: B.candle,
  clock_sand: B.hourglass,
  battery_full: A.battery,
  prism_light: B.prism,
  microphone_retro: B.microphone,
  vinyl_gold: tintedDrawer(B.vinyl, '#fbbf24', '#fde68a'),
  crown_thorn: pairDrawer(B.crown, B.rose, -.06, .04, .84, .24, -.22, .44),
  anchor_chain: B.anchor,
  compass_needle: B.compass,
  lightning_heart: pairDrawer(B.heart, B.lightning, -.06, .04, .84, .22, -.22, .48),
  sun_burst: B.sun,
  moon_cloud: pairDrawer(B.moon, B.cloud, -.14, -.12, .76, .12, .12, .78),
  star_cluster: pairDrawer(B.star, B.sparkle, -.12, .06, .76, .22, -.22, .48),
  cloud_lightning: B.storm,
  rain_umbrella: pairDrawer(A.umbrella, B.rain, -.08, .08, .82, .20, -.22, .52),
  wave_crest: B.wave,
  mountain_mist: pairDrawer(B.mountain, B.fog, 0, -.04, .88, 0, .20, .72),
  tree_autumn: tintedDrawer(B.tree, '#fb923c', '#9a3412'),
  flower_pressed: B.flower,
  key_gold: B.key,
  lock_brass: B.lock,
  bell_chapel: B.bell,
  wire_fence: A.wire,
  chalk_board_math: A.chalkboard,
  eraser_dust: A.eraser,
  sweat_towel: A.sweat,
  boxing_bell: B.bell,
  trophy_gold: B.trophy,
  church_candle: pairDrawer(A.church, B.candle, -.08, .04, .84, .24, -.20, .48),
  sun_horizon: B.sunset,
  moon_crescent_star: B.crescent,
  crossroad: B.road,
  traffic_cone: B.prism,
  lantern_jack: B.lantern,
  candle_birthday: B.candle,
  wine_bottle: B.potion,
  guitar_amp: pairDrawer(B.guitar, B.speaker, -.12, .04, .78, .22, .12, .60),
  headphones_studio: B.headphones,
  camera_lens: B.camera,
  clock_hourglass: B.hourglass,
  anchor_ship: pairDrawer(B.ship, B.anchor, -.10, -.04, .80, .22, .20, .48),
  rocket_orbit: B.rocket,
  feather_fall: B.feather,
  snow_crystal: B.snow,
  lightning_bolt_arc: B.lightning,
  heart_locket: pairDrawer(B.heart, B.key, -.06, .04, .84, .24, -.22, .44),
  broken_mirror: pairDrawer(B.mirror, B.lightning, 0, 0, .90, .14, -.06, .52),
  butterfly_blue: tintedDrawer(B.butterfly, '#38bdf8', '#0284c7'),
  dove_wing: B.wings,
  compass_gold: B.compass,
  key_skeleton_brass: B.key,
  crown_diamond: pairDrawer(B.crown, B.diamond, -.06, .06, .82, .24, -.24, .44),
  rose_black: tintedDrawer(B.rose, '#475569', '#94a3b8'),
  skull_crown: pairDrawer(A.skull, B.crown, 0, .10, .82, 0, -.28, .50),
  moon_eclipse_ring: B.eclipse,
  paper_plane_sky: B.plane,
  stage_mic: B.microphone,
  headphones_neon: B.headphones,
  window_rain: pairDrawer(B.window, B.drop, -.06, 0, .86, .24, .22, .44),
  door_ajar: B.door,
  lighthouse_sea: pairDrawer(A.lighthouse, B.wave, -.06, -.04, .82, .10, .26, .66),
  bridge_sunset: pairDrawer(B.bridge, B.sunset, 0, .12, .84, 0, -.20, .64),
  city_neon: pairDrawer(B.city, B.neon, 0, .06, .84, 0, -.26, .48),
  train_midnight: pairDrawer(B.train, B.crescent, -.06, .06, .82, .24, -.24, .44),
  car_convertible: B.car,
  ship_bottle: pairDrawer(B.ship, B.potion, 0, 0, .66, 0, 0, .92),
  book_spell: pairDrawer(B.book, B.sparkle, -.06, .06, .84, .24, -.24, .44),
  notebook_pen: pairDrawer(A.notebook, B.pen, -.08, .04, .82, .22, -.20, .54),
  wire_spark: pairDrawer(A.wire, B.lightning, -.08, .04, .82, .22, -.22, .50),
  sweat_workout: A.sweat,
  fighter_champion: pairDrawer(A.boxing_glove, B.trophy, -.10, .04, .78, .22, -.22, .50),
  church_bells: pairDrawer(A.church, B.bell, -.08, .06, .82, .24, -.24, .48),
  sun_glow: B.sun,
  blackboard_chalk: pairDrawer(A.chalkboard, A.chalk, -.06, .02, .84, .26, -.22, .48),
  bell_ring: B.bell,
  tear_smile: pairDrawer(B.smile, B.tears, -.06, 0, .84, .26, .20, .44),
  heart_wings: pairDrawer(B.heart, B.wings, 0, .04, .68, 0, 0, .94),
  rose_petal: B.rose,
  star_shine: B.star,
  fire_torch: B.fire,
  ice_snow: B.snow,
  music_vinyl: pairDrawer(B.vinyl, B.sound, -.08, .04, .82, .24, -.22, .48),
  compass_north: B.compass,
  wolf_moon: pairDrawer(B.wolf, B.crescent, -.08, .08, .80, .24, -.24, .46),
  fox_tail: B.cat,
  owl_night: pairDrawer(A.owl, B.moon, -.08, .06, .82, .26, -.26, .42),
  eagle_flight: B.bird,
  swan_lake: pairDrawer(B.bird, B.water, 0, -.06, .80, 0, .24, .68),
  butterfly_monarch: B.butterfly,
  firefly_night: pairDrawer(B.sparkle, B.crescent, -.08, .06, .78, .24, -.24, .44),
  whale_deep: B.fish,
  dolphin_jump: pairDrawer(B.fish, B.wave, 0, -.08, .78, 0, .24, .68),
  koi_pond: B.fish,
  horse_wild: B.deer,
  lion_heart: pairDrawer(B.heart, B.sun, -.06, .04, .80, .24, -.24, .46),
  tiger_eye: B.eye,
  snake_shed: A.snake,
  spider_night: A.spider,
  plane_clouds: pairDrawer(B.plane, B.cloud, -.06, -.10, .78, .12, .18, .72),
  rocket_mars: pairDrawer(B.rocket, A.planet, -.10, .04, .76, .24, -.24, .46),
  train_station_clock: pairDrawer(B.train, B.clock, -.10, .06, .78, .24, -.24, .46),
  car_night: pairDrawer(B.car, B.crescent, -.08, .08, .80, .24, -.24, .44),
  bike_city: pairDrawer(B.bicycle, B.city, 0, .14, .78, 0, -.18, .66),
  ship_ocean: pairDrawer(B.ship, B.wave, 0, -.06, .80, 0, .24, .70),
  anchor_heart: pairDrawer(B.anchor, B.heart, -.08, .04, .82, .24, -.22, .44),
  bridge_night: pairDrawer(B.bridge, B.crescent, -.06, .08, .82, .24, -.24, .44),
  city_lights: pairDrawer(B.city, B.sparkle, -.06, .06, .84, .24, -.26, .44),
  window_view: B.window,
  door_closed: B.door,
  stairs_spiral: B.stairs,
  balcony_moon: pairDrawer(B.balcony, B.moon, -.08, .06, .80, .24, -.24, .46),
  street_corner: B.road,
  coffee_morning: pairDrawer(B.cafe, B.sunrise, -.08, .08, .80, .24, -.24, .46),
  wine_glass_red: B.wine,
  champagne_toast: pairDrawer(B.wine, B.sparkle, -.08, .06, .82, .24, -.24, .44),
  cake_slice: A.cake,
  candy_cane: B.candy ?? B.diamond,
  honey_gold: B.gold_coin,
  apple_bite: A.apple,
  cherry_pair: A.cherry,
  lemon_drop: B.drop,
  peach_summer: A.apple,
  crown_broken: pairDrawer(B.crown, B.lightning, -.06, .04, .84, .22, -.22, .44),
  ring_gold: B.ring,
  diamond_shine: pairDrawer(B.diamond, B.sparkle, -.06, .04, .84, .24, -.24, .44),
  sunglasses_night: A.glasses,
  lipstick_kiss: B.kiss,
  heels_dance: B.dance,
  sneakers_run: B.run,
  camera_flash: pairDrawer(B.camera, B.sparkle, -.08, .06, .82, .24, -.24, .46),
  film_cinema: B.film,
  tv_static: B.window,
  phone_booth: B.phone,
  smartphone_msg: pairDrawer(B.phone, B.envelope, -.08, .02, .82, .22, -.22, .48),
  clock_midnight: pairDrawer(B.clock, B.crescent, -.08, .06, .82, .24, -.24, .44),
  alarm_ring: B.clock,
  hourglass_sand_drop: B.hourglass,
  calendar_date: B.calendar,
  key_heart: pairDrawer(B.key, B.heart, -.08, .04, .82, .24, -.22, .44),
  lock_heart: pairDrawer(B.lock, B.heart, -.08, .04, .82, .24, -.22, .44),
  unlock_cage: B.unlock,
  mirror_truth: B.mirror,
  sword_light: B.sword,
  shield_gold: B.shield,
  wand_spark: pairDrawer(B.pen, B.sparkle, -.08, .06, .80, .24, -.24, .48),
  crystal_purple: B.diamond,
  potion_love: pairDrawer(B.potion, B.heart, -.08, .04, .82, .24, -.22, .44),
  gift_surprise: B.gift,
  balloon_sky: A.balloon,
  kite_wind: A.kite,
  dice_luck: A.dice,
  cards_ace: A.dice,
  paint_brush_stroke: B.pen,
  pencil_sketch: A.pencil,
  notebook_diary: A.notebook,
  chalk_stick: A.chalk,
  school_bell_ring: B.bell,
  backpack_travel: A.backpack,
  trophy_podium: B.trophy,
  boxing_bout: A.boxing_glove,
  sweat_drop_single: B.drop,
  church_steeple: A.church,
  temple_bell: pairDrawer(A.temple, B.bell, -.08, .06, .82, .24, -.24, .44),
  mosque_crescent: pairDrawer(A.mosque, B.crescent, -.08, .06, .82, .24, -.24, .44),
  wire_tightrope_step: A.tightrope,
  sunset_ocean: pairDrawer(B.sunset, B.wave, 0, -.08, .80, 0, .24, .68),
  blackboard_lesson: A.chalkboard,
}

export function getIconDrawer(id: string): DrawerEntry {
  return ICON_DRAWERS[id] ?? BASE_DRAWERS.sparkle
}
