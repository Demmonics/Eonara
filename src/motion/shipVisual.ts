import { renderAmbientSilhouette } from './ambientSilhouette'
import { Frame, resolveLineIconSpecs, type IconSpec } from './frame'
import {
  evalShipRailSample,
  layoutShipWall,
  shipPan,
  shipWords,
  type ShipWallInput,
  type ShipWallNode,
} from './heroGeometry'
import {
  assignRevealTimes,
  contiguousWallCues,
  isWallEligible,
  selectAccents,
  STOP_WORDS,
  stripPunctuation,
} from './ship'
import { wallAge, wallBump, wallHistoryOpacity, wallLanding } from './shipPose'
import type { Row, TextAtlas } from './text'
import { clamp, hash, mix, settle, smooth, type Cue } from './timeline'

interface ShipVisualNode extends ShipWallNode {
  sign?: string
  spec?: IconSpec
  iconSize: number
  iconSide: -1 | 1
  textWidth: number
}

interface ShipVisualPlan {
  measure: number
  baseSize: number
  step: number
  nodes: ShipVisualNode[]
  cueIndexStart: number
  cueByIndex: Map<number, Cue>
  reveals: number[]
}

interface ShipVisualShapedPlan {
  measure: number
  size: number
  step: number
  rows: Row[]
  rowsPerPage: number
}

const wallCache = new WeakMap<TextAtlas, WeakMap<Cue, Map<string, ShipVisualPlan>>>()
const shapedCache = new WeakMap<TextAtlas, WeakMap<Cue, { key: string; plan: ShipVisualShapedPlan }>>()

function shipVisualPlanFor(f: Frame, cues: readonly Cue[], maxIcons: number): ShipVisualPlan {
  let byAtlas = wallCache.get(f.atlas)
  if (!byAtlas) wallCache.set(f.atlas, byAtlas = new WeakMap())
  const anchorCue = cues[cues.length - 1]
  let byAnchor = byAtlas.get(anchorCue)
  if (!byAnchor) byAtlas.set(anchorCue, byAnchor = new Map())

  const cueSig = cues.map(c => c.id).join(',')
  const key = `${cueSig}|${maxIcons}|${f.w}/${f.h}/${f.scale}/${f.overlay}/${f.heavy.css}/${f.heavy.weight}/${f.medium.weight}/${f.atlas.revision}`
  const existing = byAnchor.get(key)
  if (existing) return existing

  const measure = f.lane * (f.overlay ? .92 : .88)
  const baseSize = Math.min(f.em(74), f.h * .128)
  const step = baseSize * .95
  const items: (ShipWallInput & { sign?: string; spec?: IconSpec; iconSize: number; textWidth: number })[] = []

  for (const cue of cues) {
    const words = shipWords(cue)
    const reveals = assignRevealTimes(cue, words)
    const lineSpecs = resolveLineIconSpecs(words.map(w => w.text), maxIcons)
    const heavyWidths = words.map(w => f.atlas.width(w.text, baseSize, f.heavy))
    const maxWidth = Math.max(1, ...heavyWidths)
    const maxWordIdx = heavyWidths.indexOf(maxWidth)

    const prelim = words.map((w, i) => {
      const clean = stripPunctuation(w.text)
      const isLead = i === 0
      const isStop = STOP_WORDS.has(clean)
      const display = isLead || !!lineSpecs[i] || (i === maxWordIdx && words.length > 2) || (!isStop && clean.length >= 6)
      return { text: w.text, display }
    })
    const accents = selectAccents(prelim, cue.text)

    for (let i = 0; i < words.length; i++) {
      const w = words[i]
      const spec = lineSpecs[i]
      const sign = spec ? w.text : undefined
      const accented = accents.has(i)
      const isLead = i === 0
      const clean = stripPunctuation(w.text)
      const isStop = STOP_WORDS.has(clean)
      const display = prelim[i].display || accented
      const face = display ? f.heavy : f.medium
      const nominal = baseSize * (accented ? 1.42 : isLead ? 1.38 : display ? 1.32 : isStop ? .57 : .94)
      const iconReserve = spec ? nominal * .64 : 0
      const fitted = f.fit(w.text, nominal, face, Math.max(44, measure * .88 - iconReserve))
      const textWidth = f.atlas.width(w.text, fitted, face)
      const iconSize = spec ? clamp(fitted * .58, 16 * f.unit, 52 * f.unit) : 0
      items.push({
        id: w.token?.id ?? `${cue.id}:sv${i}`,
        registrationIndex: (hash(cue.text) % 8) + i,
        cueIndex: cue.index,
        wordIndex: i,
        text: w.text,
        token: w.token,
        revealMs: reveals[i],
        width: textWidth + (spec ? iconSize * 1.48 : 0),
        size: fitted,
        display,
        accented,
        sign,
        spec,
        iconSize,
        textWidth,
      })
    }
  }

  const laid = layoutShipWall(items, measure, step, false, .54)

  const seedSide: -1 | 1 = (hash(cues[0].text) & 2) ? 1 : -1
  const halfSafe = measure * .52
  let illusCounter = 0
  let lastIllus: { y: number; side: -1 | 1 } | undefined
  const nodes: ShipVisualNode[] = laid.map((node, idx) => {
    const meta = items[idx]
    let iconSide: -1 | 1 = seedSide
    if (meta.spec) {
      const pref: -1 | 1 = (illusCounter & 1) === 0 ? seedSide : (-seedSide as -1 | 1)
      const gap = Math.max(8 * f.unit, meta.iconSize * .24)
      const cardExtra = meta.accented ? node.size * .20 : 0
      const scoreSide = (side: -1 | 1): number => {
        const wordCenter = node.x - side * meta.iconSize * .24
        const iconCenter = wordCenter + side * (meta.textWidth * .5 + cardExtra + gap + meta.iconSize * .5)
        const iconOverflow = Math.max(0, Math.abs(iconCenter) + meta.iconSize * .5 - halfSafe)
        const wordOverflow = Math.max(0, Math.abs(wordCenter) + meta.textWidth * .5 + cardExtra - halfSafe)
        const overflowPenalty = (iconOverflow + wordOverflow) * 40
        const adjacentCrowd = lastIllus && lastIllus.side === side && Math.abs(lastIllus.y - node.y) < step * 1.9 ? 320 : 0
        const altPenalty = side === pref ? 0 : 18
        const staggerBonus = node.x * side >= 0 ? 0 : 6
        return overflowPenalty + adjacentCrowd + altPenalty + staggerBonus
      }
      iconSide = scoreSide(-1) <= scoreSide(1) ? -1 : 1
      illusCounter++
      lastIllus = { y: node.y, side: iconSide }
    }
    return {
      ...node,
      sign: meta.sign,
      spec: meta.spec,
      iconSize: meta.iconSize,
      iconSide,
      textWidth: meta.textWidth,
    }
  })

  const plan: ShipVisualPlan = {
    measure,
    baseSize,
    step,
    nodes,
    cueIndexStart: cues[0].index,
    cueByIndex: new Map(cues.map(c => [c.index, c])),
    reveals: nodes.map(n => n.revealMs),
  }
  if (byAnchor.size > 16) byAnchor.clear()
  byAnchor.set(key, plan)
  return plan
}

function shapedPlanFor(f: Frame, cue: Cue): ShipVisualShapedPlan {
  let plans = shapedCache.get(f.atlas)
  if (!plans) shapedCache.set(f.atlas, plans = new WeakMap())
  const key = `${f.w}/${f.h}/${f.scale}/${f.overlay}/${f.heavy.css}/${f.heavy.weight}/${f.atlas.revision}`
  const existing = plans.get(cue)
  if (existing?.key === key) return existing.plan

  const measure = f.lane * .82
  const size = Math.min(f.em(58), f.h * .104)
  const step = size * 1.12
  const rowsPerPage = clamp(Math.floor(f.h * (f.overlay ? .70 : .52) / step), 2, 4)
  const plan: ShipVisualShapedPlan = { measure, size, step, rows: f.rows(cue, size, measure, f.heavy), rowsPerPage }
  plans.set(cue, { key, plan })
  return plan
}

function paintShipVisualShaped(f: Frame, maxIcons: number) {
  const { cue, p } = f
  const plan = shapedPlanFor(f, cue)
  const token = f.token ?? cue.tokens[f.ti]
  const index = Math.max(0, plan.rows.findIndex(row => row.to > token.from))
  const page = Math.floor(index / plan.rowsPerPage)
  const motion = f.quiet ? 0 : Math.min(f.motion, 1.15)
  const clip = [f.y - f.h * .40, f.y + f.h * .36] as const

  const firstRow = plan.rows[page * plan.rowsPerPage]
  const firstTok = firstRow ? cue.tokens.find(t => t.to > firstRow.from) : undefined
  const start = page > 0 ? (firstTok?.startMs ?? token.startMs) : cue.startMs
  const phase = settle(f.advance(235, start))

  if (f.quiet) {
    p.root.rotation.set(0, 0, 0)
    p.root.position.set(0, 0, 0)
  } else {
    p.root.rotation.set(motion * .030, motion * Math.cos(f.time * .00064) * .024, motion * .014)
    p.root.position.set(motion * Math.sin(f.time * .00086) * 6 * f.unit, 0, motion * -4 * f.unit)
  }

  renderAmbientSilhouette(f, { y: f.y, z: -20 * f.unit, baseSize: plan.size * .78, clip })

  const words = cue.tokens.map(t => t.text)
  const specs = resolveLineIconSpecs(words, maxIcons)
  const specIdx = specs.findIndex(Boolean)
  const spec = specIdx >= 0 ? specs[specIdx] : undefined
  const sign = spec ? words[specIdx] : undefined
  const iconSize = spec ? clamp(plan.size * .66, 16 * f.unit, 46 * f.unit) : 0
  const side: -1 | 1 = (hash(cue.text) & 1) ? 1 : -1

  const rows = plan.rows.slice(page * plan.rowsPerPage, (page + 1) * plan.rowsPerPage)
  const maxWidth = Math.max(1, ...rows.map(row => row.width))
  const enter = (1 - phase) * motion
  const rowZ = -enter * 24 * f.unit
  rows.forEach((row, i) => {
    const run = f.atlas.get(row.text, plan.size, f.heavy, f.dpr, f.overlay)
    const left = -.5 * maxWidth + (maxWidth - row.width) * (cue.rtl ? .78 : .18)
    const xShift = spec && i === 0 ? -side * iconSize * .34 : 0
    const cx = enter * 16 * f.unit + left + row.width / 2 + xShift
    const yy = f.y - enter * 28 * f.unit + (rows.length / 2 - .5 - i) * plan.step
    f.row(cue, row, run, cx, yy, f.foreground, f.active, {
      z: rowZ,
      clip,
      opacity: 1 - .22 * enter,
    }, f.heavy, plan.size)
    const owner = cue.tokens[specIdx]
    if (spec && sign && owner && f.time >= owner.startMs && owner.from >= row.from && owner.from < row.to) {
      const halfSpan = Math.max(run.ink.width, run.advance) * .5
      const ix = cx + run.ink.x + side * (halfSpan + Math.max(8 * f.unit, iconSize * .24) + iconSize * .5)
      f.icon(sign, ix, yy + run.ink.y, iconSize, f.active, Math.max(.22, phase), .94, { z: rowZ, clip }, { spec, anchor: [cx, yy] })
    }
  })
}

export function shipVisual(f: Frame) {
  const { cue, p } = f
  const maxIcons = clamp(Math.round(2 * (f.options.illustrationDensity ?? 1)), 0, 3)
  if (!isWallEligible(cue)) {
    paintShipVisualShaped(f, maxIcons)
    return
  }

  const cues = contiguousWallCues(f.cues, cue.index, f.time)
  const plan = shipVisualPlanFor(f, cues, maxIcons)
  const { nodes } = plan
  if (!nodes.length) return

  let activeIdx = 0
  for (let i = 0; i < nodes.length; i++) {
    if (nodes[i].revealMs <= f.time) activeIdx = i
    else break
  }

  const motion = f.quiet ? 0 : Math.min(f.motion, 1.15)
  const anchorY = f.y - plan.baseSize * .24
  const rail = evalShipRailSample(nodes, f.time, f.speed, f.quiet, anchorY)

  const activeNode = nodes[activeIdx]
  const prevNode = activeIdx > 0 ? nodes[activeIdx - 1] : undefined
  const nextReveal = nodes[activeIdx + 1]?.revealMs ?? cue.endMs
  const aimScale = (node?: ShipWallNode) => ({
    x: clamp((node?.x ?? 0) * .18, -28 * f.unit, 28 * f.unit),
    y: 0,
  })
  const aim = f.quiet
    ? { x: 0, y: 0 }
    : shipPan(aimScale(prevNode), aimScale(activeNode), f.time, activeNode.revealMs, nextReveal, f.speed)

  const bump = activeIdx > 0 ? wallBump(f.time, activeNode.revealMs, f.speed, f.quiet, f.impact) : 0
  const railVelNorm = clamp(rail.vy / Math.max(.2, f.h * .0016), 0, 1.8)
  const blurGain = f.blurGain()
  const baseBlurY = clamp(rail.vy * 26 * blurGain, 0, plan.baseSize * .62)

  if (f.quiet) {
    p.root.rotation.set(0, 0, 0)
    p.root.position.set(0, 0, 0)
  } else {
    const idle = Math.sin(f.time * .00086)
    p.root.rotation.set(
      motion * (.062 + idle * .014 - railVelNorm * .018),
      motion * (-.105 + Math.cos(f.time * .00032) * .036 - aim.x / f.w * .45),
      motion * (-.038 - bump * .088 + Math.sin(f.time * .00027) * .012),
    )
    p.root.position.set(
      motion * (-aim.x + idle * 5 * f.unit),
      motion * (bump * 4.5 * f.unit),
      motion * (idle * 6 * f.unit - 6 * f.unit + bump * 8 * f.unit),
    )
  }

  const clip = [f.y - f.h * .44, f.y + f.h * .40] as const
  const maxVisible = 7
  const firstIdx = Math.max(0, activeIdx - (maxVisible - 1))
  const { cueByIndex } = plan

  // Persistent calm monochrome silhouette nested deeper behind the 3D word wall
  renderAmbientSilhouette(f, {
    y: f.y,
    z: -20 * f.unit,
    baseSize: plan.baseSize * .78,
    clip,
  })

  for (let i = firstIdx; i <= activeIdx; i++) {
    const node = nodes[i]
    if (node.revealMs > f.time) continue
    const ageIdx = activeIdx - i
    const arrive = f.quiet ? 1 : settle(f.advance(210, node.revealMs))
    const age = wallAge(plan.reveals, i, f.time, f.speed, f.quiet)
    const landing = wallLanding(f.time, node.revealMs, f.speed, f.quiet, f.impact)

    const nextMs = nodes[i + 1]?.revealMs ?? (cueByIndex.get(node.cueIndex)?.endMs ?? node.revealMs + 400)
    const dwellMs = Math.max(120, nextMs - node.revealMs)
    const canGrow = node.wordIndex === 0 || (node.display && !node.accented && dwellMs >= 260)
    let growth = 0
    if (canGrow) {
      if (f.quiet) {
        growth = 1
      } else {
        const triggerMs = node.wordIndex === 0 && nodes[i + 1]?.cueIndex === node.cueIndex
          ? nodes[i + 1].revealMs
          : node.revealMs + Math.min(dwellMs * .28, 130) / f.speed
        const growDurMs = (node.wordIndex === 0 ? 220 : Math.max(140, Math.min(280, dwellMs * .80))) / f.speed
        growth = smooth((f.time - triggerMs) / growDurMs)
      }
    }
    const drawScale = canGrow
      ? mix(.84, 1.09, growth) * (node.wordIndex === 0 ? mix(.92, 1, landing.scale) : 1)
      : landing.scale

    let sweepY = 0
    let sweepBlur = 0
    let cueFade = 1
    if (node.cueIndex < cue.index) {
      const overCueMs = Math.max(0, f.time - cue.startMs)
      const sweepU = f.quiet ? 1 : smooth(overCueMs / (215 / f.speed))
      const owner = cueByIndex.get(node.cueIndex)
      const overOwnMs = owner ? Math.max(0, f.time - owner.endMs) : overCueMs
      cueFade = f.quiet
        ? clamp(1 - smooth((overOwnMs - 550) / 950), 0, 1)
        : clamp(1 - sweepU, 0, 1)
      if (!f.quiet) {
        sweepY = sweepU * plan.step * 1.48 * motion
        sweepBlur = Math.sin(sweepU * Math.PI) * node.size * .42 * blurGain
      }
    }

    const lateralPull = mix(1, .88, clamp(age / 4))
    const px = node.x * lateralPull
    const py = rail.y + node.y + node.size * landing.lift * motion + sweepY
    const depth = node.size * landing.depth * motion
    const angle = landing.angle * motion
    const wordBlurY = baseBlurY + sweepBlur + (ageIdx === 0 && !f.quiet ? (1 - arrive) * node.size * .22 * blurGain : 0)

    const entryAlpha = mix(node.wordIndex === 0 ? .88 : .56, 1, arrive)
    const ageOpacity = entryAlpha * wallHistoryOpacity(age)
    const topClear = clip[1] - (py + node.size * .42 * drawScale)
    const botClear = (py - node.size * .42 * drawScale) - clip[0]
    const clipFade = smooth(topClear / (node.size * .90)) * smooth(botClear / (node.size * .60))
    const wordOpacity = clamp(ageOpacity * cueFade * clipFade)
    if (wordOpacity <= .01) continue

    const face = node.display ? f.heavy : f.medium
    const run = f.atlas.get(node.text, node.size, face, f.dpr, f.overlay)
    const blurVec = wordBlurY > .35 ? ([0, wordBlurY] as const) : undefined
    const iconSize = node.spec ? node.iconSize * drawScale : 0
    const wordX = node.spec ? px - node.iconSide * iconSize * .24 : px

    let cardW = 0
    if (node.accented) {
      const padX = node.size * .18 * drawScale
      const padY = node.size * .14 * drawScale
      cardW = (Math.max(run.ink.width, run.advance) * drawScale) + padX
      const cardH = Math.max(run.ink.height * drawScale + padY, node.size * .78 * drawScale)
      const ox = run.ink.x * drawScale, oy = run.ink.y * drawScale
      p.card(wordX + ox * Math.cos(angle) - oy * Math.sin(angle),
        py + ox * Math.sin(angle) + oy * Math.cos(angle), cardW, cardH, f.backing, {
        z: depth,
        angle,
        clip,
        opacity: wordOpacity,
        radius: node.size * .018 * drawScale,
        accent: f.active,
        sheen: .04 * f.accentIntensity,
        border: .82 * clamp(f.accentIntensity, .2, 1.5),
        glow: f.accentIntensity > 1 ? (f.accentIntensity - 1) * .35 : 0,
        blur: blurVec,
      })
    }

    const inkColor = node.accented
      ? f.onBacking
      : ageIdx === 0
        ? f.active
        : ageIdx <= 2
          ? f.foreground
          : f.muted

    p.glyph(run, wordX, py, inkColor, {
      z: depth,
      angle,
      scale: drawScale,
      clip,
      opacity: wordOpacity,
      blur: blurVec,
    })

    if (node.spec && node.sign) {
      const halfSpan = node.accented
        ? cardW * .5 + 2
        : Math.max(run.ink.width, run.advance) * .5 * drawScale
      const iconGap = Math.max(8 * f.unit, iconSize * .24)
      const dx = run.ink.x * drawScale + node.iconSide * (halfSpan + iconGap + iconSize * .5)
      const dy = run.ink.y * drawScale
      const cosA = Math.cos(angle)
      const sinA = Math.sin(angle)
      const iconX = wordX + dx * cosA - dy * sinA
      const iconY = py + dx * sinA + dy * cosA
      const iconOpacity = wordOpacity * (ageIdx === 0 ? .96 : ageIdx <= 2 ? .72 : .44)
      const iconColor = node.accented ? f.active : ageIdx === 0 ? f.active : ageIdx <= 2 ? f.foreground : f.muted
      const iconFrac = ageIdx === 0 ? Math.max(.22, arrive) : 1
      f.icon(node.sign, iconX, iconY, iconSize, iconColor, iconFrac, iconOpacity, {
        z: depth,
        angle,
        clip,
        blur: blurVec,
      }, { spec: node.spec, anchor: [wordX, py] })
    }
  }
}
