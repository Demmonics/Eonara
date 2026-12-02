import { bookSpineSlope, bookSpineZ } from './heroGeometry'
import type { Frame } from './frame'
import { face, type Face, type Row } from './text'
import { clamp, cueWindow, mix, settle, smooth, type Token } from './timeline'

const BOOK_SERIF = '"Playfair Display", Georgia, "Times New Roman", serif'

function resolveBookFaces(f: Frame): { regular: Face; medium: Face; heavy: Face } {
  const custom = f.options.font?.trim()
  const isCustom = !!custom && (
    custom.startsWith('Eonara Imported ') || custom.startsWith('LyricMotion Imported ')
    || (custom !== 'Inter Variable' && custom !== 'Segoe UI Variable')
  )
  if (isCustom) return { regular: f.regular, medium: f.medium, heavy: f.heavy }
  const offset = (Number.isFinite(f.options.weight) ? f.options.weight! : 600) - 600
  return {
    regular: face(BOOK_SERIF, clamp(420 + offset, 300, 800)),
    medium: face(BOOK_SERIF, clamp(510 + offset, 350, 850)),
    heavy: face(BOOK_SERIF, clamp(640 + offset, 400, 900)),
  }
}

export function bookWriting(f: Frame) {
  const p = f.p
  const impacts = f.quiet ? 0 : clamp(f.impact, 0, 1.5)
  const curv = f.quiet ? 0 : clamp(f.curvature, 0, 1.5)
  const accentAmt = clamp(f.accentIntensity, 0, 1.5)

  // Open codex geometry calibrated across 16:10, 16:9, compact desktop, and mobile portrait
  const spreadW = clamp(f.w * (f.overlay ? 0.85 : 0.82), 256, Math.min(f.w * 0.88, f.h * 1.42))
  const spreadH = clamp(f.h * (f.overlay ? 0.62 : 0.59), 196, Math.min(f.h * 0.66, spreadW * 0.62))
  const bookY = f.overlay ? f.y : f.y - spreadH * 0.055
  const bookZ = -14

  const gutterDepth = (f.quiet ? 6 : 13) * clamp(0.4 + 0.6 * curv, 0.25, 1.4)
  const archHeight = (f.quiet ? 5 : 17) * clamp(0.4 + 0.6 * curv, 0.25, 1.4)
  const deskTiltX = f.quiet ? 0 : 0.19 * clamp(0.45 + 0.55 * curv, 0.25, 1.35)
  const cosX = Math.cos(deskTiltX)
  const sinX = Math.sin(deskTiltX)

  const overCueMs = f.time - f.cue.startMs
  const turnDur = 520 / f.speed
  const hasTurn = !f.quiet && f.cue.index > 0 && overCueMs >= 0 && overCueMs < turnDur
  const curlProgress = hasTurn ? smooth(overCueMs / turnDur) : 0
  const flipDir: 1 | -1 = f.cue.rtl ? -1 : 1

  // Base hardcover open spread (48x24 subdivided spine crease + cotton grain)
  p.bookPage(0, bookY, spreadW, spreadH, f.foreground, {
    accent: f.active,
    z: bookZ,
    rotX: deskTiltX,
    gutterDepth,
    archHeight,
    mode: 'spread',
    overlay: f.overlay,
    curlProgress,
    flipDir,
    ribbon: !f.overlay,
    opacity: f.overlay ? 0.96 : 1,
  })

  // Deterministic conical page curl during stanza transitions
  if (hasTurn && curlProgress > 0.005 && curlProgress < 0.995) {
    const pageW = spreadW * 0.478
    const pageH = spreadH * 0.938
    p.bookPage(0, bookY, pageW, pageH, f.foreground, {
      accent: f.active,
      z: bookZ + 1.5,
      rotX: deskTiltX,
      gutterDepth,
      archHeight,
      mode: 'curl',
      overlay: f.overlay,
      curlProgress,
      flipDir,
      opacity: f.overlay ? 0.88 : 0.98,
    })
  }

  const projectOnPage = (lx: number, ly: number, zOffset = 5) => {
    const u = lx / Math.max(1, spreadW * 0.5)
    const zPage = bookSpineZ(u, gutterDepth, archHeight) + zOffset
    const slope = bookSpineSlope(u, gutterDepth, archHeight) / Math.max(1, spreadW * 0.5)
    const rotY = f.quiet ? 0 : clamp(-Math.atan(slope) * 0.65, -0.26, 0.26)
    return {
      x: lx,
      y: bookY + ly * cosX - zPage * sinX,
      z: bookZ + ly * sinX + zPage * cosX,
      rotY,
    }
  }

  // Ink palette: high-contrast charcoal on warm cotton cream (studio) or crisp cream on smoked parchment (overlay)
  const dryInk = f.overlay ? f.foreground : '#1e1b18'
  const settledInk = f.overlay ? f.muted : '#3a322b'
  const pendingInk = f.overlay ? f.muted : '#5e5246'
  const rubricInk = f.overlay ? f.active : '#8b2619'
  const headerInk = f.overlay ? f.muted : '#6d5e4e'

  const { regular: serifReg, medium: serifMed, heavy: serifHeavy } = resolveBookFaces(f)

  // Left/right folio assignments mirror cleanly for RTL scripts
  const activeCenterX = (f.cue.rtl ? -1 : 1) * spreadW * 0.258
  const histCenterX = (f.cue.rtl ? 1 : -1) * spreadW * 0.258
  const colW = spreadW * 0.368

  const activeSize = clamp(f.em(32), 14, Math.min(spreadH * 0.088, colW * 0.142, 38))
  const histSize = clamp(f.em(20), 11, activeSize * 0.66)
  const hdrSize = clamp(activeSize * 0.42, 10, 15)

  const topLineY = spreadH * 0.295
  const visible = cueWindow(f.cues, f.cue.index, f.time, 3, 9_000)

  // Editorial section header markers on both folio pages
  const secNum = String(f.cue.index + 1).padStart(2, '0')
  const hdrLeft = projectOnPage(histCenterX, spreadH * 0.375, 5)
  const hdrRight = projectOnPage(activeCenterX, spreadH * 0.375, 5)
  const pageRevealAlpha = hasTurn ? mix(0.55, 1, smooth((curlProgress - 0.18) / 0.62)) : 1

  const versNum = f.cue.index > 0 ? String(f.cue.index).padStart(2, '0') : '00'
  const versoHeaderRun = f.run(`§ ${versNum}`, hdrSize, serifReg, colW * 0.7, false)
  p.glyph(versoHeaderRun, hdrLeft.x, hdrLeft.y, headerInk, {
    z: hdrLeft.z,
    rotX: deskTiltX,
    rotY: hdrLeft.rotY,
    opacity: 0.72,
  })

  const rectoHeaderRun = f.run(`§ ${secNum}`, hdrSize, serifHeavy, colW * 0.7, false)
  p.glyph(rectoHeaderRun, hdrRight.x, hdrRight.y, rubricInk, {
    z: hdrRight.z,
    rotX: deskTiltX,
    rotY: hdrRight.rotY,
    opacity: 0.85 * pageRevealAlpha,
  })

  // Settled Verso History Cues (older lines printed on opposite leaf)
  const historyCues = visible.filter(c => c !== f.cue)
  let histCursorY = topLineY - activeSize * 0.2
  for (let i = historyCues.length - 1; i >= 0; i--) {
    const hCue = historyCues[i]
    const ageRank = f.cue.index - hCue.index
    const histFade = clamp(0.84 - (ageRank - 1) * 0.26, 0.34, 0.84) * (1 - smooth((f.time - hCue.endMs - 6000) / 2600))
    if (histFade <= 0.04 || histCursorY < -spreadH * 0.32) continue

    const hRows = f.page(hCue, f.rows(hCue, histSize, colW, serifReg, 'book-writing'), 2)
    const hStep = histSize * 1.32
    hRows.forEach((row: Row) => {
      if (histCursorY < -spreadH * 0.34) return
      const run = f.run(row.text, histSize, serifReg, colW, false)
      const pt = projectOnPage(histCenterX, histCursorY, 5)
      p.glyph(run, pt.x, pt.y, settledInk, {
        z: pt.z,
        rotX: deskTiltX,
        rotY: pt.rotY,
        opacity: histFade,
      })
      histCursorY -= hStep
    })
    histCursorY -= histSize * 0.65
  }

  // Active Stanza (Recto for LTR, Verso for RTL)
  const activeRows = f.page(f.cue, f.rows(f.cue, activeSize, colW, serifHeavy, 'book-writing'), 4)
  const activeStep = activeSize * 1.36
  const startActiveY = topLineY - activeSize * 0.35

  // Intact whole-run reveal for RTL, mixed-direction, or untimed lines
  if (f.cue.rtl || f.cue.mixed || !f.cue.timed || !f.cue.tokens.length) {
    activeRows.forEach((row: Row, rIdx: number) => {
      const ly = startActiveY - rIdx * activeStep
      const run = f.run(row.text, activeSize, serifHeavy, colW, false)
      const pt = projectOnPage(activeCenterX, ly, 6)
      const dur = Math.max(220, (f.cue.endMs - f.cue.startMs) / Math.max(1, activeRows.length))
      const rowU = f.quiet ? 1 : clamp((f.time - (f.cue.startMs + rIdx * dur * 0.72)) / Math.max(160, dur))
      p.glyph(run, pt.x, pt.y, dryInk, {
        z: pt.z,
        rotX: deskTiltX,
        rotY: pt.rotY,
        opacity: pageRevealAlpha * (f.quiet ? 1 : clamp(0.42 + 0.58 * rowU)),
        reveal: f.quiet || f.cue.mixed ? 1 : f.cue.rtl ? (rowU >= 0.995 ? 1 : -clamp(1 - clamp(0.18 + 0.82 * rowU), 0.01, 0.99)) : clamp(0.18 + 0.82 * rowU),
        accent: rubricInk,
      })
    })
    return
  }

  // Timed LTR stanza: left-aligned poetic typesetting + wet-to-dry ink write sweep
  const spaceW = f.atlas.width(' ', activeSize, serifHeavy)
  const activeTok = f.token
  const activeIdx = activeTok ? activeTok.tokenIndex : -1

  activeRows.forEach((row: Row, rIdx: number) => {
    const baseLy = startActiveY - rIdx * activeStep
    const rowTokens: Token[] = f.cue.tokens.filter(t => t.from < row.to && t.to > row.from)
    if (!rowTokens.length) {
      const run = f.run(row.text, activeSize, serifHeavy, colW, false)
      const pt = projectOnPage(activeCenterX, baseLy, 6)
      p.glyph(run, pt.x, pt.y, dryInk, { z: pt.z, rotX: deskTiltX, rotY: pt.rotY, opacity: pageRevealAlpha })
      return
    }

    const activeLocalIdx = activeTok ? rowTokens.findIndex(tok => tok === activeTok || tok.tokenIndex === activeIdx) : -1
    const faces: Face[] = rowTokens.map((tok, idx) => (idx === activeLocalIdx || f.time >= tok.startMs ? serifHeavy : serifMed))
    const widths = rowTokens.map((tok, idx) => f.atlas.width(tok.text, activeSize, faces[idx]))
    const gap = Math.max(spaceW * 1.08, 6 * f.unit)
    const totalW = widths.reduce((sum, w) => sum + w, 0) + gap * Math.max(0, rowTokens.length - 1)
    const fitScale = Math.min(1, colW / Math.max(1, totalW))
    const wordSize = Math.max(12, activeSize * fitScale)
    const scaledGap = gap * fitScale
    let cursorLx = activeCenterX - colW * 0.48

    rowTokens.forEach((tok, idx) => {
      const w = widths[idx] * fitScale
      const wordLx = cursorLx + w * 0.5
      cursorLx += w + scaledGap

      const started = f.quiet || f.time >= tok.startMs
      const isCurrent = idx === activeLocalIdx
      const spoken = f.time >= tok.endMs
      const dt = f.time - tok.startMs
      const tokDur = Math.max(120, (tok.endMs - tok.startMs) / f.speed)
      const writeU = f.quiet ? 1 : started ? clamp(dt / tokDur) : 0
      const dryU = f.quiet ? 1 : started ? clamp(dt / (460 / f.speed)) : 0
      const reveal = !started ? 1 : f.quiet ? 1 : isCurrent ? clamp(0.18 + 0.82 * smooth(writeU), 0.18, 1) : 1

      const run = f.run(tok.text, wordSize, faces[idx], colW, false)
      const wordPt = projectOnPage(wordLx, baseLy, isCurrent ? 8 : 6)

      const color = isCurrent
        ? rubricInk
        : started
          ? dryInk
          : pendingInk
      const opacity = pageRevealAlpha * (!started ? 0.36 : isCurrent ? 1.0 : spoken ? 0.96 : 0.82)
      const scale = isCurrent && !f.quiet ? mix(1.045, 1.0, settle(dryU)) * (1 + 0.025 * (impacts - 1)) : 1

      p.glyph(run, wordPt.x, wordPt.y, color, {
        z: wordPt.z,
        rotX: deskTiltX,
        rotY: wordPt.rotY,
        scale: clamp(scale, 0.96, 1.08),
        opacity,
        reveal,
        accent: rubricInk,
      })

      // Delicate warm golden fountain-pen nib highlight tracking current ink stroke edge
      if (!f.quiet && !f.low && isCurrent && accentAmt > 0.05 && writeU > 0.02 && writeU < 0.99) {
        const tipLx = wordLx - w * 0.5 + w * reveal
        const tipPt = projectOnPage(tipLx, baseLy - wordSize * 0.18, 10)
        const nibR = clamp(wordSize * 0.14, 3.2, 6.2)
        p.card(tipPt.x, tipPt.y, nibR * 2, nibR * 2, f.active, {
          z: tipPt.z,
          rotX: deskTiltX,
          rotY: tipPt.rotY,
          radius: nibR * 2,
          fill: 0.95,
          glow: 0.92 * accentAmt,
          accent: rubricInk,
          opacity: pageRevealAlpha * 0.92,
        })
      }
    })
  })
}
