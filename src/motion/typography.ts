import { renderAmbientSilhouette } from './ambientSilhouette'
import { Frame, lift, lookupIconSpec, resolveLineIconSpecs, type IconSpec } from './frame'
import {
  assignWordReveals,
  contiguousCueRun,
  evalShipRailSample,
  layoutShipWall,
  shipWords,
  type ShipWallInput,
  type ShipWallNode,
} from './heroGeometry'
import { mono, type Face, type Row, type SyntaxSpan, type TextAtlas } from './text'
import { sampleSyntaxWriting, syntaxEvents, syntaxParameters, syntaxPose, syntaxProject,
  type SyntaxWriting } from './syntaxMotion'
import { entryParameters, entryPhase, entryWriting, MAX_WRITING_CELLS } from './syntaxEntry'
import { clamp, hash, impulse, mix, recoil, safePieces, settle, smooth, type Cue, type Token } from './timeline'

interface VisualNode extends ShipWallNode {
  sign?: string
  spec?: IconSpec
  iconSize: number
  iconSide: -1 | 1
  textWidth: number
  isStop: boolean
}

interface VisualPlan {
  measure: number
  baseSize: number
  step: number
  nodes: VisualNode[]
  cueIndexStart: number
}

const VISUAL_STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'but', 'by', 'for', 'from', 'in', 'into',
  'is', 'it', 'of', 'on', 'or', 'so', 'that', 'the', 'to', 'up', 'was', 'we', 'with',
])

const visualWallCache = new WeakMap<TextAtlas, WeakMap<Cue, Map<string, VisualPlan>>>()

function isVisualWallEligible(cue: Cue): boolean {
  return !cue.mixed && cue.text.length <= 420
}

function stripPunct(text: string): string {
  return text.replace(/^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, '').toLowerCase()
}

function visualPlanFor(f: Frame, cues: readonly Cue[], maxIcons: number): VisualPlan {
  let byAtlas = visualWallCache.get(f.atlas)
  if (!byAtlas) visualWallCache.set(f.atlas, byAtlas = new WeakMap())
  const anchorCue = cues[cues.length - 1]
  let byAnchor = byAtlas.get(anchorCue)
  if (!byAnchor) byAtlas.set(anchorCue, byAnchor = new Map())

  const cueSig = cues.map(c => c.id).join(',')
  const key = `${cueSig}|${maxIcons}|${f.w}/${f.h}/${f.scale}/${f.overlay}/${f.heavy.css}/${f.heavy.weight}/${f.medium.weight}/${f.regular.weight}/${f.atlas.revision}`
  const existing = byAnchor.get(key)
  if (existing) return existing

  const measure = f.lane * (f.overlay ? .82 : .76)
  const baseSize = Math.min(f.em(58), f.h * .102)
  const step = baseSize * 1.08
  const items: (ShipWallInput & { sign?: string; spec?: IconSpec; iconSize: number; textWidth: number; isStop: boolean })[] = []

  for (const cue of cues) {
    const words = shipWords(cue)
    const reveals = assignWordReveals(cue, words)
    const lineSpecs = resolveLineIconSpecs(words.map(w => w.text), maxIcons)
    for (let i = 0; i < words.length; i++) {
      const w = words[i]
      const spec = lineSpecs[i]
      const sign = spec ? w.text : undefined
      const clean = stripPunct(w.text)
      const isStop = VISUAL_STOP_WORDS.has(clean)
      const isLead = i === 0
      const display = !isStop && (isLead || !!spec || clean.length >= 6)
      const face = display ? f.heavy : isStop ? f.regular : f.medium
      const nominal = baseSize * (isLead ? 1.07 : spec ? 1.04 : isStop ? .82 : .90)
      const iconReserve = spec ? nominal * .88 : 0
      const fitted = f.fit(w.text, nominal, face, Math.max(40, measure * .84 - iconReserve * 1.4))
      const textWidth = f.atlas.width(w.text, fitted, face)
      const iconSize = spec ? clamp(fitted * .64, 15 * f.unit, 46 * f.unit) : 0
      items.push({
        id: w.token?.id ?? `${cue.id}:v${i}`,
        registrationIndex: (hash(cue.text) % 8) + i,
        cueIndex: cue.index,
        wordIndex: i,
        text: w.text,
        token: w.token,
        revealMs: reveals[i],
        width: textWidth + (spec ? iconSize * 1.45 : 0),
        size: fitted,
        display,
        accented: false,
        sign,
        spec,
        iconSize,
        textWidth,
        isStop,
      })
    }
  }

  const flip = !!(hash(cues[0].text) & 1)
  const laid = layoutShipWall(items, measure, step, flip, .32)

  // Smart bilateral icon side selection: alternate left (-1) and right (+1),
  // prevent same-side vertical overcrowding across adjacent words, and respect lane bounds.
  const seedSide: -1 | 1 = (hash(cues[0].text) & 2) ? 1 : -1
  const halfSafe = measure * .54
  let illusCounter = 0
  let lastIllus: { y: number; side: -1 | 1 } | undefined
  const nodes: VisualNode[] = laid.map((node, idx) => {
    const meta = items[idx]
    let iconSide: -1 | 1 = seedSide
    if (meta.spec) {
      const pref: -1 | 1 = (illusCounter & 1) === 0 ? seedSide : (-seedSide as -1 | 1)
      const gap = Math.max(8 * f.unit, meta.iconSize * .24)
      const scoreSide = (side: -1 | 1): number => {
        const wordCenter = node.x - side * meta.iconSize * .24
        const iconCenter = wordCenter + side * (meta.textWidth * .5 + gap + meta.iconSize * .5)
        const iconOverflow = Math.max(0, Math.abs(iconCenter) + meta.iconSize * .5 - halfSafe)
        const wordOverflow = Math.max(0, Math.abs(wordCenter) + meta.textWidth * .5 - halfSafe)
        const overflowPenalty = (iconOverflow + wordOverflow) * 40
        const adjacentCrowd = lastIllus && lastIllus.side === side && Math.abs(lastIllus.y - node.y) < step * 2.1 ? 320 : 0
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
      isStop: meta.isStop,
    }
  })

  const plan: VisualPlan = { measure, baseSize, step, nodes, cueIndexStart: cues[0].index }
  if (byAnchor.size > 16) byAnchor.clear()
  byAnchor.set(key, plan)
  return plan
}

function paintVisualShaped(f: Frame, maxIcons: number) {
  const { cue, p } = f
  const measure = f.lane * .76
  const size = Math.min(f.em(48), f.h * .092)
  const step = size * 1.16
  const rows = f.page(cue, f.rows(cue, size, measure, f.medium), 3)
  const clip = [f.y - f.h * .38, f.y + f.h * .38] as const
  const settleY = lift(f, 160, 12 * f.unit)
  const words = cue.tokens.map(t => t.text)
  const specs = resolveLineIconSpecs(words, maxIcons)
  const idx = specs.findIndex(Boolean)
  const spec = idx >= 0 ? specs[idx] : undefined
  const sign = spec ? words[idx] : undefined
  const iconSize = spec ? Math.min(size * .76, 44 * f.unit) : 0
  const side: -1 | 1 = (hash(cue.text) & 1) ? 1 : -1
  p.root.rotation.set(0, 0, 0)
  p.root.position.set(0, 0, 0)
  renderAmbientSilhouette(f, { y: f.y, baseSize: size * .9, clip })
  rows.forEach((row, i) => {
    const run = f.atlas.get(row.text, size, f.medium, f.dpr, f.overlay)
    const py = f.y + (rows.length / 2 - .5 - i) * step - settleY
    const xOffset = spec && i === 0 ? -side * iconSize * .42 : 0
    f.row(cue, row, run, xOffset, py, f.foreground, f.active, { clip }, f.medium, size)
    const owner = cue.tokens[idx]
    if (spec && sign && owner && f.time >= owner.startMs && owner.from >= row.from && owner.from < row.to) {
      const ix = xOffset + run.ink.x + side * (Math.max(run.ink.width, run.advance) * .5 + Math.max(8 * f.unit, iconSize * .24) + iconSize * .5)
      f.icon(sign, ix, py, iconSize, f.active, Math.max(.2, settle(f.advance(140))), .94, { clip }, { spec, anchor: [xOffset, py] })
    }
  })
}

export function visual(f: Frame) {
  const { cue, p } = f
  const maxIcons = clamp(Math.round(2 * (f.options.illustrationDensity ?? 1)), 0, 3)
  if (!isVisualWallEligible(cue)) {
    paintVisualShaped(f, maxIcons)
    return
  }

  const cues = contiguousCueRun(f.cues, cue.index, f.time, isVisualWallEligible, 3, 5200, 1600)
  const plan = visualPlanFor(f, cues, maxIcons)
  const { nodes } = plan
  if (!nodes.length) return

  let activeIdx = 0
  for (let i = 0; i < nodes.length; i++) {
    if (nodes[i].revealMs <= f.time) activeIdx = i
    else break
  }

  // Calm near-flat editorial plane with subtle float
  p.root.rotation.set(0, 0, 0)
  p.root.position.set(0, f.quiet ? 0 : Math.sin(f.time * .00068) * 2.5 * f.unit * Math.min(f.motion, 1), 0)

  const anchorY = f.y - plan.baseSize * .20
  const rail = evalShipRailSample(nodes, f.time, f.speed, f.quiet, anchorY)
  const motion = f.quiet ? 0 : Math.min(f.motion, 1.15)
  const blurGain = f.blurGain()
  const baseBlurY = clamp(rail.vy * 22 * blurGain, 0, plan.baseSize * .48)
  const clip = [f.y - f.h * .38, f.y + f.h * .38] as const
  const maxVisible = 5
  const firstIdx = Math.max(0, activeIdx - (maxVisible - 1))

  const cueByIndex = new Map<number, Cue>()
  for (const c of cues) cueByIndex.set(c.index, c)

  const drawItems: {
    node: VisualNode
    ageIdx: number
    arrive: number
    drawScale: number
    px: number
    py: number
    wordOpacity: number
    blurY: number
  }[] = []

  for (let i = firstIdx; i <= activeIdx; i++) {
    const node = nodes[i]
    if (node.revealMs > f.time) continue
    const ageIdx = activeIdx - i
    const u = f.quiet ? 1 : clamp((f.time - node.revealMs) / (155 / f.speed))
    const arrive = f.quiet ? 1 : impulse(u)
    const rawRecoil = recoil(u, .26)
    const popScale = f.quiet ? 1 : (rawRecoil > 1 ? 1 + (rawRecoil - 1) * f.impact : mix(impulse(u), rawRecoil, clamp(f.impact, 0, 1)))
    const drawScale = ageIdx === 0
      ? (f.quiet ? 1.04 : mix(.88, 1.04, popScale))
      : ageIdx <= 2
        ? mix(.98, .92, ageIdx - 1)
        : clamp(mix(.90, .82, (ageIdx - 3) / 2))

    // Smooth overlapping phrase dissolve when the next phrase begins
    let cueFade = 1
    let sweepY = 0
    let sweepBlur = 0
    if (node.cueIndex < cue.index) {
      const overCueMs = Math.max(0, f.time - cue.startMs)
      const fadeU = f.quiet ? 1 : smooth(overCueMs / (205 / f.speed))
      const owner = cueByIndex.get(node.cueIndex)
      const overMs = owner ? Math.max(0, f.time - owner.endMs) : overCueMs
      cueFade = f.quiet
        ? clamp(1 - smooth((overMs - 650) / 1000), 0, 1)
        : clamp(1 - fadeU, 0, 1)
      if (!f.quiet) {
        sweepY = fadeU * plan.step * .85 * motion
        sweepBlur = Math.sin(fadeU * Math.PI) * node.size * .32 * blurGain
      }
      if (cueFade <= .005) continue
    }

    const px = node.x * (ageIdx === 0 ? 1 : mix(1, .86, clamp(ageIdx / 4)))
    const py = rail.y + node.y + sweepY + (ageIdx === 0 && !f.quiet ? -node.size * .14 * (1 - arrive) * motion : 0)

    const entryAlpha = mix(node.wordIndex === 0 ? .88 : .56, 1, arrive)
    const ageOpacity = ageIdx === 0
      ? entryAlpha
      : ageIdx <= 2
        ? mix(.84, .62, ageIdx - 1)
        : clamp(mix(.44, .16, (ageIdx - 3) / 2))
    const topClear = clip[1] - (py + node.size * .42 * drawScale)
    const botClear = (py - node.size * .42 * drawScale) - clip[0]
    const clipFade = smooth(topClear / (node.size * .85)) * smooth(botClear / (node.size * .55))
    const wordOpacity = clamp(ageOpacity * cueFade * clipFade)
    if (wordOpacity <= .01) continue

    const wordBlurY = clamp(baseBlurY + sweepBlur + (ageIdx === 0 && !f.quiet ? (1 - arrive) * node.size * .16 * blurGain : 0), 0, node.size * .48)
    drawItems.push({ node, ageIdx, arrive, drawScale, px, py, wordOpacity, blurY: wordBlurY })
  }

  // Persistent calm monochrome ambient silhouette behind the quiet editorial stack
  renderAmbientSilhouette(f, { y: f.y, baseSize: plan.baseSize, clip })

  for (const item of drawItems) {
    const { node, ageIdx, arrive, drawScale, px, py, wordOpacity, blurY } = item
    const face = node.display ? f.heavy : node.isStop ? f.regular : f.medium
    const run = f.atlas.get(node.text, node.size, face, f.dpr, f.overlay)
    const iconSize = node.spec ? node.iconSize * drawScale : 0
    const wordX = node.spec ? px - node.iconSide * iconSize * .24 : px
    const blurVec = blurY > .35 ? ([0, blurY] as const) : undefined
    const inkColor = ageIdx === 0
      ? f.active
      : ageIdx <= 2
        ? f.foreground
        : f.muted

    p.glyph(run, wordX, py, inkColor, {
      scale: drawScale,
      clip,
      opacity: wordOpacity,
      blur: blurVec,
    })

    if (node.spec && node.sign) {
      const halfSpan = Math.max(run.ink.width, run.advance) * .5 * drawScale
      const iconGap = Math.max(8 * f.unit, iconSize * .24)
      const iconX = wordX + run.ink.x * drawScale + node.iconSide * (halfSpan + iconGap + iconSize * .5)
      const iconY = py + run.ink.y * drawScale - (ageIdx === 0 && !f.quiet ? (1 - arrive) * iconSize * .14 * motion : 0)
      const iconOpacity = wordOpacity * (ageIdx === 0 ? .96 : ageIdx <= 2 ? .70 : .42)
      const iconColor = ageIdx === 0 ? f.active : ageIdx <= 2 ? f.foreground : f.muted
      const frac = ageIdx === 0 ? Math.max(.22, arrive) : 1
      f.icon(node.sign, iconX, iconY, iconSize, iconColor, frac, iconOpacity, {
        clip,
        blur: blurVec,
      }, { spec: node.spec, anchor: [wordX, py] })
    }
  }
}

export interface FormattedCodeCue {
  text: string
  tokens: readonly Token[]
  spans: readonly SyntaxSpan[]
}

const CODE_KEYWORD_COLOR = '#72d0ff'
const CODE_ARG_COLOR = '#ffc27a'
const CODE_CONCEPT_COLOR = '#8ce8d0'
const CODE_PUNCT_COLOR = '#8b97b8'
const CODE_ACCENT_VAR_COLOR = '#a6b8ff'
const NON_LATIN_SCRIPT = /[\u0600-\u06FF\u0900-\u097F\u3040-\u9FFF\uAC00-\uD7AF]/u

/**
 * Deterministic seek-invariant pseudo-code syntax rewrite preserving word order and RTL/CJK safety.
 * Token 0 always starts at char index 0 so reveal ratios and cursor tracking never drift.
 */
export function formatCodeCue(cue: Cue, maxFitChars?: number): FormattedCodeCue {
  const isPlainLatin = !cue.rtl && !cue.mixed && !NON_LATIN_SCRIPT.test(cue.text)
  if (!isPlainLatin || cue.tokens.length < 2) {
    return { text: cue.text, tokens: cue.tokens, spans: [] }
  }

  const srcTokens = cue.tokens
  // Freeze approved syntax colors while expanding only illustrated companions.
  const lineSpecs = resolveLineIconSpecs(srcTokens.map(t => t.text), 2, false)
  const buildWith = (useSemi: boolean): FormattedCodeCue => {
    let text = ''
    const tokens: Token[] = []
    const spans: SyntaxSpan[] = []
    const pushToken = (tok: Token, color: string, idx: number) => {
      const from = text.length
      text += tok.text
      const to = text.length
      tokens.push({ ...tok, from, to })
      const effectiveColor = lineSpecs[idx] && idx >= 2 ? CODE_CONCEPT_COLOR : color
      if (effectiveColor !== '#ffffff') spans.push({ from, to, color: effectiveColor })
    }
    const pushOp = (op: string) => {
      const from = text.length
      text += op
      spans.push({ from, to: text.length, color: CODE_PUNCT_COLOR })
    }

    const mode = cue.index % 4
    const n = srcTokens.length
    if (mode === 1 && n >= 3) {
      pushToken(srcTokens[0], CODE_ACCENT_VAR_COLOR, 0)
      pushOp(' = ')
      pushToken(srcTokens[1], CODE_KEYWORD_COLOR, 1)
      pushOp('(')
      for (let i = 2; i < n; i++) {
        if (i > 2) pushOp(', ')
        pushToken(srcTokens[i], CODE_ARG_COLOR, i)
      }
      pushOp(useSemi ? ');' : ')')
    } else if (mode === 2 && n >= 3) {
      pushToken(srcTokens[0], CODE_KEYWORD_COLOR, 0)
      pushOp('.')
      pushToken(srcTokens[1], '#ffffff', 1)
      if (n === 3) {
        pushOp(' => ')
        pushToken(srcTokens[2], CODE_ARG_COLOR, 2)
        if (useSemi) pushOp(';')
      } else {
        pushOp('(')
        pushToken(srcTokens[2], CODE_ARG_COLOR, 2)
        pushOp(') => ')
        for (let i = 3; i < n; i++) {
          if (i > 3) pushOp('.')
          pushToken(srcTokens[i], i === n - 1 ? '#ffffff' : CODE_ARG_COLOR, i)
        }
        if (useSemi) pushOp(';')
      }
    } else if (mode === 3) {
      pushToken(srcTokens[0], CODE_KEYWORD_COLOR, 0)
      pushOp('(')
      pushToken(srcTokens[1], CODE_ARG_COLOR, 1)
      pushOp(')')
      if (n >= 3) {
        pushOp('.')
        pushToken(srcTokens[2], '#ffffff', 2)
        if (n >= 4) {
          pushOp('(')
          for (let i = 3; i < n; i++) {
            if (i > 3) pushOp(', ')
            pushToken(srcTokens[i], CODE_ARG_COLOR, i)
          }
          pushOp(useSemi ? ');' : ')')
        } else if (useSemi) {
          pushOp(';')
        }
      } else if (useSemi) {
        pushOp(';')
      }
    } else {
      pushToken(srcTokens[0], CODE_KEYWORD_COLOR, 0)
      pushOp('.')
      pushToken(srcTokens[1], '#ffffff', 1)
      pushOp('(')
      for (let i = 2; i < n; i++) {
        if (i > 2) pushOp(', ')
        pushToken(srcTokens[i], CODE_ARG_COLOR, i)
      }
      pushOp(useSemi ? ');' : ')')
    }
    return { text, tokens, spans }
  }

  const full = buildWith(true)
  if (maxFitChars && full.text.length > maxFitChars && cue.text.length <= maxFitChars) {
    const compact = buildWith(false)
    if (compact.text.length <= maxFitChars) return compact
    let text = ''
    const tokens: Token[] = []
    const spans: SyntaxSpan[] = []
    for (let i = 0; i < srcTokens.length; i++) {
      if (i > 0) {
        const fromOp = text.length
        text += i === 1 ? '.' : ' '
        if (i === 1) spans.push({ from: fromOp, to: text.length, color: CODE_PUNCT_COLOR })
      }
      const from = text.length
      text += srcTokens[i].text
      const to = text.length
      tokens.push({ ...srcTokens[i], from, to })
      const col = i === 0 ? CODE_KEYWORD_COLOR : i === 1 ? '#ffffff' : CODE_ARG_COLOR
      if (col !== '#ffffff') spans.push({ from, to, color: col })
    }
    return { text, tokens, spans }
  }
  return full
}

interface CodeRowEntry {
  cue: Cue
  row: Row
  tokens: readonly Token[]
  spans: readonly SyntaxSpan[]
  startMs: number
  spec?: IconSpec
  specText?: string
  specStartMs: number
  writing: SyntaxWriting
  registration: number
}

const codeWritingCache = new WeakMap<TextAtlas, WeakMap<Cue, Map<string,SyntaxWriting>>>()
function writingFor(f: Frame, cue: Cue, row: Row, tokens: readonly Token[], size: number, codeFace: Face) {
  let byCue=codeWritingCache.get(f.atlas)
  if(!byCue)codeWritingCache.set(f.atlas,byCue=new WeakMap())
  let cache=byCue.get(cue)
  if(!cache)byCue.set(cue,cache=new Map())
  const key=`${row.from}/${row.to}/${row.text}/${size}/${f.speed}/${f.atlas.revision}/${codeFace.css}/${codeFace.weight}`
  let plan=cache.get(key)
  if(!plan) {
    plan=syntaxEvents(row.text,row.from,tokens,f.speed,s=>f.atlas.width(s,size,codeFace))
    if(cache.size>=80)cache.clear()
    cache.set(key,plan)
  }
  return plan
}

export function code(f: Frame, annotated = false) {
  const { p } = f
  const config=syntaxParameters(f.options.syntaxMotion)
  const entryConfig=entryParameters(f.options.syntaxEntry)
  const layout=f.options.syntaxLayout
  const codeFace: Face=layout?.fontFamily||layout?.fontWeight
    ? {css:layout.fontFamily||mono.css,weight:layout.fontWeight??mono.weight}:mono

  const size = Math.min(f.em(34), f.h * .096)
  const lineH = size * (layout?.lineSpacing??1.44)
  const iconReserve = annotated ? size * 1.15 : 0
  const maxWidth = Math.min(f.lane * .78, 520 * f.unit) - iconReserve
  const charW = Math.max(1, f.atlas.width('M', size, codeFace))
  const maxFitChars = Math.floor(maxWidth / charW)
  const maxIcons = clamp(Math.round(2 * (f.options.illustrationDensity ?? 1)), 0, 3)
  const cues = contiguousCueRun(f.cues, f.cue.index, f.time, () => true, 4, 8000, 2600)

  const entries: CodeRowEntry[] = []
  for (const c of cues) {
    const formatted = formatCodeCue(c, maxFitChars)
    const rows = f.atlas.rows(formatted.text, size, codeFace, maxWidth, 'codestyle')
    const cueSpecs = annotated ? resolveLineIconSpecs(formatted.tokens.map(t => t.text), maxIcons) : []
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i]
      const firstTok = formatted.tokens.find(t => t.to > r.from && t.from < r.to)
      const writing=writingFor(f,c,r,formatted.tokens,size,codeFace)
      const startMs = f.quiet
        ? Math.min(...writing.events.map(e=>e.onset),firstTok?.startMs ?? c.startMs)
        : writing.start
      const rowSpans: SyntaxSpan[] = []
      for (const s of formatted.spans) {
        const a = Math.max(s.from, r.from)
        const b = Math.min(s.to, r.to)
        if (b > a) rowSpans.push({ from: a - r.from, to: b - r.from, color: s.color })
      }
      let spec: IconSpec | undefined
      let specText: string | undefined
      let specStartMs = c.startMs
      if (annotated) {
        for (let ti = 0; ti < formatted.tokens.length; ti++) {
          const tok = formatted.tokens[ti]
          if (tok.to <= r.from || tok.from >= r.to) continue
          if (cueSpecs[ti]) {
            spec = cueSpecs[ti]
            specText = tok.text
            specStartMs = tok.startMs
            break
          }
        }
      }
      entries.push({
        cue: c,
        row: r,
        tokens: formatted.tokens,
        spans: rowSpans,
        startMs,
        spec,
        specText,
        specStartMs,
        writing,
        registration: ((hash(c.text)%997)/996-.5)*size*1.2,
      })
    }
  }
  if (!entries.length) return

  let activeIdx=0
  for(let i=0;i<entries.length;i++)if(entries[i].startMs<=f.time)activeIdx=i

  const clip = [f.y - lineH * 2.3, f.y + lineH * 2.85] as const
  const baseLineY = f.y - lineH * .52
  const firstIdx = Math.max(0, activeIdx - 2)
  const eyeZ=f.h/(2*Math.tan(Math.PI/10))
  const poseRows=entries.map(e=>({start:e.startMs,registration:e.registration,writing:e.writing,spanMs:e.cue.endMs-e.cue.startMs}))
  const poseConfig={...config,entryMs:config.entryMs/f.speed,turnoverMs:config.turnoverMs/f.speed}
  const poseAt=(t:number)=>syntaxPose(poseRows,activeIdx,t,size,lineH,eyeZ,poseConfig,f.motion,f.curvature)
  const cameraTime=Number.isFinite(f.options.syntaxFreezeMs)?f.options.syntaxFreezeMs!:f.time
  const pose=poseAt(cameraTime), prior=poseAt(f.options.syntaxFreezeMs===undefined?f.time-8:cameraTime)
  if(layout&&!f.quiet)for(const point of [pose,prior]){
    point.position=[point.position[0]+(layout.x??0),point.position[1]+(layout.y??0),point.position[2]+(layout.z??0)]
    point.rotation=[point.rotation[0]+(layout.pitch??0),point.rotation[1]+(layout.yaw??0),point.rotation[2]+(layout.roll??0)]
  }
  p.root.rotation.set(...pose.rotation)
  p.root.position.set(...pose.position)

  for (let i = firstIdx; i <= activeIdx; i++) {
    const entry = entries[i]
    const age = activeIdx - i
    const isHistory = age > 0 && (entry.cue !== f.cue || f.cue.timed)
    const py = baseLineY + age * lineH
    const z = -age*pose.depth
    const row = entry.row
    const c = entry.cue
    const run = f.atlas.getColored?.(row.text, size, codeFace, f.dpr, entry.spans, f.overlay)
      ?? f.atlas.get(row.text, size, codeFace, f.dpr, f.overlay)
    const pad = run.padding ?? 4
    const iconSize = entry.spec ? Math.min(size * .86, 30 * f.unit) : 0
    const align=layout?.alignment==='left'?(-maxWidth+run.advance)*.5:layout?.alignment==='right'?(maxWidth-run.advance)*.5:0
    const textCx = align+(entry.spec ? iconSize * .56 : 0) + (f.quiet ? 0 : entry.registration*config.lateral*Math.min(f.motion,1.15))
    const projected=syntaxProject([textCx,py,z],pose,eyeZ)
    const before=syntaxProject([textCx,py,z],prior,eyeZ)
    const shutter=f.blurGain()*config.directionalBlur*2
    const blur=[clamp((projected[0]-before[0])*shutter,-size*.2,size*.2),
      clamp((projected[1]-before[1])*shutter,-size*.25,size*.25)] as const
    const spatialAge=f.quiet?age:Math.max(0,age+pose.lag)
    const writingPlan=entryWriting(entry.writing,entryConfig,f.speed)
    const sample=sampleSyntaxWriting(writingPlan,f.time,entryConfig.duration,entryConfig.damping,f.quiet)
    let paintRun=run, paintCx=textCx, wholeScale=entryConfig.finalScale, entrySoftness=0
    let visibleWidth=sample.width
    if(entry.writing.complex) {
      // Shape a whole allowed prefix only at source/presentation token events.
      // Never split Arabic/Indic/CJK/ligature textures into individual characters.
      const owned=entry.tokens.filter(t=>t.startMs<=f.time&&t.to>row.from&&t.from<row.to)
      const lastOwned=owned.at(-1)
      const duration=lastOwned?Math.min(Math.max(80,lastOwned.endMs-lastOwned.startMs),
        Math.max(90,safePieces(lastOwned.text).length*42)/f.speed):Infinity
      const suffixAllowed=lastOwned===entry.tokens.at(-1)
        && !!lastOwned && (f.quiet||f.time>=lastOwned.startMs+duration)
      const end=suffixAllowed?row.text.length:clamp((lastOwned?.to ?? row.from)-row.from,0,row.text.length)
      const prefix=row.text.slice(0,end)
      paintRun=f.atlas.getColored?.(prefix,size,codeFace,f.dpr,entry.spans,f.overlay)
        ?? f.atlas.get(prefix,size,codeFace,f.dpr,f.overlay)
      visibleWidth=paintRun.advance
      const ageMs=f.time-(owned.at(-1)?.startMs ?? entry.startMs)
      const phase=entryPhase(ageMs,entryConfig,f.speed)
      wholeScale=isHistory||f.quiet?entryConfig.finalScale:phase.scale
      entrySoftness=isHistory||f.low||f.quiet?0:phase.softness*.2
      paintCx=c.rtl||c.mixed ? textCx+run.advance*.5-paintRun.advance*.5*wholeScale
        :textCx-run.advance*.5+paintRun.advance*.5*wholeScale
    }

    if (isHistory) {
      // Progressive bokeh blur tiers across predecessor rows (>= 45% sharpness drop via mip bias + halo)
      const histOpacity = Math.pow(layout?.historyOpacity??.52,spatialAge)
      const softness = f.low ? 0 : clamp(spatialAge*.58*config.historyDefocus,0,.94)
      p.glyph(paintRun, paintCx, py, age === 1 ? f.foreground : f.muted, {
        clip,
        z,
        blur,
        scale:entryConfig.finalScale,
        reveal:entry.writing.complex||sample.end>=row.text.length?1:clamp((pad+sample.width+.6)/run.width),
        opacity: histOpacity,
        softness,
      })
      if (entry.spec && entry.specText && f.time >= entry.specStartMs) {
        const iconX = textCx - run.advance * .5 - iconSize * .74
        f.icon(entry.specText, iconX, py + run.ink.y, iconSize, f.backing, 1, histOpacity * .9, { clip, softness, z, blur }, { spec: entry.spec, anchor: [textCx, py] })
      }
      continue
    }

    // Active typing fragment: zero future ink leak + crimson block caret <= 0.25 em past visible glyph
    let reveal: number | undefined
    const revealedW = visibleWidth
    const showCaret = i === activeIdx
    const owner=entry.tokens.filter(t=>t.startMs<=f.time&&t.to>row.from&&t.from<row.to).at(-1)
    const ownerDuration=owner?Math.min(Math.max(80,owner.endMs-owner.startMs),Math.max(90,safePieces(owner.text).length*42)/f.speed):Infinity
    const typingDone=f.quiet||!!owner&&f.time>=owner.startMs+ownerDuration
    reveal=sample.width>0?clamp((pad+sample.width+.6)/run.width):0
    if(entry.writing.complex)reveal=visibleWidth>0?1:0
    const arriving=writingPlan.events
      .filter(e=>e.at<=f.time&&f.time-e.at<entryConfig.duration/f.speed).slice(-MAX_WRITING_CELLS)
    const writing= !f.quiet&&!entry.writing.complex ? arriving.map(e=>{
        const phase=entryPhase(f.time-e.at,entryConfig,f.speed)
        return {from:(pad+e.left)/run.width,to:(pad+e.right)/run.width,
          scale:phase.scale/entryConfig.finalScale,opacity:phase.opacity,
          softness:f.low?0:phase.softness,x:phase.x*size/run.width,y:phase.y*size/run.height}
      }):undefined

    if (reveal === undefined || reveal > .001) {
      p.glyph(paintRun, paintCx, py, f.active, {
        clip,
        z,
        blur,
        writing,
        scale:wholeScale,
        softness:entrySoftness,
        opacity: 1,
        reveal,
      })
    }

    if (entry.spec && entry.specText && f.time >= entry.specStartMs) {
      const iconX = textCx - run.advance * .5 - iconSize * .74
      const motifProg = c.timed ? Math.max(.22, settle(f.advance(125, entry.specStartMs))) : 1
      f.icon(entry.specText, iconX, py + run.ink.y, iconSize, f.backing, motifProg, .95, { clip, z, blur }, { spec: entry.spec, anchor: [textCx, py] })
    }

    if (showCaret) {
      const caretW = clamp(size * .58, 12 * f.unit, 26 * f.unit)
      const caretH = size * 1.18
      const gap = size * .07
      // Follow the final arriving cell's transformed edge, not its final slot.
      const endpoint=arriving.at(-1)
      const phase=endpoint&&!f.quiet&&!entry.writing.complex?entryPhase(f.time-endpoint.at,entryConfig,f.speed):undefined
      const endpointWidth=endpoint&&phase
        ? endpoint.right+(endpoint.right-endpoint.left)*.5*(phase.scale/entryConfig.finalScale-1)+phase.x*size
        : revealedW
      const glyphRightX = c.rtl || c.mixed
        ? paintCx - paintRun.advance * .5*wholeScale - gap - caretW * .5
        : (entry.writing.complex ? paintCx+paintRun.advance*.5*wholeScale : textCx-run.advance*.5*wholeScale+endpointWidth*wholeScale) + gap + caretW*.5
      const blink = f.quiet || !typingDone
        ? .94
        : .58 + .36 * Math.cos((f.time - (f.token?.startMs ?? entry.startMs)) * Math.PI / 460)
      p.card(glyphRightX, py + run.ink.y * .45+(phase?.y??0)*size*wholeScale, caretW, caretH, '#ff2b3a', {
        clip,
        z,
        blur,
        opacity: blink,
        accent: '#ff7b85',
        border: 1.4 * clamp(f.accentIntensity, .25, 1.5),
        fill: .96,
        sheen: .22 * f.accentIntensity,
        glow: .55 * f.accentIntensity,
        radius: 2.2 * f.unit,
      })
    }
  }
}
