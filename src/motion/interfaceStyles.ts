import { Frame, lift } from './frame'
import { mono, type Face } from './text'
import { clamp, mix, settle, smooth, type Cue, type Token } from './timeline'
import type { GlyphPaint } from './painter'
import { cueTravel, drawCity } from './cartography'
import { cardImpulse } from './impulse'
import {
  defaultEchoesParams,
  echoesColors,
  echoesMotion,
  resolveEchoesParams,
  type EchoesConversationPattern,
  type EchoesMapAttachmentMode,
  type EchoesPalette,
  type EchoesParams,
} from './echoesConfig'
import { notificationVariant, paymentVariant } from './interfaceVariants'
import { resolveVariant } from './sceneVariants'
import { echoesBubble, echoesEvents, echoesHistory, echoesOutline, echoesShutter, echoesWord } from './echoesEvents'

const speakerSides = new WeakMap<readonly Cue[], Map<EchoesConversationPattern, readonly boolean[]>>()
function speakerSide(
  cues: readonly Cue[],
  index: number,
  pattern: EchoesConversationPattern = 'rapid-alternating',
): boolean {
  let byPattern = speakerSides.get(cues)
  if (!byPattern) {
    byPattern = new Map()
    speakerSides.set(cues, byPattern)
  }
  const cached = byPattern.get(pattern)
  if (cached) return cached[index] ?? false

  const sides: boolean[] = []
  if (pattern === 'rapid-alternating') {
    for (let i = 0; i < cues.length; i++) sides.push(i % 2 === 1)
  } else if (pattern === 'single-speaker') {
    for (let i = 0; i < cues.length; i++) sides.push(true)
  } else if (pattern === 'auto') {
    let outgoing = false
    let runLen = 0
    for (let i = 0; i < cues.length; i++) {
      if (i === 0) {
        outgoing = false
        runLen = 1
      } else {
        const prev = cues[i - 1]
        const curr = cues[i]
        const gap = curr.startMs - prev.endMs
        const continuesThought = gap <= 900 && !/[.!?…]$/.test(prev.text.trim())
        if (!continuesThought || runLen >= 2) {
          outgoing = !outgoing
          runLen = 1
        } else {
          runLen++
        }
      }
      sides.push(outgoing)
    }
  } else {
    // 'grouped'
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
  }
  byPattern.set(pattern, sides)
  return sides[index] ?? false
}

function rotPoint(px: number, py: number, cx: number, cy: number, angle: number): readonly [number, number] {
  if (!angle) return [px, py]
  const ca = Math.cos(angle), sa = Math.sin(angle)
  const dx = px - cx, dy = py - cy
  return [cx + dx * ca - dy * sa, cy + dx * sa + dy * ca]
}

export type MapAttachmentKind = 'route' | 'radar'

/**
 * Determine whether a message-thread cue carries an optional procedural map card.
 * Triggered on spatial/navigation phrases in multi-cue non-overlay playback (e.g. Demo cues 0 and 4).
 */
export function mapAttachmentKind(
  cue: Cue,
  cues: readonly Cue[],
  w: number,
  overlay: boolean,
  mode: EchoesMapAttachmentMode = 'contextual',
): MapAttachmentKind | undefined {
  if (overlay || mode === 'off' || w < 420 || cue.rtl || cue.mixed) return undefined
  const minCues = mode === 'frequent' ? 3 : 4
  if (cues.length < minCues) return undefined
  const t = cue.text.toLowerCase()
  if (/\b(trace a line|beacon|radar|signal|echo)\b/u.test(t)) return 'radar'
  if (/\b(blue hours|harbor district|crescent bay|route|road|street|journey|home|raaste|rasta|safar|ghar)\b/u.test(t)
    || /रास्त|सफ़र|सफर|घर|道|帰/u.test(t)) return 'route'
  if (mode === 'frequent') {
    const richMatch = /\b(city|streetlights?|avenue|corner|harbor|sky|moon|walk|stairs|drive|map|way|door|clock|morning)\b/u.test(t)
    if (!richMatch) return undefined
    const prev = cue.index > 0 ? cues[cue.index - 1] : undefined
    if (prev && mapAttachmentKind(prev, cues, w, overlay, mode)) return undefined
    return cue.index % 2 === 0 ? 'route' : 'radar'
  }
  return undefined
}

export function drawRowWords(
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
    // Attach trailing punctuation adjacent to the token before the next space/token
    while (b < row.to && !/\s/.test(row.text[b - row.from]) && (!cue.tokens.some(nt => nt !== tok && nt.from <= b && nt.to > b))) {
      b++
    }
    if (a > cursor) {
      const gapStr = row.text.slice(cursor - row.from, a - row.from)
      if (gapStr.trim()) {
        const prevTok = pieces.at(-1)?.tok
        pieces.push({ text: gapStr, from: cursor, to: a, tok: prevTok })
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

function drawEchoesRowWords(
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
  cfg: EchoesParams = defaultEchoesParams,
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
        const prevTok = pieces.at(-1)?.tok
        pieces.push({ text: gapStr, from: cursor, to: a, tok: prevTok })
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
    const word = echoesWord(tok ? (f.time - tok.startMs) * f.speed : 1e9, cfg, f.quiet)
    const wordOpacity = word.opacity
    const wordDrop = word.yEm * f.motion * size
    const wordScale = mix(1, word.scale, Math.min(1, f.motion))
    const baseWx = rowLeft + prefixW + wordRun.advance * .5
    const baseWy = yy + wordDrop
    const [wx, wy] = rotPoint(baseWx, baseWy, pivotX, pivotY, angle)
    const wordBlur = f.quiet || f.low ? 0 : rowBlurY
    const entrySoft = f.quiet || f.low ? 0 : word.softness
    const shutter = echoesShutter(f.motionBlur,cfg) * f.motion
    const age = tok ? (f.time-tok.startMs)*f.speed : 1e9
    const before = echoesWord(age-f.speed,cfg,f.quiet)
    const after = echoesWord(age+f.speed,cfg,f.quiet)
    p.glyph(wordRun, wx, wy, color, {
      opacity: activeFade * wordOpacity,
      scale: wordScale,
      clip,
      angle,
      softness: Math.max(activeRowSoft, entrySoft),
      blurY: wordBlur,
      blur: [0,(after.yEm-before.yEm)*.5*size*f.motion*shutter],
      blurGrowth: (after.scale-before.scale)*.5/Math.max(.2,wordScale)*shutter,
    })
  }
}

function drawCompletionOutline(
  p: Frame['p'],
  x: number,
  py: number,
  width: number,
  drawH: number,
  radius: number,
  angle: number,
  clip: readonly [number, number],
  sweepBlur: number,
  fade: number,
  compAge: number,
  sizeRatio: number,
  ringColor: string,
  cfg: EchoesParams,
  motion: number,
  tailSide = 0,
  tailW = 0,
  tailH = 0,
) {
  if (compAge < 0 || !cfg.arrivalOutlineEnabled || motion <= 0 || cfg.outlineIntensity <= 0) return
  const echo = echoesOutline(compAge, cfg)
  const outExpand = echo.expansion * sizeRatio
  const outAlpha = fade * echo.opacity * motion
  if (outAlpha <= 0) return
  const margin = tailSide ? Math.max(tailW, tailH) * .65 : 0
  p.card(x, py, width + (outExpand + margin) * 2, drawH + (outExpand + margin) * 2, ringColor, {
    opacity: outAlpha,
    clip,
    angle,
    accent: ringColor,
    border: cfg.outlineStrokePx * sizeRatio * cfg.outlineIntensity,
    fill: 0,
    radius: tailSide ? radius : radius + outExpand,
    contour: tailSide ? [tailSide, tailW, tailH, outExpand, width + 3, drawH + 3] : undefined,
    blurY: sweepBlur * .45,
  })
}

function drawMapAttachmentCard(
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
  sizeRatio: number,
  angle: number,
  fade: number,
  pulse: number,
  compAge: number,
  sweepBlur: number,
  activeRowSoft: number,
  clip: readonly [number, number],
  active: boolean,
  captionFace: Face,
  subFace: Face,
  cfg: EchoesParams,
  pal: EchoesPalette,
) {
  const { p } = f
  const radius = Math.min(height * .24, 20 * sizeRatio + 2)
  const cardTop = py + height * .5
  const cardBot = py - height * .5
  const paneCenterY = cardTop - mapH * .5
  const capH = height - mapH
  const capCenterY = cardBot + capH * .5
  // Card-local geometry already bounds map/caption ink. World-space inner clips
  // would cut them off when the shared birth transform scales/translates them.
  const innerClip = clip
  const paneClip = clip
  const fillMult = clamp(cfg.bubbleOpacity, .6, 1)
  const hiMult = clamp(cfg.highlightIntensity, 0, 1.2)

  // Drop shadow + expanding completion outline + rounded dark container harmonized with album palette
  const [sx, sy] = rotPoint(x, py - 5 * f.unit, x, py, angle)
  p.card(sx, sy, width + 6 * f.unit, height + 5 * f.unit, '#080b14', {
    opacity: fade * .26, clip, angle, radius: radius + 2, blurY: sweepBlur,
  })
  drawCompletionOutline(p, x, py, width, height, radius, angle, clip, sweepBlur, fade, compAge, sizeRatio, pal.mapCardRim, cfg, f.motion)

  const rimAccent = active ? (pulse > .08 ? pal.mapCardRim : pal.mapCardAccent) : pal.mapCardAccent
  const rimBorder = (active ? mix(.85, 1.45, pulse * f.motion) : .72) + hiMult * .24
  p.card(x, py, width, height, pal.mapCardBg, {
    opacity: fade, clip, angle, accent: rimAccent, border: rimBorder, radius,
    sheen: .38 + hiMult * .28, fill: .97 * fillMult, blurY: sweepBlur,
  })

  // One GPU cartographic surface: base, route and pins share the rotated clip.
  if (paneClip[1] > paneClip[0] + 4) {
    const [mpx, mpy] = rotPoint(x, paneCenterY, x, py, angle)
    const progress = active ? cueTravel(cue, f.time) : 1
    drawCity(f, mpx, mpy, width - 3 * f.unit, mapH - 2 * f.unit, progress, true,
      { opacity: fade, clip, angle, blurY: sweepBlur }, kind === 'radar', 1, cue.startMs)
  }

  // Divider & matte charcoal footer with progressive lyric caption + invented district subtitle
  const [dLeftX, dLeftY] = rotPoint(x - width * .49, cardTop - mapH, x, py, angle)
  const [dRightX, dRightY] = rotPoint(x + width * .49, cardTop - mapH, x, py, angle)
  p.path([[dLeftX, dLeftY], [dRightX, dRightY]], pal.mapCardAccent, 1.0, { clip: innerClip, opacity: fade * .72 })

  const topRowY = capCenterY + capH * .5 - padX * .48 - size * .48
  rows.forEach((row, rIdx) => {
    const yy = topRowY - rIdx * size * 1.18
    const tx = x + (row.width - width) / 2 + padX
    if (!active || !cue.timed || cue.rtl || cue.mixed) {
      const run = f.atlas.get(row.text, size, captionFace, f.dpr)
      const [rx, ry] = rotPoint(tx, yy, x, py, angle)
      p.glyph(run, rx, ry, pal.incomingInk, { opacity: fade * .95, clip: innerClip, angle, softness: activeRowSoft, blurY: sweepBlur })
    } else {
      drawEchoesRowWords(f, cue, row, tx, yy, size, captionFace, x, py, angle, innerClip, fade, pal.incomingInk, sweepBlur, activeRowSoft, cfg)
    }
  })

  const subText = kind === 'radar' ? 'Crescent Bay Ave' : 'Blue Harbor District'
  const subRun = f.atlas.get(subText, subSize, subFace, f.dpr)
  const [subX, subY] = rotPoint(x + (subRun.advance - width) / 2 + padX, cardBot + subSize * .85 + 6 * f.unit, x, py, angle)
  p.glyph(subRun, subX, subY, '#a6b1c8', { opacity: fade * .86, clip: innerClip, angle, blurY: sweepBlur })
}

function echoesTimestampLabel(f: Frame, cfg: EchoesParams): string | undefined {
  if (cfg.timestampMode === 'off') return undefined
  if (cfg.timestampMode === 'custom') return cfg.timestampHeader || 'Today'
  if (cfg.timestampMode === 'playback') {
    const totalSec = Math.floor(Math.max(0, f.time) / 1000)
    const mm = String(Math.floor(totalSec / 60)).padStart(2, '0')
    const ss = String(totalSec % 60).padStart(2, '0')
    return `${mm}:${ss}`
  }
  const now = new Date()
  const hh = String(now.getHours()).padStart(2, '0')
  const mm = String(now.getMinutes()).padStart(2, '0')
  return `Today ${hh}:${mm}`
}

export function thread(f: Frame) {
  // A later authoritative first word does not produce an empty pre-roll card.
  let visible = f.cue.index
  while (visible >= 0 && echoesEvents(f.cues[visible]).birthMs > f.time) visible--
  if (visible < 0) return
  if (visible !== f.cue.index) f = new Frame(f.p, f.atlas, f.options, f.cues, f.cues[visible], f.time, 'message-thread')
  const { p } = f
  p.root.rotation.set(0, 0, 0)
  p.root.position.set(0, 0, 0)

  const cfg = resolveEchoesParams(f.options.echoes)
  const pal = echoesColors(f.options, cfg)
  const scaleMod = Math.max(.65, Math.min(1.6, f.scale))
  // Viewport-aware text sizing: keeps desktop balanced and lifts readability in narrow split panes without altering >=760px geometry bounds
  const narrowBoost = f.w < 680 ? clamp(720 / Math.max(360, f.w), 1, 1.46) : 1
  const rawBase = Math.min(f.em(22.5) * narrowBoost, 26.8 * scaleMod, f.h * .066)
  const size = rawBase * clamp(cfg.fontSizeScale, .80, 1.40)
  const sizeRatio = size / 22.5
  const subSize = Math.max(10.5 * sizeRatio, size * .64)

  // Medium UI weight respects explicit fontWeight overrides and global weight dial while remaining readable
  const bubbleFace: Face = f.options.fontWeight !== undefined
    ? f.medium
    : { css: f.medium.css, weight: Math.round(clamp(f.medium.weight + 70, 460, 740)) }
  const mapFace: Face = f.options.fontWeight !== undefined
    ? f.heavy
    : { css: f.heavy.css, weight: Math.round(clamp(f.heavy.weight + 45, 510, 780)) }

  // Compact centered conversation envelope (~28-49% desktop, responsive in narrow split panes)
  const rawEnv = 504 * sizeRatio * (cfg.envelopeWidthRatio / .45) * (f.overlay ? .92 : 1)
  const maxStageRatio = f.w < 680 ? .84 : .48
  const envW = clamp(rawEnv, Math.min(f.lane * .84, 330 * sizeRatio), Math.min(f.lane * .84, f.w * maxStageRatio))
  const left = -envW * .5, right = envW * .5
  const padX = Math.max(size * .76, cfg.bubblePaddingX * sizeRatio)
  const padY = Math.max(size * .42, cfg.bubblePaddingY * sizeRatio)
  const withinGroupGap = Math.max(size * cfg.withinGroupGapEm, f.em(27) * .31, 7.2 * sizeRatio)
  const betweenGroupGap = Math.max(size * cfg.betweenGroupGapEm, f.em(27) * .78, 19.5 * sizeRatio)
  const limit = Math.min(envW * .88, cfg.maxBubbleWidthPx * sizeRatio)

  const impulse = echoesMotion(f.time - echoesEvents(f.cue).birthMs, f.speed, f.quiet, cfg)
  const enter = clamp(impulse.arrival)
  const historyAt = (cue: Cue, t: number) =>
    echoesHistory((t - echoesEvents(cue).birthMs) * f.speed, cfg.historyShiftMs, f.quiet)
  const attachmentBias = (cue?: Cue) => cue && mapAttachmentKind(cue, f.cues, f.w, f.overlay, cfg.mapAttachments)
    ? Math.min(f.h * .085, 50 * f.unit) : 0
  const baselineAt = (t: number) => {
    let hist = 0
    for (let k = 1; k <= Math.min(f.cue.index, 3); k++) hist += historyAt(f.cues[k], t).progress
    let bias = attachmentBias(f.cue)
    for (let k = f.cue.index; k >= 0; k--) {
      const h = historyAt(f.cues[k], t)
      if (h.progress === 1) break
      bias -= (attachmentBias(f.cues[k]) - attachmentBias(f.cues[k - 1])) * (1 - h.progress)
    }
    return f.y - Math.min(hist * 32 * sizeRatio, f.h * .20) - bias
  }
  const ly = baselineAt(f.time)
  const clip = [f.y - f.h * .38, f.y + f.h * .47] as const

  const entries: {
    cue: Cue
    rows: ReturnType<Frame['rows']>
    reservedRows: number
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
  // One extra measurement owns the oldest visible card's true speaker gap.
  for (let i = 0; i < Math.min(f.cue.index + 1, 6); i++) {
    const cue = f.cues[f.cue.index - i]
    const mapKind = mapAttachmentKind(cue, f.cues, f.w, f.overlay, cfg.mapAttachments)
    const textSize = mapKind ? size * 1.12 : size
    const wrapW = mapKind ? Math.min(envW * .94, Math.max(245 * f.unit, limit)) - 2 * padX : limit - 2 * padX
    const activeFace = mapKind ? mapFace : bubbleFace
    const allRows = f.rows(cue, textSize, wrapW, activeFace, 'message-thread')
    const rows = f.page(cue, allRows, 3)
    const reservedRows = Math.min(3, allRows.length)
    let width: number
    let height: number
    let mapH = 0
    if (mapKind) {
      width = Math.min(envW * .94, Math.max(245 * f.unit, envW * .82, ...allRows.map(row => row.width + padX * 2)))
      mapH = Math.round(width * .48)
      height = mapH + reservedRows * textSize * 1.18 + subSize * 1.35 + padY * 1.85
    } else {
      width = Math.max(66 * f.unit, ...allRows.map(row => row.width + padX * 2))
      height = reservedRows * size * 1.22 + padY * 2
    }
    const outgoing = speakerSide(f.cues, cue.index, cfg.conversationPattern)
    if (i > 0) {
      const prevSameSide = entries[i - 1].outgoing === outgoing && !entries[i - 1].mapKind && !mapKind
      accum += prevSameSide ? withinGroupGap : betweenGroupGap
    }
    const x = outgoing ? right - width / 2 : left + width / 2
    const y = ly + accum + height / 2
    entries.push({ cue, rows, reservedRows, mapKind, mapH, textSize, width, height, outgoing, x, y, i })
    accum += height
  }

  const remainderAt = (i: number, t: number) => {
    let remainder = 0
    // Each still-moving cue retains its own finite displacement contribution.
    for (let k = 0; k < i; k++) {
      const e = entries[k], older = entries[k + 1]
      const gap = older && older.outgoing === e.outgoing && !e.mapKind && !older.mapKind
        ? withinGroupGap : betweenGroupGap
      remainder += (1 - historyAt(e.cue, t).progress) * (e.height + gap)
    }
    return remainder
  }
  const sweepBlur = 0 // Per-composition projected velocity supplies directional kernels.
  const outlinePulse = impulse.rim
  const fillMult = clamp(cfg.bubbleOpacity, .6, 1)
  const hiMult = clamp(cfg.highlightIntensity, 0, 1.2)
  const minHistFloor = clamp(cfg.historyMinOpacity, .25, .95)

  let topVisibleTop = -Infinity
  let topVisibleFade = 0

  for (let j = Math.min(entries.length, 5) - 1; j >= 0; j--) {
    const { cue, rows, reservedRows, mapKind, mapH, textSize, width: settledWidth, height, outgoing, x: settledX, y, i } = entries[j]
    // Stable local layout, one parent transform for body/tail/glyphs/map.
    const width = settledWidth, drawH = height, x = settledX, py = y, angle = 0
    const events = echoesEvents(cue)
    const pivotX = x + (outgoing ? 1 : -1) * width * .5
    const pivotY = py - height * .5
    const poseAt = (t: number) => {
      const birth = echoesBubble((t - events.birthMs) * f.speed, cfg, f.quiet)
      const scale = mix(1, birth.scale, Math.min(1, f.motion))
      const tilt = birth.rotation * (outgoing ? -1 : 1) * f.motion
      const older = entries[i + 1]
      const gap = older && older.outgoing === outgoing && !mapKind && !older.mapKind
        ? withinGroupGap : betweenGroupGap
      // Reserve only the currently projected birth height, not a full-size
      // invisible map below the viewport. Its caption enters with the map.
      const landing = cue.index === 0 ? 0
        : Math.max(0, scale - historyAt(cue, t).progress) * (height + gap)
      // Tail-edge anchoring raises the opposite top corner during roll/growth.
      // Reserve that projected intrusion rather than letting it hit history.
      const clearance = Math.max(0, (height + 3) * (scale * Math.cos(tilt) - 1)
        + (width + 3) * scale * Math.abs(Math.sin(tilt)))
      return {
        x: pivotX + birth.x * (outgoing ? 1 : -1) * sizeRatio * f.motion,
        y: pivotY + baselineAt(t) - ly - remainderAt(i, t) + birth.y * sizeRatio * f.motion - clearance - landing,
        scale,
        angle: tilt,
      }
    }
    const pose = poseAt(f.time)
    const actualY = pose.y + (py - pivotY) * pose.scale

    const clipFade = i === 0 ? 1 : smooth((clip[1] - (actualY + drawH * .12)) / (size * 2.5))
    const hFade = clamp(cfg.historyDepthFade, 0, 1.5)
    const rawAgeFade = i === 0 ? 1
      : i === 1 ? Math.max(Math.min(.985, minHistFloor), mix(1, .92, clamp(hFade * .70)))
      : i === 2 ? Math.max(Math.min(.97, minHistFloor), mix(.99, .84, clamp(hFade * .82)))
      : i === 3 ? Math.max(Math.min(.95, minHistFloor), mix(.96, .68, clamp(hFade)))
      : (1 - enter) * Math.max(minHistFloor * .78, mix(.84, .50, clamp(hFade)))
    const baseFade = echoesBubble((f.time - events.birthMs) * f.speed, cfg, f.quiet).opacity * rawAgeFade
    const fade = clamp(baseFade * clipFade)
    if (fade <= .01) continue

    if (actualY + drawH * pose.scale * .5 > topVisibleTop && fade > .12) {
      topVisibleTop = actualY + drawH * pose.scale * .5
      topVisibleFade = fade
    }

    const activeRowSoft = !f.quiet && !f.low ? (1 - clamp((f.time - events.birthMs) * f.speed / cfg.entryDurationMs)) * .18 : 0
    let compAge = -1
    if (cfg.arrivalOutlineEnabled && !f.quiet && f.motion > 0 && cfg.outlineIntensity > 0) {
      const rawAge = (f.time - events.finalMs) * f.speed
      if (rawAge >= 0 && rawAge <= cfg.outlineDurationMs) compAge = rawAge
    }

    const shutter = echoesShutter(f.motionBlur,cfg,i>0)*f.motion
    const before = poseAt(f.time - 1), after = poseAt(f.time + 1)
    const blur = p.compose(pivotX, pivotY, pose, before, after, shutter, () => {
    if (mapKind) {
      drawMapAttachmentCard(
        f, mapKind, cue, rows, width, drawH, mapH, x, py, padX, textSize, subSize, sizeRatio,
        angle, fade, i === 0 ? outlinePulse : 0, compAge, sweepBlur, activeRowSoft, clip, true,
        mapFace, bubbleFace, cfg, pal,
      )
      return
    }

    const color = outgoing ? pal.outgoing : pal.incoming
    const baseAccent = outgoing ? pal.outgoingAccent : pal.incomingAccent
    const inkColor = outgoing ? pal.outgoingInk : pal.incomingInk
    const r = reservedRows <= 1
      ? drawH * cfg.bubbleRadiusRatio
      : Math.min(drawH * .34, size * .92 + padY * .85)
    const hasTail = i === 0 || (entries[i - 1].outgoing !== outgoing || !!entries[i - 1].mapKind)
    const tailW = Math.min(32, 19.0 * sizeRatio * cfg.tailSize)
    const tailH = Math.min(32, 17.5 * sizeRatio * cfg.tailSize)
    const bubble: GlyphPaint = { opacity: fade, clip, angle, blurY: sweepBlur }

    const [sx, sy] = rotPoint(x, py - 3.5 * f.unit, x, py, angle)
    p.card(sx, sy, width + 4.5 * f.unit, drawH + 3.5 * f.unit, '#090b13', { ...bubble, opacity: fade * .20, radius: r + 2 })
    drawCompletionOutline(
      p, x, py, width, drawH, r, angle, clip, sweepBlur, fade, compAge, sizeRatio,
      outgoing ? pal.outgoingOutline : pal.incomingOutline, cfg, f.motion,
      hasTail ? (outgoing ? 1 : -1) : 0, tailW, tailH,
    )

    const sheenBoost = (outgoing ? .32 : .24) * (.45 + hiMult * 1.1)
    const borderGlow = (hasTail ? .24 : .42) + hiMult * (.26 + (i === 0 ? outlinePulse * .35 : 0))
    const cardFill = (f.overlay ? (outgoing ? .94 : .90) : (outgoing ? .99 : .96)) * fillMult
    p.card(x, py, width, drawH, color, {
      ...bubble,
      accent: baseAccent,
      border: borderGlow,
      radius: r,
      sheen: sheenBoost,
      fill: cardFill,
    })
    if (hasTail) {
      const [txTail, tyTail] = rotPoint(
        x + (outgoing ? 1 : -1) * (width * .5 - Math.min(r * .38, tailW * .42)),
        py - drawH * .5 + tailH * .24,
        x, py, angle,
      )
      p.card(txTail, tyTail, tailW, tailH, color, {
        ...bubble, accent: baseAccent, border: 0,
        fill: cardFill,
        sheen: .10 + hiMult * .08, tail: outgoing ? 1 : -1,
      })
    }

    rows.forEach((row, rIdx) => {
      const baseTx = cue.rtl
        ? x + (width - row.width) / 2 - padX
        : x + (row.width - width) / 2 + padX
      const baseYy = py + (rows.length / 2 - rIdx - .5) * size * 1.22 + size * .045

      if (!cue.timed || cue.rtl || cue.mixed) {
        const run = f.atlas.get(row.text, size, bubbleFace, f.dpr)
        const [tx, yy] = rotPoint(baseTx, baseYy, x, py, angle)
        p.glyph(run, tx, yy, inkColor, {
          opacity: fade * (i === 0 ? 1 : .96),
          clip,
          angle,
          softness: activeRowSoft,
          blurY: sweepBlur,
        })
        return
      }

      drawEchoesRowWords(f, cue, row, baseTx, baseYy, size, bubbleFace, x, py, angle, clip, fade, inkColor, sweepBlur, activeRowSoft, cfg)
    })
    })
    if (f.options.echoesTelemetry) {
      const outline = echoesOutline((f.time - events.finalMs) * f.speed, cfg, f.quiet)
      f.options.echoesTelemetry({
        cueId: cue.id, timeMs: f.time, birthMs: events.birthMs, finalMs: events.finalMs,
        bubbleScale: pose.scale, rotation: pose.angle,
        displacement: [pose.x - pivotX, pose.y - pivotY],
        historyVelocity: ((baselineAt(f.time + 1) - remainderAt(i, f.time + 1))
          - (baselineAt(f.time - 1) - remainderAt(i, f.time - 1))) * .5,
        incomingVelocity: [(after.x - before.x) * .5, (after.y - before.y) * .5],
        directionalBlur: blur,
        outlineScale: [1 + outline.expansion * sizeRatio * 2 / width, 1 + outline.expansion * sizeRatio * 2 / height],
        outlineOpacity: outline.opacity * fade * f.motion,
        wordPresentation: !cue.timed || cue.rtl || cue.mixed ? 'shaped-line' : 'tokens',
        words: !cue.timed || cue.rtl || cue.mixed ? [] : cue.tokens.map(tok => ({
          id: tok.id, onsetMs: tok.startMs, ...echoesWord((f.time - tok.startMs) * f.speed, cfg, f.quiet),
        })),
      })
    }
  }

  const headerLabel = echoesTimestampLabel(f, cfg)
  if (headerLabel && topVisibleFade > .05) {
    const headerY = Math.min(clip[1] - size * .55, topVisibleTop + Math.max(16 * sizeRatio, size * .92))
    const headerClipFade = smooth((clip[1] - headerY) / (size * 1.8))
    const headerOpacity = clamp(topVisibleFade * headerClipFade * .78)
    if (headerOpacity > .02) {
      const headerSize = Math.max(9.5 * sizeRatio, size * .48)
      const headerRun = f.atlas.get(headerLabel, headerSize, f.regular, f.dpr)
      p.glyph(headerRun, 0, headerY, '#e8edf8', {
        opacity: headerOpacity,
        clip,
        blurY: sweepBlur * .35,
      })
    }
  }
}
export function ledger(f: Frame) {
  const variant = resolveVariant('payments', f.options.paymentVariant)
  if (variant !== 'ledger') { paymentVariant(f, variant); return }
  const { p } = f
  p.root.rotation.set(0, 0, 0)
  p.root.position.set(0, 0, 0)

  const width = Math.min(f.lane * .94, 588 * f.unit * Math.max(1, f.scale * .72))
  const height = Math.min(340 * f.unit, f.h * .58)
  const minRowH = height * .152
  const size = Math.min(f.em(22), height * .082)
  const lineStep = size * 1.22
  const rowPadY = Math.max(6 * f.unit, size * .34)

  const top = f.y + height * .5, bottom = f.y - height * .5
  const left = -width * .5 + 21 * f.unit, right = width * .5 - 21 * f.unit
  const pad = 10 * f.unit
  const numSize = Math.min(12.2 * f.unit, size * .68)
  const numColRight = right - 4 * f.unit
  const maxTextW = Math.max(80 * f.unit, width - 122 * f.unit)

  const headerY = top - height * .108
  const headerRuleY = top - height * .192
  const bottomRuleY = bottom + height * .092
  const clip = [bottomRuleY + 2 * f.unit, headerRuleY - 2 * f.unit] as const
  const bodyTop = headerRuleY - 4 * f.unit

  const roll = f.quiet ? 1 : settle(f.advance(170))
  const countRoll = f.quiet ? 1 : settle(f.advance(130))
  const paper = '#e8decd', edge = '#fff2df', ink = '#302724', secondary = '#5a504c', line = '#786b65'
  const accentWarm = '#f7cda9'

  p.card(0, f.y - 5 * f.unit, width + 9 * f.unit, height + 6 * f.unit, '#181118', { opacity: .27, radius: 9 })
  p.card(0, f.y, width, height, paper, { accent: edge, sheen: .59, border: 1.1, radius: 6 })
  f.word('LYRIC LEDGER', left + 43 * f.unit, headerY, 11.5 * f.unit, ink, {}, mono, 88 * f.unit)
  const cueHdrRun = f.run('CUE NO.', 10.5 * f.unit, mono, 56 * f.unit)
  p.glyph(cueHdrRun, numColRight - cueHdrRun.width / 2, headerY, secondary)
  f.rule(left, right, headerRuleY, line, .68)
  f.rule(left, right, bottomRuleY, line, .42)

  // Height-driven deterministic stacking from active cue backward so multi-line cues never overlap
  const count = Math.min(4, f.cue.index + 1)
  const entries: {
    cue: Cue
    rows: ReturnType<Frame['rows']>
    entryH: number
    centerOffset: number
    i: number
  }[] = []
  let stackTop = 0
  for (let i = 0; i < count; i++) {
    const cue = f.cues[f.cue.index - i]
    const rows = f.page(cue, f.rows(cue, size, maxTextW, f.medium, 'payments'), 2)
    if (!rows.length) continue
    const entryH = Math.max(minRowH, rows.length * lineStep + rowPadY * 2)
    entries.push({ cue, rows, entryH, centerOffset: stackTop + entryH * .5, i })
    stackTop += entryH
  }

  const rollOffset = (1 - roll) * f.motion * (entries[0]?.entryH ?? minRowH)

  for (let j = entries.length - 1; j >= 0; j--) {
    const { cue, rows, entryH, centerOffset, i } = entries[j]
    const py = bodyTop - centerOffset + rollOffset
    const topEdge = py + entryH * .5
    const bottomEdge = py - entryH * .5
    if (topEdge <= clip[0] + 1 || bottomEdge >= clip[1] - 1) continue

    const shade = i === 0 ? ink : secondary
    const rowAlpha = i ? Math.max(.55, .94 - i * .10) : 1

    if (!i) {
      p.card(0, py, width - 30 * f.unit, entryH * .88, '#56463c', { accent: '#443537', sheen: .58, radius: 3 * f.unit, clip })
    } else if (topEdge < clip[1] - 1 && topEdge > clip[0] + 1) {
      f.rule(left, right, topEdge, line, .26)
    }

    rows.forEach((row, rIdx) => {
      const run = f.atlas.get(row.text, size, f.medium, f.dpr)
      const rowY = py + (rows.length / 2 - rIdx - .5) * lineStep
      const rowX = cue.rtl
        ? left + maxTextW - row.width / 2 + pad
        : left + pad + row.width / 2
      if (!i) {
        const mark = f.mark(cue, row, run, f.medium, size)
        if (mark) {
          p.card(rowX + (mark[0] + mark[1] - 1) * run.width / 2, rowY - size * .46,
            (mark[1] - mark[0]) * run.width, 2.2 * f.unit, accentWarm, { radius: 1.5, clip, opacity: .9 })
        }
      }
      f.row(cue, row, run, rowX, rowY, i ? shade : '#f4e8d5', i ? shade : '#fff7ea', { opacity: rowAlpha, clip }, f.medium, size)
    })

    // Tabular right-aligned monospace sequence counter
    const n = String(cue.index + 1).padStart(3, '0')
    const countY = py + (i ? 0 : (1 - countRoll) * entryH * -.18 * f.motion)
    const numRun = f.run(n, numSize, mono, 44 * f.unit)
    p.glyph(numRun, numColRight - numRun.width / 2, countY, i ? secondary : accentWarm, { opacity: rowAlpha, clip })
  }

  const tail = Math.max(3, Math.floor(width / (24 * f.unit)))
  for (let n = 0; n < tail; n++) {
    f.rule(left + n * (right - left) / tail, left + (n + .52) * (right - left) / tail, bottom + height * .045, line, .43)
  }
}

export function notifications(f: Frame) {
  const variant = resolveVariant('notifications', f.options.notificationVariant)
  if (variant !== 'glass-stack') { notificationVariant(f, variant); return }
  const { p } = f
  p.root.rotation.set(0, 0, 0)
  p.root.position.set(0, 0, 0)

  const size = Math.min(f.em(34), f.h * .098)
  const width = Math.min(f.lane * .91, 553 * f.unit * Math.max(1, f.scale * .79))
  const pad = 20 * f.unit
  const lineStep = size * 1.14
  const headerPad = 24 * f.unit
  const bottomPad = 18 * f.unit
  const currentRows = f.page(f.cue, f.rows(f.cue, size, width - pad * 2.8, f.medium, 'notifications'), 3)
  const height = Math.min(f.h * .40, Math.max(88 * f.unit, currentRows.length * lineStep + headerPad + bottomPad))

  const e = f.quiet ? 1 : settle(f.advance(200))
  const state = f.quiet ? 1 : smooth(f.advance(170))
  const stripStep = 23 * f.unit
  const baseY = f.y - (currentRows.length > 1 ? 8 * f.unit : 0)
  const activeTopSettled = baseY + height * .5

  const tail = Math.min(3, f.cue.index)
  for (let i = tail; i >= 1; i--) {
    const cue = f.cues[f.cue.index - i]
    const tier = i - (1 - e) * f.motion
    const collapse = i === 3 ? state * .035 * f.motion : 0
    const k = 1 - tier * .068 - collapse
    const tierH = Math.max(58 * f.unit, height * (1 - tier * .060 - collapse))
    const tierTop = activeTopSettled + tier * stripStep
    const tierY = tierTop - tierH * .5
    const opacity = i === 3 ? (1 - state) * .38 : Math.max(.24, 1 - i * .24)
    const labelAlpha = i === 1 ? opacity * .82 : i === 2 ? opacity * .62 : opacity * .44
    const w = width * k
    const xShift = tier * 4 * f.unit
    p.card(xShift, tierY, w, tierH, '#283447', {
      accent: '#6a7189', sheen: 1, radius: 15 * f.unit, fill: .84, border: 1, opacity,
    })
    const labelY = tierTop - stripStep * .48
    const headlineSize = Math.min(size * .38, 13.5 * f.unit)
    f.word(cue.text, xShift, labelY, headlineSize, f.foreground,
      { opacity: labelAlpha }, f.regular, w * .76)
  }

  const y = baseY - lift(f, 185, 16 * f.unit)
  p.card(0, y - 5 * f.unit, width + 8 * f.unit, height + 6 * f.unit, '#11121e', { opacity: .29, radius: 16 * f.unit })
  p.card(0, y, width, height, '#181e2b', { accent: '#6c778e', sheen: 1.24, radius: 15 * f.unit, border: 1.1, opacity: .96, fill: .88 })
  const left = -width / 2 + pad
  const dotX = left + 9 * f.unit
  const iconY = y + height / 2 - 15 * f.unit
  f.circle(dotX, iconY, 4.1 * f.unit, f.backing, { opacity: .92 })
  f.rule(dotX + 12 * f.unit, dotX + 36 * f.unit, iconY, f.muted, .55)
  for (let i = 0; i < 3; i++) f.circle(width / 2 - (20 + 7 * i) * f.unit, iconY, 1.2 * f.unit, f.muted, { opacity: .55 })

  const clip = [y - height * .47, iconY - 8 * f.unit] as const
  const bodyCenterY = (clip[0] + clip[1]) * .5
  currentRows.forEach((row, i) => {
    const run = f.atlas.get(row.text, size, f.medium, f.dpr)
    const py = bodyCenterY + (currentRows.length / 2 - i - .5) * lineStep
    const tx = f.cue.rtl ? -left - row.width / 2 - 3 * f.unit : left + row.width / 2 + 3 * f.unit
    f.row(f.cue, row, run, tx, py, f.foreground, f.backing, { opacity: mix(.82, 1, e), clip }, f.medium, size)
  })
}
