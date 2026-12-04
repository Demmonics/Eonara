import { PerspectiveCamera, Scene } from 'three'
import { cueTravel, drawCity } from './motion/cartography'
import { Frame } from './motion/frame'
import { interfaceMotion } from './motion/interfaceMotion'
import { mapAttachmentKind, type MapAttachmentKind } from './motion/interfaceStyles'
import { Painter, type GlyphPaint } from './motion/painter'
import { TextAtlas, type Face } from './motion/text'
import { buildTimeline, clamp, displayCue, mix, settle, smooth, type Cue, type Token } from './motion/timeline'
import type { LyricLine, MotionOptions } from './motion/types'

const speakerSides = new WeakMap<readonly Cue[], readonly boolean[]>()
function speakerSide(cues: readonly Cue[], index: number): boolean {
  const cached = speakerSides.get(cues)
  if (cached) return cached[index] ?? false
  const sides: boolean[] = []
  let outgoing = false
  let turnIndex = 0
  let runLen = 0
  for (let i = 0; i < cues.length; i++) {
    if (i === 0) {
      outgoing = false
      runLen = 1
      sides.push(outgoing)
      continue
    }
    const prev = cues[i - 1]
    const curr = cues[i]
    const gap = curr.startMs - prev.endMs
    const targetRun = turnIndex === 0 ? 1 : 2
    if (gap > 1600 || runLen >= targetRun) {
      outgoing = !outgoing
      turnIndex++
      runLen = 1
    } else {
      runLen++
    }
    sides.push(outgoing)
  }
  speakerSides.set(cues, sides)
  return sides[index] ?? false
}

function rotPoint(px: number, py: number, cx: number, cy: number, angle: number): readonly [number, number] {
  if (!angle) return [px, py]
  const ca = Math.cos(angle), sa = Math.sin(angle)
  const dx = px - cx, dy = py - cy
  return [cx + dx * ca - dy * sa, cy + dx * sa + dy * ca]
}

function drawBaselineRowWords(
  f: Frame,
  cue: Cue,
  row: ReturnType<Frame['rows']>[number],
  tx: number,
  yy: number,
  size: number,
  face: Face,
  pivotX: number,
  pivotY: number,
  angle: number,
  clip: readonly [number, number],
  activeFade: number,
  color: string,
  rowBlurY: number,
  activeRowSoft: number,
) {
  const { p } = f
  const rowLeft = tx - row.width * .5
  const pieces: { text: string; from: number; to: number; tok?: Token }[] = []

  let cursor = row.from
  for (const tok of cue.tokens) {
    if (tok.to <= row.from || tok.from >= row.to) continue
    const a = clamp(tok.from, row.from, row.to)
    let b = clamp(tok.to, row.from, row.to)
    while (b < row.to && !/\s/.test(row.text[b - row.from]) && (!cue.tokens.some(nt => nt !== tok && nt.from <= b && nt.to > b))) {
      b++
    }
    if (a > cursor) {
      const gapStr = row.text.slice(cursor - row.from, a - row.from)
      if (gapStr.trim()) {
        pieces.push({ text: gapStr, from: cursor, to: a, tok: pieces.at(-1)?.tok })
      }
    }
    if (b > a) {
      pieces.push({ text: row.text.slice(a - row.from, b - row.from), from: a, to: b, tok })
    }
    cursor = Math.max(cursor, b)
  }
  if (cursor < row.to) {
    const rest = row.text.slice(cursor - row.from, row.to - row.from)
    if (rest.trim()) pieces.push({ text: rest, from: cursor, to: row.to, tok: pieces.at(-1)?.tok })
  }

  if (!pieces.length) {
    const run = f.atlas.get(row.text, size, face, f.dpr)
    const [rx, ry] = rotPoint(tx, yy, pivotX, pivotY, angle)
    p.glyph(run, rx, ry, color, { opacity: activeFade, clip, angle, softness: activeRowSoft, blurY: rowBlurY })
    return
  }

  for (const piece of pieces) {
    const tok = piece.tok
    if (tok && f.time < tok.startMs) continue
    const trimmed = piece.text.trim()
    if (!trimmed) continue
    const leadSpaces = piece.text.indexOf(trimmed)
    const charOffset = (piece.from - row.from) + Math.max(0, leadSpaces)
    const prefixW = charOffset > 0 ? f.atlas.width(row.text.slice(0, charOffset), size, face) : 0
    const wordRun = f.atlas.get(trimmed, size, face, f.dpr)
    const tokArrive = f.quiet || !tok ? 1 : settle(f.advance(145, tok.startMs))
    const wordLift = f.quiet ? 0 : -(1 - tokArrive) * f.motion * size * .28
    const wordScale = f.quiet ? 1 : mix(.93, 1, tokArrive)
    const baseWx = rowLeft + prefixW + wordRun.advance * .5
    const baseWy = yy + wordLift
    const [wx, wy] = rotPoint(baseWx, baseWy, pivotX, pivotY, angle)
    p.glyph(wordRun, wx, wy, color, {
      opacity: activeFade * (f.quiet ? 1 : mix(.18, 1, tokArrive)),
      scale: wordScale,
      clip,
      angle,
      softness: Math.max(activeRowSoft, f.quiet || f.low ? 0 : (1 - tokArrive) * .24),
      blurY: rowBlurY,
    })
  }
}

function drawBaselineMapCard(
  f: Frame,
  kind: MapAttachmentKind,
  cue: Cue,
  rows: ReturnType<Frame['rows']>,
  width: number,
  height: number,
  mapH: number,
  x: number,
  py: number,
  padX: number,
  size: number,
  subSize: number,
  angle: number,
  fade: number,
  pulse: number,
  sweepBlur: number,
  activeRowSoft: number,
  clip: readonly [number, number],
  active: boolean,
) {
  const { p } = f
  const radius = Math.min(height * .24, 15 * f.unit + 2)
  const cardTop = py + height * .5
  const cardBot = py - height * .5
  const paneCenterY = cardTop - mapH * .5
  const capH = height - mapH
  const capCenterY = cardBot + capH * .5
  const innerClip: readonly [number, number] = [Math.max(clip[0], cardBot + 2 * f.unit), Math.min(clip[1], cardTop - 2 * f.unit)]
  const paneClip: readonly [number, number] = [Math.max(clip[0], cardTop - mapH + 1), Math.min(clip[1], cardTop - 1)]

  const [sx, sy] = rotPoint(x, py - 5 * f.unit, x, py, angle)
  p.card(sx, sy, width + 6 * f.unit, height + 5 * f.unit, '#080b14', {
    opacity: fade * .26, clip, angle, radius: radius + 2, blurY: sweepBlur,
  })
  const rimAccent = active ? (pulse > .08 ? '#dbe6fa' : '#4a556e') : '#384158'
  const rimBorder = active ? mix(.9, 2.0, pulse * f.motion) : .75
  p.card(x, py, width, height, '#1e222d', {
    opacity: fade, clip, angle, accent: rimAccent, border: rimBorder, radius, sheen: .42, fill: .97, blurY: sweepBlur,
  })
  if (active && pulse > .04 && f.motion > 0) {
    p.card(x, py, width + 3 * f.unit, height + 3 * f.unit, '#000000', {
      opacity: fade * pulse * .65, clip, angle, accent: '#e8effc', border: 1.5, fill: 0, radius: radius + 1.5,
    })
  }
  if (paneClip[1] > paneClip[0] + 4) {
    const [mpx, mpy] = rotPoint(x, paneCenterY, x, py, angle)
    const progress = active ? cueTravel(cue, f.time) : 1
    drawCity(f, mpx, mpy, width - 3 * f.unit, mapH - 2 * f.unit, progress, true,
      { opacity: fade, clip, angle, blurY: sweepBlur }, kind === 'radar', 1, cue.startMs)
  }

  const [dLeftX, dLeftY] = rotPoint(x - width * .49, cardTop - mapH, x, py, angle)
  const [dRightX, dRightY] = rotPoint(x + width * .49, cardTop - mapH, x, py, angle)
  p.path([[dLeftX, dLeftY], [dRightX, dRightY]], '#3a4152', 1.0, { clip: innerClip, opacity: fade * .75 })

  const topRowY = capCenterY + capH * .5 - padX * .48 - size * .48
  rows.forEach((row, rIdx) => {
    const yy = topRowY - rIdx * size * 1.18
    const tx = x + (row.width - width) / 2 + padX
    if (!active) {
      const run = f.atlas.get(row.text, size, f.heavy, f.dpr)
      const [rx, ry] = rotPoint(tx, yy, x, py, angle)
      p.glyph(run, rx, ry, '#f2f5fb', { opacity: fade * .92, clip: innerClip, angle, softness: activeRowSoft, blurY: sweepBlur })
    } else {
      drawBaselineRowWords(f, cue, row, tx, yy, size, f.heavy, x, py, angle, innerClip, fade, '#f6f8fd', sweepBlur, activeRowSoft)
    }
  })

  const subText = kind === 'radar' ? 'Crescent Bay Ave' : 'Blue Harbor District'
  const subRun = f.atlas.get(subText, subSize, f.regular, f.dpr)
  const [subX, subY] = rotPoint(x + (subRun.advance - width) / 2 + padX, cardBot + subSize * .85 + 6 * f.unit, x, py, angle)
  p.glyph(subRun, subX, subY, '#98a2b7', { opacity: fade * .84, clip: innerClip, angle, blurY: sweepBlur })
}

function threadBaseline(f: Frame) {
  const { p } = f
  p.root.rotation.set(0, 0, 0)
  p.root.position.set(0, 0, 0)

  const size = Math.min(f.em(27), f.h * .080)
  const subSize = Math.max(10 * f.unit, size * .64)
  const left = -f.lane * .40, right = f.lane * .44
  const padX = 16 * f.unit, padY = 11 * f.unit
  const withinGroupGap = Math.max(size * .34, 8 * f.unit)
  const betweenGroupGap = Math.max(size * .76, 19 * f.unit)
  const limit = Math.min(f.lane * .70, 450 * f.unit * Math.max(1, f.scale * .82))
  const impulse = interfaceMotion(f.time - f.cue.startMs, f.speed, f.quiet)
  const enter = clamp(impulse.primary)
  const history = impulse.history
  const hist = mix(Math.min(Math.max(0, f.cue.index - 1), 3), Math.min(f.cue.index, 3), history)
  const attachmentBias = (cue?: Cue) => cue && mapAttachmentKind(cue, f.cues, f.w, f.overlay)
    ? Math.min(f.h * .085, 52 * f.unit) : 0
  const tallBias = mix(attachmentBias(f.previous ?? f.cue), attachmentBias(f.cue), history)
  const ly = f.y - Math.min(hist * 18 * f.unit, f.h * .115) - tallBias
  const clip = [f.y - f.h * .30, f.y + f.h * .38] as const

  const entries: {
    cue: Cue
    rows: ReturnType<Frame['rows']>
    mapKind?: MapAttachmentKind
    mapH: number
    textSize: number
    width: number
    height: number
    outgoing: boolean
    x: number
    y: number
    i: number
  }[] = []

  let accum = 0
  for (let i = 0; i < Math.min(f.cue.index + 1, 5); i++) {
    const cue = f.cues[f.cue.index - i]
    const mapKind = mapAttachmentKind(cue, f.cues, f.w, f.overlay)
    const textSize = mapKind ? size * 1.18 : size
    const allRows = f.rows(cue, textSize, limit - 2 * padX, mapKind ? f.heavy : f.regular, 'message-thread')
    const rows = f.page(cue, allRows, 3)
    const reservedRows = Math.min(3, allRows.length)
    let width: number
    let height: number
    let mapH = 0
    if (mapKind) {
      width = Math.min(limit, Math.max(255 * f.unit, limit * .84, ...allRows.map(row => row.width + padX * 2)))
      mapH = Math.round(width * .50)
      height = mapH + reservedRows * textSize * 1.18 + subSize * 1.35 + padY * 1.85
    } else {
      width = Math.max(66 * f.unit, ...allRows.map(row => row.width + padX * 2))
      height = reservedRows * size * 1.22 + padY * 2
    }
    const outgoing = speakerSide(f.cues, cue.index)
    if (i > 0) {
      const prevSameSide = entries[i - 1].outgoing === outgoing && !entries[i - 1].mapKind && !mapKind
      accum += prevSameSide ? withinGroupGap : betweenGroupGap
    }
    const x = outgoing ? right - width / 2 : left + width / 2
    const y = ly + accum + height / 2
    entries.push({ cue, rows, mapKind, mapH, textSize, width, height, outgoing, x, y, i })
    accum += height
  }

  const nextGap = entries[1]
    ? (entries[1].outgoing === entries[0].outgoing && !entries[0].mapKind && !entries[1].mapKind ? withinGroupGap : betweenGroupGap)
    : betweenGroupGap
  const shiftDist = (entries[0]?.height ?? 0) + nextGap
  const delta = (1 - history) * shiftDist
  const velocity = shiftDist * impulse.historyVelocity + Math.abs(impulse.velocity) * 24 * f.unit
  const sweepBlur = f.quiet || f.low ? 0 : clamp(velocity * 14 / size) * f.motion * .65
  const outlinePulse = impulse.rim
  const turnResidual = impulse.turn

  for (let j = entries.length - 1; j >= 0; j--) {
    const { cue, rows, mapKind, mapH, textSize, width: settledWidth, height, outgoing, x: settledX, y, i } = entries[j]
    const growing = i === 0 && cue.timed && !cue.rtl && !cue.mixed && impulse.width < 1
    const revealedTo = growing ? Math.max(0, ...cue.tokens.filter(t => t.startMs <= f.time).map(t => t.to)) : 0
    const contentWidth = growing
      ? Math.max(0, ...rows.map(row => f.atlas.width(row.text.slice(0, Math.max(0, revealedTo - row.from)), textSize, mapKind ? f.heavy : f.regular) + padX * 2))
      : 0
    const width = growing
      ? Math.min(settledWidth, Math.max(contentWidth, settledWidth * (1 - .43 * (1 - impulse.width) * Math.min(1, f.motion))))
      : settledWidth
    const x = settledX + (outgoing ? 1 : -1) * (settledWidth - width) * .5
    const angle = i === 0 && !f.quiet ? turnResidual * f.motion * (outgoing ? -.11 : .11) : 0
    const rotationClearance = i === 0
      ? Math.max(0, (Math.abs(Math.sin(angle)) * width + (Math.cos(angle) - 1) * height) / 2)
      : 0
    const localLanding = i === 0 ? (1 - impulse.primary) * Math.min(height * .17 + 14 * f.unit, nextGap * .75) * f.motion : 0
    const py = y - delta - rotationClearance - localLanding
    const clipFade = i === 0 ? 1 : smooth((clip[1] - (py - height * .5)) / (size * 2.2))
    const ageFade = i >= 3 ? mix(.82, .48, clamp(i - 3)) : 1
    const baseFade = i === 0 ? mix(.45, 1, enter) : (i === 4 ? (1 - enter) * .45 : ageFade)
    const fade = clamp(baseFade * clipFade)
    if (fade <= .01) continue

    const activeRowSoft = i === 0 && !f.quiet && !f.low ? (1 - enter) * .45 : 0
    if (mapKind) {
      drawBaselineMapCard(
        f, mapKind, cue, rows, width, height, mapH, x, py, padX, textSize, subSize,
        angle, fade, i === 0 ? outlinePulse : 0, sweepBlur, activeRowSoft, clip, i === 0,
      )
      continue
    }

    const color = outgoing ? '#1d69ee' : '#262934'
    const baseAccent = outgoing ? '#3b82f6' : '#3d4252'
    const r = Math.min(height * .46, 15 * f.unit + 2)
    const hasTail = i === 0 || (entries[i - 1].outgoing !== outgoing || !!entries[i - 1].mapKind)
    const bubble: GlyphPaint = { opacity: fade, clip, angle, blurY: sweepBlur }

    const [sx, sy] = rotPoint(x, py - 4 * f.unit, x, py, angle)
    p.card(sx, sy, width + 5 * f.unit, height + 4 * f.unit, '#0b0d17', { ...bubble, opacity: fade * .22, radius: r + 2 })
    if (i === 0 && outlinePulse > .04 && f.motion > 0) {
      p.card(x, py, width + 3.6 * f.unit, height + 3.6 * f.unit, '#000000', {
        opacity: fade * outlinePulse * .54, clip, angle, accent: outgoing ? '#dcebff' : '#d5dce8',
        border: 1.35, fill: 0, radius: r + 1.8, blurY: sweepBlur,
      })
    }
    p.card(x, py, width, height, color, {
      ...bubble, accent: baseAccent, border: hasTail ? .18 : .45, radius: r, sheen: .42, fill: outgoing ? .98 : .95,
    })
    if (hasTail) {
      const tailW = Math.min(34, 21 * f.unit)
      const tailH = Math.min(34, 19 * f.unit)
      const [txTail, tyTail] = rotPoint(
        x + (outgoing ? 1 : -1) * (width * .5 + tailW * .04),
        py - height * .5 + tailH * .32,
        x, py, angle,
      )
      p.card(txTail, tyTail, tailW, tailH, color, {
        ...bubble, accent: baseAccent, border: 0, fill: outgoing ? .99 : .96, sheen: .12, tail: outgoing ? 1 : -1,
      })
    }

    rows.forEach((row, rIdx) => {
      const baseTx = cue.rtl
        ? x + (width - row.width) / 2 - padX
        : x + (row.width - width) / 2 + padX
      const baseYy = py + (rows.length / 2 - rIdx - .5) * size * 1.22 + size * .045

      if (i > 0 || !cue.timed || cue.rtl || cue.mixed) {
        const run = f.atlas.get(row.text, size, f.regular, f.dpr)
        const [tx, yy] = rotPoint(baseTx, baseYy, x, py, angle)
        p.glyph(run, tx, yy, '#f5f6fb', {
          opacity: fade * (i === 0 ? 1 : .92), clip, angle, softness: activeRowSoft, blurY: sweepBlur,
        })
        return
      }
      drawBaselineRowWords(f, cue, row, baseTx, baseYy, size, f.regular, x, py, angle, clip, fade, '#f7f8fc', sweepBlur, activeRowSoft)
    })
  }
}

export class BaselineEchoesScene {
  readonly scene = new Scene()
  readonly camera = new PerspectiveCamera(36, 1, .5, 5000)
  private p = new Painter()
  private atlas = new TextAtlas()
  private source?: readonly LyricLine[]
  private cues: Cue[] = []
  private width = 0
  private height = 0

  constructor() {
    this.scene.add(this.p.root)
  }

  sample(lines: readonly LyricLine[], timeMs: number, options: MotionOptions): boolean {
    this.p.begin()
    this.p.root.rotation.set(0, 0, 0)
    this.p.root.position.set(0, 0, 0)
    if (lines !== this.source) {
      this.source = lines
      this.cues = buildTimeline(lines)
    }
    let drew = false
    try {
      const cue = displayCue(this.cues, timeMs)
      if (!cue || options.width < 2 || options.height < 2) return false
      if (this.width !== options.width || this.height !== options.height) {
        this.width = options.width
        this.height = options.height
        this.camera.aspect = this.width / this.height
        this.camera.position.z = this.height / (2 * Math.tan(Math.PI / 10))
        this.camera.far = Math.max(5000, this.camera.position.z * 3)
        this.camera.updateProjectionMatrix()
      }
      threadBaseline(new Frame(this.p, this.atlas, options, this.cues, cue, timeMs, 'message-thread'))
      if (timeMs >= cue.endMs) this.p.fade(1 - .28 * smooth((timeMs - cue.endMs) / 260))
      drew = true
    } finally {
      this.p.finish()
      this.atlas.finish()
    }
    return drew
  }

  dispose() {
    this.scene.clear()
    this.p.dispose()
    this.atlas.dispose()
  }
}
