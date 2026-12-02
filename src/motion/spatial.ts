import { Frame, ellipse, lookupIcon } from './frame'
import type { Point } from './painter'
import { placeLabels, type LabelCandidate, type LabelRequest, type PlacedLabel, type Rect } from './spatialLayout'
import { drawCity, frameWorld, journeyProgress } from './cartography'
import { drawRowWords } from './interfaceStyles'
import { formationPoints } from './formations'
import { cardImpulse } from './impulse'
import { astronomicalConstellation } from './astronomicalScene'
import { drawNormalWeaver } from './normalWeaver'
import { webTopology } from './webTopology'
import { clamp, hash, mix, rand, settle, smooth, spring, type Cue, type Token } from './timeline'

const TAU = Math.PI * 2

export interface SampledSpline {
  readonly points: readonly Point[]
  readonly lengths: readonly number[]
  readonly totalLength: number
  readonly anchorArcs: readonly number[]
}

/**
 * Sample a smooth Catmull-Rom cubic spline through anchor points and compute
 * strictly monotonic cumulative Euclidean arc length at every sample and anchor.
 */
export function sampleCubicSpline(anchors: readonly Point[], samplesPerSeg = 16): SampledSpline {
  if (anchors.length === 0) return { points: [], lengths: [], totalLength: 0, anchorArcs: [] }
  if (anchors.length === 1) return { points: [anchors[0]], lengths: [0], totalLength: 0, anchorArcs: [0] }

  const points: Point[] = []
  const lengths: number[] = []
  const anchorArcs: number[] = [0]
  let total = 0

  const get = (idx: number): Point => anchors[clamp(idx, 0, anchors.length - 1)]
  const steps = Math.max(2, samplesPerSeg)

  for (let seg = 0; seg < anchors.length - 1; seg++) {
    const p0 = get(seg - 1)
    const p1 = get(seg)
    const p2 = get(seg + 1)
    const p3 = get(seg + 2)
    const startStep = seg === 0 ? 0 : 1
    for (let s = startStep; s <= steps; s++) {
      const t = s / steps
      const t2 = t * t
      const t3 = t2 * t
      const x = .5 * (
        (2 * p1[0])
        + (-p0[0] + p2[0]) * t
        + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2
        + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3
      )
      const y = .5 * (
        (2 * p1[1])
        + (-p0[1] + p2[1]) * t
        + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2
        + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3
      )
      const pt: Point = [x, y]
      if (points.length > 0) {
        const prev = points[points.length - 1]
        total += Math.hypot(x - prev[0], y - prev[1])
      }
      points.push(pt)
      lengths.push(total)
    }
    anchorArcs.push(total)
  }

  return { points, lengths, totalLength: total, anchorArcs }
}

/** Return prefix polyline and interpolated tip exactly at cumulative `arcDistance`. */
export function sliceSplineByArc(sampled: SampledSpline, arcDistance: number): { points: Point[]; tip: Point } {
  const { points, lengths, totalLength } = sampled
  if (points.length === 0) return { points: [], tip: [0, 0] }
  if (points.length === 1 || totalLength <= 1e-6) return { points: [points[0]], tip: points[0] }
  const target = clamp(arcDistance, 0, totalLength)
  if (target <= 0) return { points: [points[0]], tip: points[0] }
  if (target >= totalLength) return { points: [...points], tip: points[points.length - 1] }

  const out: Point[] = [points[0]]
  for (let i = 1; i < points.length; i++) {
    const prevLen = lengths[i - 1]
    const nextLen = lengths[i]
    if (nextLen < target) {
      out.push(points[i])
      continue
    }
    const segLen = Math.max(1e-6, nextLen - prevLen)
    const u = clamp((target - prevLen) / segLen)
    const tip: Point = [
      mix(points[i - 1][0], points[i][0], u),
      mix(points[i - 1][1], points[i][1], u),
    ]
    out.push(tip)
    return { points: out, tip }
  }
  return { points: out, tip: points[points.length - 1] }
}

function quadCurve(a: Point, ctrl: Point, b: Point, steps = 10): Point[] {
  return Array.from({ length: steps + 1 }, (_, i): Point => {
    const t = i / steps
    const u = 1 - t
    return [
      u * u * a[0] + 2 * u * t * ctrl[0] + t * t * b[0],
      u * u * a[1] + 2 * u * t * ctrl[1] + t * t * b[1],
    ]
  })
}

function lineBetween(a: Point, b: Point, n: number, bow: number): Point[] {
  const dx = b[0] - a[0], dy = b[1] - a[1]
  const len = Math.max(1, Math.hypot(dx, dy))
  const nx = -dy / len, ny = dx / len
  return Array.from({ length: n + 1 }, (_, i): Point => {
    const p = i / n
    const arch = Math.sin(Math.PI * p) * bow
    return [mix(a[0], b[0], p) + nx * arch, mix(a[1], b[1], p) + ny * arch]
  })
}

function paged(f: Frame, n: number) {
  const pageStart = Math.floor(f.ti / n) * n
  return f.cue.tokens.slice(pageStart, pageStart + n)
}

function symbolFor(text: string): string | undefined {
  return lookupIcon(text) ? text : text.split(/\s+/u).find(t => lookupIcon(t))
}

function nodeText(f: Frame, token: Token, x: number, y: number, size: number, width: number, live: boolean, opacity: number) {
  if (f.time < token.startMs) return
  const enter = live ? spring(f.advance(128, token.startMs)) : 1
  f.word(
    token.text,
    x,
    y - (1 - enter) * f.motion * size * .20,
    size,
    live ? f.active : f.foreground,
    { opacity, scale: live ? 1 + .045 * f.motion * (1 - enter) : 1 },
    live ? f.heavy : f.medium,
    width,
  )
}

export interface BranchesNodeLayout {
  readonly token: Token
  readonly junction: Point
  readonly endpoint: Point
  readonly twig: readonly Point[]
  readonly junctionArc: number
  readonly sign: number
  readonly secondary: readonly (readonly Point[])[]
}

export interface BranchesSceneLayout {
  readonly spine: SampledSpline
  readonly nodes: readonly BranchesNodeLayout[]
  readonly boxW: number
  readonly height: number
}

/**
 * Deterministic spline-and-twig branch layout for a sequence of tokens.
 * Exported for cumulative arc-length monotonicity and endpoint placement tests.
 */
export function layoutBranchesScene(
  tokens: readonly Token[],
  seed: number,
  lane: number,
  heightPx: number,
  centerY: number,
  unit: number,
  family = 'automatic',
): BranchesSceneLayout {
  const boxW = lane * .94
  const height = Math.min(heightPx * .25, 164 * unit)
  const n = Math.max(1, tokens.length)
  // A complete undulating trunk independent of token density: two words must
  // not collapse the plant into one straight segment.
  const phase = rand(seed, 99) * 1.8
  const kind = family === 'automatic' ? seed % 3 : Math.max(0, ['willow', 'coral', 'roots'].indexOf(family))
  const anchors: Point[] = Array.from({ length: 10 }, (_, i) => {
    const t = i / 9
    return [mix(-boxW * .47, boxW * .47, t),
      centerY + Math.sin(t * TAU * [1.4, 2.2, 1.8][kind] + phase) * height * [.28, .21, .18][kind]
      + Math.sin(t * TAU * .5 + phase) * height * .12] as Point
  })
  const spine = sampleCubicSpline(anchors, 12)
  const nodes: BranchesNodeLayout[] = tokens.map((token, i) => {
    const frac = n === 1 ? .55 : mix(.10, .88, i / (n - 1))
    const junctionArc = spine.totalLength * frac
    const j = sliceSplineByArc(spine, junctionArc).tip
    const sign = ((i + (seed & 1)) % 2 === 0) ? 1 : -1
    const spreadX = (rand(seed, i + 23) - .58) * boxW * .31
    const reachY = sign * height * (.46 + rand(seed, i + 71) * .58) * (kind === 1 ? .86 : 1)
    const endpoint: Point = [
      clamp(j[0] + spreadX, -boxW * .44, boxW * .44),
      j[1] + reachY,
    ]
    const ctrl: Point = [
      j[0] - spreadX * .38 + (i % 2 ? 1 : -1) * boxW * .065,
      mix(j[1], endpoint[1], .59),
    ]
    const twig = kind === 0 ? sampleCubicSpline([j, [ctrl[0], ctrl[1] + sign * height * .20], endpoint], 10).points : quadCurve(j, ctrl, endpoint, 18)
    const secondary = [7, 12].map((at, k) => {
      const a = twig[at]
      const side = (i + k) % 2 ? -1 : 1
      const b: Point = [clamp(a[0] + side * (20 + rand(seed, i * 7 + k + 241) * 44) * unit, -boxW * .46, boxW * .46),
        a[1] + sign * (15 + rand(seed, i * 9 + k + 301) * 26) * unit]
      return quadCurve(a, [a[0] + side * 18 * unit, b[1] - sign * 4 * unit], b, 8)
    })
    // One tertiary fork, attached to (never floating beside) the first secondary.
    const twigRoot = secondary[0][5]
    secondary.push(quadCurve(twigRoot, [twigRoot[0] + 9 * unit, twigRoot[1] + sign * 8 * unit],
      [twigRoot[0] + (kind === 2 ? -18 : 17) * unit, twigRoot[1] + sign * 17 * unit], 6))
    return {
      token,
      junction: j,
      endpoint,
      twig,
      junctionArc,
      sign,
      secondary,
    }
  })

  return { spine, nodes, boxW, height }
}

/** Stable multi-phrase sections retain growth/history; long lines page by ID. */
function spatialPhrase(f: Frame, capacity: number) {
  let start = 0
  while (start < f.cues.length) {
    let end = start, count = 0
    while (end < f.cues.length && end - start < 4) {
      const cue = f.cues[end]
      if (end > start && (count + cue.tokens.length > capacity || cue.startMs - f.cues[end - 1].endMs > 2600)) break
      count += cue.tokens.length
      end++
    }
    if (f.cue.index < end) {
      const all = f.cues.slice(start, end).flatMap(c => c.tokens)
      const focus = Math.max(0, all.findIndex(t => t.id === f.cue.tokens[f.ti]?.id))
      const page = Math.floor(focus / capacity)
      return { tokens: all.slice(page * capacity, (page + 1) * capacity), seed: hash(`${f.cues[start].id}:${f.cues[start].text}:${page}`) }
    }
    start = end
  }
  return { tokens: f.cue.tokens, seed: hash(f.cue.text) }
}

/** Evaluate monotonic advancing spline arc length across tokens in Branches. */
export function evalBranchesArc(
  layout: BranchesSceneLayout,
  timeMs: number,
  speed: number,
  quiet: boolean,
): number {
  const { spine, nodes } = layout
  if (!nodes.length) return 0
  let reached = -1
  for (let i = 0; i < nodes.length; i++) {
    if (nodes[i].token.startMs <= timeMs) reached = i
    else break
  }
  if (reached < 0) {
    const first = nodes[0]
    const lead = Math.min(180 / speed, Math.max(80, first.token.endMs - first.token.startMs))
    const p = quiet ? 0 : smooth(clamp((timeMs - (first.token.startMs - lead)) / Math.max(1, lead)))
    return mix(0, first.junctionArc, p)
  }
  const curr = nodes[reached]
  const nextArc = reached + 1 < nodes.length ? nodes[reached + 1].junctionArc : spine.totalLength
  if (quiet) return curr.junctionArc
  const span = Math.max(120, (nodes[reached + 1]?.token.startMs ?? curr.token.endMs) - curr.token.startMs)
  const prog = smooth(clamp((timeMs - curr.token.startMs) / Math.max(1, span / speed)))
  return mix(curr.junctionArc, nextArc, prog * .78)
}

function drawStar4Pt(
  f: Frame,
  x: number,
  y: number,
  r: number,
  color: string,
  opacity: number,
  active: boolean,
  orbitRadius = 0,
) {
  if (opacity <= .01) return
  const { p } = f
  f.circle(x, y, r * (active ? 2.1 : 1.45), color, { opacity: opacity * (active ? .16 : .10) })
  const spikeR = r * (active ? 1.55 : 1.32)
  p.card(x, y, spikeR * 2, spikeR * 2, color, { glint: true, opacity, border: 0, fill: 1 })
  f.circle(x, y, Math.max(1.1 * f.unit, r * .44), '#ffffff', { opacity: clamp(opacity * 1.15) })
  if (active && orbitRadius > 2) {
    p.path(ellipse(orbitRadius, orbitRadius, 28, x, y), '#eef2ff', Math.max(1.1, 1.35 * f.unit), {
      opacity: opacity * .82,
    })
  }
}

export function branches(f: Frame) {
  const { p } = f
  p.root.rotation.set(0, 0, 0)
  p.root.position.set(0, 0, 0)

  const { tokens, seed } = spatialPhrase(f, f.w > 640 ? 9 : 6)
  if (!tokens.length) return
  const size = Math.min(f.em(28), f.h * .088)
  const layout = layoutBranchesScene(tokens, seed, f.lane, f.h, f.y - 6 * f.unit, f.unit, f.options.branchFamily)
  if(!f.quiet && !f.low && f.previous && f.time-tokens[0].startMs<320) {
    const previousFrame=new Frame(p,f.atlas,f.options,f.cues,f.previous,f.previous.endMs-.001,'branches')
    const previous=spatialPhrase(previousFrame,f.w>640?9:6)
    if(previous.tokens[0]?.id!==tokens[0].id) {
      const old=layoutBranchesScene(previous.tokens,previous.seed,f.lane,f.h,f.y-6*f.unit,f.unit,f.options.branchFamily)
      const fade=(1-smooth((f.time-tokens[0].startMs)/320))*.23
      p.path(old.spine.points,f.muted,1*f.unit,{opacity:fade})
      for(const node of old.nodes)p.path(node.twig,f.muted,.75*f.unit,{opacity:fade*.75})
      for(const node of old.nodes.slice(-2))f.word(node.token.text,node.endpoint[0],node.endpoint[1]+node.sign*15*f.unit,
        f.em(16),f.muted,{opacity:fade},f.medium,f.lane*.24)
    }
  }
  const tipArc = evalBranchesArc(layout, f.time, f.speed, f.quiet)
  const activeSlice = sliceSplineByArc(layout.spine, tipArc)

  // Soft atmospheric guide backbone + layered glowing active vine spine
  p.path(layout.spine.points, f.muted, 1.0, { opacity: .14 })
  if (activeSlice.points.length >= 2) {
    p.path(activeSlice.points, '#86e2b4', 5.2 * f.unit, { opacity: .18 })
    p.path(activeSlice.points, '#effcf5', 2.05 * f.unit, { opacity: .94 })
  }

  // Advancing glowing tip orb + halo
  const [tipX, tipY] = activeSlice.tip
  f.circle(tipX, tipY, 8.2 * f.unit, '#9ef0c8', { opacity: .20 })
  f.circle(tipX, tipY, 3.2 * f.unit, '#f8fffb', { opacity: .98 })

  const obstacles: Rect[] = []
  for (let i = 0; i < layout.spine.points.length; i += 4) {
    const pt = layout.spine.points[i]
    obstacles.push({ x: pt[0], y: pt[1], w: 12 * f.unit, h: 12 * f.unit })
  }

  const labelRequests: LabelRequest[] = []
  const nodeStates: { node: BranchesNodeLayout; live: boolean; seen: boolean; twigFrac: number; fontSize: number; maxW: number; icon?: string }[] = []

  layout.nodes.forEach((node, i) => {
    const live = node.token === f.token
    const seen = f.time >= node.token.startMs
    if (!seen && !live && f.time < node.token.startMs - 80) return

    const twigFrac = f.quiet ? Number(seen) : settle(f.advance(170, node.token.startMs - 40))
    const twigOpacity = live ? .94 : seen ? .56 : .22
    const twigColor = live ? '#effcf5' : '#9ac2ad'
    p.path(node.twig, f.muted, .85, { opacity: .13 })
    if (live) {
      p.path(node.twig, '#8ee8bb', 4.4 * f.unit, { opacity: .20 }, Math.max(.12, twigFrac))
    }
    p.path(node.twig, twigColor, live ? 1.75 : 1.05, { opacity: twigOpacity }, Math.max(.12, twigFrac))
    if (!f.low && seen) node.secondary.forEach((child, k) => {
      const growth = f.quiet ? 1 : settle(f.advance(310, node.token.startMs + 85 + k * 45))
      p.path(child, '#b9dfca', .7 * f.unit, { opacity: live ? .46 : .23 }, growth)
      if (growth > .95) f.circle(child.at(-1)![0], child.at(-1)![1], 1.25 * f.unit, '#d9f1e3', { opacity: .38 })
    })

    // Junction bead + ringed botanical endpoint halo
    f.circle(node.junction[0], node.junction[1], (live ? 3.1 : 1.9) * f.unit, live ? '#eefcf5' : '#aed1be', { opacity: live ? .95 : .68 })
    if (twigFrac > .85) {
      if (live) {
        p.path(ellipse(7.2 * f.unit, 7.2 * f.unit, 24, node.endpoint[0], node.endpoint[1]), '#d7fae7', 1.15, { opacity: .72 })
        f.circle(node.endpoint[0], node.endpoint[1], 5.6 * f.unit, f.backing, { opacity: .24 })
      }
      f.circle(node.endpoint[0], node.endpoint[1], (live ? 3.2 : 2.1) * f.unit, live ? '#ffffff' : '#cfe5d8', { opacity: live ? 1 : .76 })
    }
    obstacles.push({ x: node.endpoint[0], y: node.endpoint[1], w: 12 * f.unit, h: 12 * f.unit })

    const fontSize = size * (live ? 1.04 : .68)
    const maxW = tokens.length === 1 ? layout.boxW * .88 : Math.max(70 * f.unit, (layout.boxW / Math.max(2, tokens.length)) * (live ? 1.55 : 1.15))
    const textW = Math.min(maxW, f.atlas.width(node.token.text, fontSize, live ? f.heavy : f.medium))
    const icon = symbolFor(node.token.text)
    const iconPad = icon ? fontSize * .85 : 0
    const labelW = textW + iconPad
    const labelH = fontSize * 1.16

    const dyBase = node.sign * (labelH * .58 + 7 * f.unit)
    const candidates: LabelCandidate[] = [
      { dx: 0, dy: dyBase, penalty: 0 },
      { dx: labelW * .26, dy: dyBase, penalty: 4 },
      { dx: -labelW * .26, dy: dyBase, penalty: 4 },
      { dx: (node.endpoint[0] < 0 ? -1 : 1) * (labelW * .42 + 8 * f.unit), dy: node.sign * labelH * .28, penalty: 9 },
      { dx: 0, dy: dyBase + node.sign * labelH * .65, penalty: 14 },
      { dx: 0, dy: -dyBase, penalty: 24 },
    ]

    labelRequests.push({
      id: `br:${i}`,
      anchorX: node.endpoint[0],
      anchorY: node.endpoint[1],
      w: labelW,
      h: labelH,
      priority: live ? 3 : 1 - i * .04,
      candidates,
      allowShrink: !live,
    })
    nodeStates.push({ node, live, seen, twigFrac, fontSize, maxW, icon })
  })

  const bounds: Rect = { x: 0, y: f.y, w: f.lane * .94, h: f.h * .72 }
  const placed = placeLabels(labelRequests, obstacles, bounds, 6 * f.unit)

  nodeStates.forEach((st, idx) => {
    const pos = placed[idx]
    if (!pos || !pos.visible) return
    const opacity = st.live ? 1 : st.seen ? .62 : .24
    const drawSize = st.fontSize * pos.scale
    const iconSize = st.icon ? drawSize * .72 : 0
    const textX = st.icon ? pos.x + iconSize * .44 : pos.x
    nodeText(f, st.node.token, textX, pos.y, drawSize, st.maxW * pos.scale, st.live, opacity)
    if (st.icon) {
      const tw = Math.min(st.maxW * pos.scale, f.atlas.width(st.node.token.text, drawSize, st.live ? f.heavy : f.medium))
      f.icon(st.icon, textX - tw * .5 - iconSize * .66, pos.y, iconSize, st.live ? f.backing : '#d7e6dd', Math.max(.2, st.twigFrac), opacity * .92)
    }
  })
}

export interface WebPlacedNode {
  readonly token: Token
  readonly knot: Point
  readonly rayIdx: number
  readonly live: boolean
  readonly seen: boolean
  readonly fontSize: number
  readonly maxW: number
  readonly label: PlacedLabel
}

export interface WebSceneLayout {
  readonly hub: Point
  readonly hubRadius: number
  readonly hubObstacle: Rect
  readonly rays: readonly Point[]
  readonly rings: readonly (readonly Point[])[]
  readonly nodes: readonly WebPlacedNode[]
  readonly activeIndex: number
}

/**
 * Deterministic asymmetric partial radial web + central hub obstacle exclusion
 * and non-overlapping label resolution via `placeLabels`.
 */
export function layoutWebScene(
  tokens: readonly Token[],
  activeToken: Token | undefined,
  timeMs: number,
  seed: number,
  lane: number,
  heightPx: number,
  centerY: number,
  unit: number,
  measureText: (text: string, size: number, live: boolean) => number,
  size: number,
  lowDetail = false,
): WebSceneLayout {
  const rx = lane * .48
  const ry = Math.min(heightPx * .27, 186 * unit)
  const hubRadius = clamp(Math.min(lane * .10, heightPx * .105), 30 * unit, 68 * unit)
  const hub: Point = [lane * (rand(seed, 732) - .5) * .14, centerY + 12 * unit]
  const hubObstacle: Rect = {
    x: hub[0],
    y: hub[1],
    w: hubRadius * 2.8,
    h: hubRadius * 3.0,
  }

  const { rays, rings } = webTopology(seed, hub, rx, ry, false, lowDetail)
  const rayCount = rays.length

  // Spread tokens cleanly across distinct rays and radial rings
  const knotMap: { token: Token; knot: Point; rayIdx: number; live: boolean; seen: boolean }[] = []
  let activeIndex = -1
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]
    const live = token === activeToken
    const seen = timeMs >= token.startMs
    if (live) activeIndex = i
    if (!seen && !live) continue
    const rayIdx = Math.min(rayCount - 1, Math.round((i / Math.max(1, tokens.length - 1)) * (rayCount - 1)))
    const ringTier = tokens.length === 1 ? .65 : [.52, .86, .42, .94, .66, .78][i % 6]
    const rayTip = rays[rayIdx]
    const knot: Point = [
      mix(hub[0], rayTip[0], ringTier),
      mix(hub[1], rayTip[1], ringTier),
    ]
    knotMap.push({ token, knot, rayIdx, live, seen })
  }

  const obstacles: Rect[] = [
    hubObstacle,
    ...knotMap.map(k => ({ x: k.knot[0], y: k.knot[1], w: 12 * unit, h: 12 * unit })),
  ]
  const requests: LabelRequest[] = knotMap.map((k, idx) => {
    const fontSize = size * (k.live ? 1.04 : .72)
    const maxW = tokens.length === 1 ? lane * .75 : lane * (k.live ? .36 : .28)
    const w = Math.min(maxW, measureText(k.token.text, fontSize, k.live))
    const h = fontSize * 1.18
    const dxOut = k.knot[0] - hub[0]
    const dyOut = k.knot[1] - hub[1]
    const distOut = Math.max(1, Math.hypot(dxOut, dyOut))
    const ux = dxOut / distOut, uy = dyOut / distOut
    const tx = -uy, ty = ux
    const push = h * .64 + 10 * unit
    const candidates: LabelCandidate[] = [
      { dx: ux * push, dy: uy * push, penalty: 0 },
      { dx: ux * (push + h * .4), dy: uy * (push + h * .4), penalty: 4 },
      { dx: tx * (w * .34 + push * .5), dy: ty * (h * .8 + 6 * unit), penalty: 6 },
      { dx: -tx * (w * .34 + push * .5), dy: -ty * (h * .8 + 6 * unit), penalty: 6 },
      { dx: 0, dy: dyOut >= 0 ? push : -push, penalty: 8 },
      { dx: (dxOut >= 0 ? 1 : -1) * (w * .45 + 14 * unit), dy: 0, penalty: 10 },
      { dx: 0, dy: dyOut >= 0 ? -push : push, penalty: 18 },
      { dx: ux * (push + h * .95), dy: uy * (push + h * .95), penalty: 20 },
      // Absolute safe shelves keep a larger sculptural body from consuming the
      // label solver's entire local search neighborhood on compact viewports.
      ...[-.36, 0, .36].flatMap(x => [-.24, .24].map(y => ({
        dx: x*lane-k.knot[0], dy: centerY+y*heightPx-k.knot[1], penalty: 26,
      }))),
    ]
    return {
      id: `web:${idx}`,
      anchorX: k.knot[0],
      anchorY: k.knot[1],
      w,
      h,
      priority: k.live ? 3 : 1 - idx * .03,
      candidates,
      allowShrink: !k.live,
    }
  })

  const bounds: Rect = { x: 0, y: centerY, w: lane * .92, h: heightPx * .70 }
  const placed = placeLabels(requests, obstacles, bounds, 8 * unit)
  const nodes: WebPlacedNode[] = knotMap.map((k, idx) => ({
    token: k.token,
    knot: k.knot,
    rayIdx: k.rayIdx,
    live: k.live,
    seen: k.seen,
    fontSize: size * (k.live ? 1.04 : .72),
    maxW: tokens.length === 1 ? lane * .75 : lane * (k.live ? .36 : .28),
    label: placed[idx],
  }))

  return { hub, hubRadius, hubObstacle, rays, rings, nodes, activeIndex }
}

export function web(f: Frame) {
  const { p } = f
  p.root.rotation.set(0, 0, 0)
  p.root.position.set(0, 0, 0)

  const { tokens, seed } = spatialPhrase(f, 8)
  if (!tokens.length) return
  const size = Math.min(f.em(29), f.h * .082)
  const layout = layoutWebScene(
    tokens,
    f.token,
    f.time,
    seed,
    f.lane,
    f.h,
    f.y,
    f.unit,
    (text, s, live) => f.atlas.width(text, s, live ? f.heavy : f.medium),
    size,
    f.low,
  )

  // Draw gossamer radial spokes & concave silk web rings with warm highlight readability
  for (const [i,tip] of layout.rays.entries()) {
    const onset=tokens[Math.min(i,tokens.length-1)].startMs
    const growth=f.quiet?1:settle(f.advance(260,onset))
    p.path([layout.hub,tip], '#dfd1c4', .75*f.unit, {opacity:.18})
    p.path([layout.hub, tip], '#dfd1c4', .95, { opacity: .30 },growth)
  }
  layout.rings.forEach((ring, n) => {
    // The architectural web exists independently of word count. Lyric-owned
    // threads grow on top; a one-word phrase never collapses into a few spokes.
    const onset=tokens[0].startMs+(n%layout.rays.length)*12/f.speed
    const growth=f.quiet?1:settle(f.advance(600,onset))
    p.path(ring, '#d8c5b4', .8*f.unit, { opacity: .15 })
    p.path(ring, '#f2dfcc', .85*f.unit, { opacity: .16 + (n%4) * .018 },growth)
  })

  // Draw traversing active strand & pearl/halo knot anchors
  layout.nodes.forEach((node, idx) => {
    const prevAnchor: Point = idx > 0 ? layout.nodes[idx - 1].knot : layout.hub
    const age = Math.max(0, f.time-node.token.startMs) * f.speed
    const prog = node.live ? cardImpulse(age, 1, f.quiet).progress : 1
    // Local silk tension only: the asymmetric net and hub stay registered.
    const recoil = !f.quiet && age < 420 ? Math.exp(-age/80)*Math.sin(age/31) : 0
    const bow = (idx%2?1:-1)*12*f.unit + recoil * (idx % 2 ? 1 : -1) * 9 * f.unit * f.motion
    const strand = lineBetween(prevAnchor, node.knot, 12, bow)
    if (node.live) {
      p.path(strand, f.backing, 4.4 * f.unit, { opacity: .22 }, Math.max(.22, prog))
    }
    p.path(strand, node.live ? '#fff1df' : '#dfd2c6', node.live ? 1.4 : .75, { opacity: node.live ? .82 : .30 }, node.live ? Math.max(.22, prog) : 1)
    if (node.live) {
      const halo = (7.8 + 3 * (1-prog) * f.motion) * f.unit
      p.path(ellipse(halo, halo, 24, node.knot[0], node.knot[1]), '#ffeccf', 1.15, { opacity: .78 })
      f.circle(node.knot[0], node.knot[1], 7.0 * f.unit, f.backing, { opacity: .25 })
    }
    f.circle(node.knot[0], node.knot[1], (node.live ? 3.5 : 2.1) * f.unit, node.live ? '#ffffff' : '#efe3d6', { opacity: node.live ? 1 : .72 })
  })

  // Draw dominant sculptural hub above backdrop strands
  if (f.options.webSpider !== false) drawNormalWeaver(f, layout.hub, layout.hubRadius,
    f.token?.startMs ?? f.cue.tokens[f.ti]?.startMs ?? f.cue.startMs)

  // Draw decluttered labels (settled active white foreground + quiet history)
  layout.nodes
    .slice()
    .sort((a, b) => Number(a.live) - Number(b.live))
    .forEach(node => {
      if (!node.label.visible) return
      const drawSize = node.fontSize * node.label.scale
      if (node.live && f.overlay) {
        const w = Math.min(node.maxW * node.label.scale, f.atlas.width(node.token.text, drawSize, f.heavy))
        p.card(node.label.x, node.label.y, w + 14 * f.unit, drawSize * 1.16, '#151926', {
          accent: '#4a556e', opacity: .82, radius: 7 * f.unit, border: .8,
        })
      }
      const opacity = node.live ? 1 : node.seen ? .56 : .24
      if(Math.hypot(node.label.x-node.knot[0],node.label.y-node.knot[1])>45*f.unit)
        p.path([node.knot,[node.label.x,node.label.y]],f.muted,.6*f.unit,{opacity:.18})
      nodeText(f, node.token, node.label.x, node.label.y, drawSize, node.maxW * node.label.scale, node.live, opacity)
    })
}

export interface ConstellationStarNode {
  readonly id: string
  readonly cueIndex: number
  readonly token: Token
  readonly x: number
  readonly y: number
}

export interface ConstellationCluster {
  readonly cues: readonly Cue[]
  readonly nodes: readonly ConstellationStarNode[]
  readonly links: readonly (readonly [number, number])[]
}
const constellationPlans = new WeakMap<readonly Cue[], Map<string, ConstellationCluster>>()

/**
 * Partition contiguous timed cues into fixed star clusters (up to 3 cues or 11 stars),
 * keeping every already-visible star coordinate invariant across new cues inside the cluster.
 */
export function buildConstellationCluster(
  cues: readonly Cue[],
  activeCueIndex: number,
  lane: number,
  heightPx: number,
  centerY: number,
  unit: number,
  focusTokenIndex = 0,
): ConstellationCluster {
  const maxStars = lane < 520 ? 7 : 11
  let plans = constellationPlans.get(cues)
  if (!plans) constellationPlans.set(cues, plans = new Map())
  const key = `${activeCueIndex}/${focusTokenIndex}/${lane}/${heightPx}/${centerY}/${unit}`
  const cached = plans.get(key)
  if (cached) return cached
  let start = 0
  while (start < cues.length) {
    let count = 0
    let end = start
    while (end < cues.length && end - start < 3) {
      const c = cues[end]
      if (c.rtl || c.mixed) {
        if (end === start) end++
        break
      }
      if (end > start) {
        const prev = cues[end - 1]
        if (c.startMs - prev.endMs > 1650 || count + c.tokens.length > maxStars) break
      }
      count += c.tokens.length
      end++
    }
    if (activeCueIndex < end) {
      const slice = cues.slice(start, end)
      let clusterSeed = hash(`${slice[0].id}:${slice[0].text}`)
      const allTokens: { cueIndex: number; token: Token }[] = []
      for (const c of slice) for (const t of c.tokens) allTokens.push({ cueIndex: c.index, token: t })
      // A single provider line can contain hundreds of words. Bound formation
      // density independently of source line/word timing and page by stable ID.
      const focused = allTokens.findIndex(n => n.cueIndex === activeCueIndex && n.token.tokenIndex === focusTokenIndex)
      const page = Math.floor(Math.max(0,focused) / maxStars)
      const members = allTokens.slice(page*maxStars,(page+1)*maxStars)
      clusterSeed = (clusterSeed + page * 97) >>> 0
      const points = formationPoints(members.length,clusterSeed,lane,heightPx,unit,centerY)
      const nodes = members.map(({cueIndex,token},i) => ({id:token.id,cueIndex,token,x:points[i][0],y:points[i][1]}))
      const links: [number,number][] = nodes.slice(1).map((_,i) => [i,i+1])
      // One quiet return filament gives a graph, not only an x-monotone chain.
      // Endpoints must both be revealed before this secondary edge can draw.
      if (nodes.length>=7 && clusterSeed%3!==2) links.push([1,nodes.length-2])
      const plan = { cues: slice, nodes, links }
      if (plans.size >= 256) plans.clear()
      plans.set(key, plan)
      return plan
    }
    start = end
  }
  return { cues: [], nodes: [], links: [] }
}

const sky = Array.from({ length: 16 }, (_, i) => [rand(0x7024, i), rand(0x7024, i + 89), rand(0x7024, i + 171)] as const)

export function constellation(f: Frame) {
  if (f.options.constellationMode !== 'procedural') {
    astronomicalConstellation(f)
    return
  }
  const { p } = f
  p.root.rotation.set(0, 0, 0)
  p.root.position.set(0, 0, 0)

  const rx = f.lane * .40, ry = Math.min(f.h * .22, 138 * f.unit)
  const size = Math.min(f.em(26), f.h * .082)

  // Sparse stationary ambient sky pinpoints
  if (!f.overlay) {
    sky.slice(0, f.low ? 8 : 14).forEach(([sx, sy, mag], i) => {
      f.circle((sx - .5) * rx * 2.5, f.y + (sy - .5) * ry * 2.6, (.65 + mag * .8) * f.unit,
        i % 4 ? '#c7d6f8' : '#f8ca9f', { opacity: .07 + mag * .07 })
    })
  }

  const cluster = buildConstellationCluster(f.cues, f.cue.index, f.lane, f.h, f.y, f.unit, f.ti)
  if (!cluster.nodes.length) return

  // Visible revealed subset in current cluster
  const visibleNodes = cluster.nodes.filter(n => n.cueIndex <= f.cue.index && f.time >= n.token.startMs)

  // Keep a retiring formation stationary while the new seed ignites.
  const first = cluster.nodes[0]
  if (!f.quiet && f.time-first.token.startMs<320) {
    const previousCueIndex = first.token.tokenIndex > 0 ? first.cueIndex : first.cueIndex-1
    const previousCue = f.cues[previousCueIndex]
    if (previousCue) {
      const previousIndex = first.token.tokenIndex>0 ? first.token.tokenIndex-1 : previousCue.tokens.length-1
      const previous = buildConstellationCluster(f.cues,previousCueIndex,f.lane,f.h,f.y,f.unit,previousIndex)
      if (previous.nodes[0]?.id !== first.id) {
        const fade = (1-smooth((f.time-first.token.startMs)/320))*.34
        for (const [a,b] of previous.links) p.path([[previous.nodes[a].x,previous.nodes[a].y],[previous.nodes[b].x,previous.nodes[b].y]],f.muted,.8,{opacity:fade*.5})
        for (const node of previous.nodes) if (node.token.startMs<=f.time) drawStar4Pt(f,node.x,node.y,2.7*f.unit,f.foreground,fade,false)
      }
    }
  }
  // Filament growth and star ignition share the same permitted presentation onset.
  for (const [ai,bi] of cluster.links) {
    const a = cluster.nodes[ai], b = cluster.nodes[bi]
    if (a.token.startMs>f.time || b.token.startMs>f.time || a.cueIndex>f.cue.index || b.cueIndex>f.cue.index) continue
    const q = f.quiet ? 1 : settle(f.advance(155, b.token.startMs))
    const liveEdge = b.token === f.token
    const ageFade = b.cueIndex < f.cue.index ? .34 : .64
    p.path([[a.x, a.y], [b.x, b.y]], f.muted, .7, { opacity: .14 })
    p.path([[a.x, a.y], [b.x, b.y]], liveEdge ? '#f0c6b8' : '#a8bee4', liveEdge ? 1.65 : .95, { opacity: liveEdge ? .84 : ageFade }, Math.max(.08, q))
  }

  // Stars & active flare
  const obstacles: Rect[] = []
  const labelRequests: LabelRequest[] = []
  const labelMeta: { node: ConstellationStarNode; live: boolean; seen: boolean; cueAge: number; fontSize: number; maxW: number }[] = []

  visibleNodes.forEach((node, idx) => {
    const live = node.token === f.token
    const seen = f.time >= node.token.startMs
    const cueAge = Math.max(0, f.cue.index - node.cueIndex)
    const mode = live ? f.backing : '#dfebff'
    const age = settle(f.advance(135, node.token.startMs))

    const pulse = live && !f.quiet ? (1 + .22 * (1 - age) * f.motion) : 1
    const starR = (live ? 6.8 : cueAge === 0 ? 4.4 : 3.4) * f.unit * pulse
    const starOpacity = live ? 1 : seen ? (cueAge === 0 ? .88 : .60) : .38
    const orbitR = live ? (11.5 + 3.0 * (1 - age) * f.motion) * f.unit : 0
    drawStar4Pt(f, node.x, node.y, starR, live ? '#eef3ff' : mode, starOpacity, live, orbitR)
    obstacles.push({ x: node.x, y: node.y, w: 12 * f.unit, h: 12 * f.unit })

    // Fade history labels earlier than star dots (Verci-style persistent star chart)
    const wordAge = visibleNodes.length - 1 - idx
    const labelOpacity = live ? 1 : wordAge<2 ? .72 : wordAge<4 ? .30 : .10
    if (labelOpacity <= .12) return

    const fontSize = size * (live ? 1.10 : wordAge<2 ? .84 : .68)
    const maxW = visibleNodes.length === 1 ? f.lane * .80 : Math.max(68 * f.unit, rx * .46)
    const w = Math.min(maxW, f.atlas.width(node.token.text, fontSize, live ? f.heavy : f.medium))
    const h = fontSize * 1.15
    const prefSign = node.y < f.y ? -1 : 1
    const dyPref = prefSign * (h * .62 + 6 * f.unit)
    const candidates: LabelCandidate[] = [
      { dx: 0, dy: dyPref, penalty: 0 },
      { dx: 0, dy: -dyPref, penalty: 4 },
      { dx: w * .38 + 8 * f.unit, dy: 0, penalty: 6 },
      { dx: -(w * .38 + 8 * f.unit), dy: 0, penalty: 6 },
      { dx: w * .28, dy: dyPref, penalty: 8 },
      { dx: -w * .28, dy: dyPref, penalty: 8 },
    ]
    labelRequests.push({
      id: `con:${idx}`,
      anchorX: node.x,
      anchorY: node.y,
      w,
      h,
      priority: live ? 3 : cueAge === 0 ? 1.2 - idx * .02 : .35 - idx * .02,
      candidates,
      allowShrink: !live,
    })
    labelMeta.push({ node, live, seen, cueAge, fontSize, maxW })
  })

  const bounds: Rect = { x: 0, y: f.y, w: f.lane * .94, h: f.h * .70 }
  const placed = placeLabels(labelRequests, obstacles, bounds, 5 * f.unit)
  labelMeta.forEach((m, idx) => {
    const pos = placed[idx]
    if (!pos || !pos.visible) return
    const age = visibleNodes.length-1-visibleNodes.indexOf(m.node)
    const opacity = m.live ? 1 : age<2 ? .72 : .30
    nodeText(f, m.node.token, pos.x, pos.y, m.fontSize * pos.scale, m.maxW * pos.scale, m.live, opacity)
  })
}

export function mapJourney(f: Frame) {
  const { p, cue } = f
  p.root.rotation.set(0, 0, 0)
  p.root.position.set(0, 0, 0)
  const width = f.lane * .96
  const size = Math.min(f.em(42), f.h * .075)
  const pad = 24 * f.unit
  const rows = f.page(cue, f.rows(cue, size, width - pad * 2, f.heavy), 2)
  // Reserve two caption lines even when only one is revealed/measured. The
  // cartographic viewport must not jump when a new cue wraps differently.
  const captionH = size * 2.24 + 36 * f.unit
  const height = Math.min(f.h * .57, 375 * f.unit)
  const mapH = Math.max(height - captionH, height * .48)
  const fullH = mapH + captionH
  const bottom = f.y - fullH * .5
  const mapY = bottom + captionH + mapH * .5
  const clip = [bottom + 1, f.y + fullH * .5 - 1] as const
  // A unified navigational plate, rather than a floating lyric and abstract line.
  p.card(0, f.y - 6 * f.unit, width + 7, fullH + 8, '#080e18', { opacity: .26, radius: 23 * f.unit })
  p.card(0, f.y, width, fullH, '#1e2530', { radius: 20 * f.unit, accent: '#596778', border: .8, fill: 1 })
  drawCity(f, 0, mapY, width - 3, mapH, journeyProgress(f.cues, cue, f.time), false, { clip },
    true, (cue.index + 1) / f.cues.length)
  const label = `${frameWorld(f).plan.manifest.name.toUpperCase()}  /  FICTIONAL WORLD`
  f.word(label, -width * .5 + pad + 112 * f.unit, bottom + 16 * f.unit,
    10 * f.unit, '#a0adbd', {}, f.regular, 224 * f.unit)
  rows.forEach((row, i) => {
    const x = -width * .5 + pad + row.width * .5
    const y = bottom + captionH - size * .63 - 7 * f.unit - i * size * 1.12
    if (cue.rtl || cue.mixed || !cue.timed) {
      const run = f.atlas.get(row.text, size, f.heavy, f.dpr)
      p.glyph(run, cue.rtl ? width * .5 - pad - row.width * .5 : x, y, '#f5f7fc', { clip })
    } else drawRowWords(f, cue, row, x, y, size, f.heavy, 0, f.y, 0, clip, 1, '#f5f7fc', 0, 0)
  })
}
