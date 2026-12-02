import type { Frame } from './frame'
import type { GlyphPaint } from './painter'
import type { Face, Row, Run } from './text'
import { clamp, cueWindow, hash, mix, overshootImpulse, rand, settle, smooth, type Token } from './timeline'

const DENSE_SCRIPT_RE = /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af\u0900-\u097f\u0600-\u06ff\u0590-\u05ff]/u

function computeSdfSafe(f: Frame, run: Run, spread = 12) {
  return typeof f.atlas.ensureInkSdf === 'function' ? f.atlas.ensureInkSdf(run, spread) : run.texture
}

export function ink(f: Frame) {
  const p = f.p
  const impacts = f.quiet ? 0 : clamp(f.impact, 0, 1.5)
  const accentAmt = clamp(f.accentIntensity, 0, 1.5)
  const curv = f.quiet ? 0 : clamp(f.curvature, 0, 1.5)
  const visible = cueWindow(f.cues, f.cue.index, f.time, 3, 9_000)

  const laneW = Math.min(f.w * (f.overlay ? 0.86 : 0.78), 960 * f.unit)
  const activeSize = clamp(f.em(56), 22, Math.min(f.h * 0.112, 74))
  const histSize = clamp(f.em(32), 14, Math.min(f.h * 0.062, 42))

  const activeRows = f.page(f.cue, f.rows(f.cue, activeSize, laneW, f.heavy, 'ink'), 3)
  const activeStep = activeSize * 1.24
  const activeBlockH = activeRows.length * activeStep



  for (const cue of visible) {
    const isActive = cue === f.cue
    const ageRank = f.cue.index - cue.index
    const denseFactor = DENSE_SCRIPT_RE.test(cue.text) ? 0.42 : 1.0

    if (!isActive) {
      const retireU = f.quiet ? 1 : settle((f.time - f.cue.startMs) / (340 / f.speed))
      const slotOffset = Math.max(1, ageRank) - 1 + retireU
      const histY = f.y + activeBlockH * 0.56 + histSize * 0.95 + slotOffset * histSize * 1.65
      if (histY > f.y + f.h * 0.44) continue
      const histFade = clamp(0.42 - (ageRank - 1) * 0.11, 0.14, 0.42) * (1 - smooth((f.time - cue.endMs - 6000) / 2600))
      if (histFade <= 0.02) continue

      const rows = f.page(cue, f.rows(cue, histSize, laneW * 0.92, f.regular, 'ink'), 2)
      const hStep = histSize * 1.2
      const hTotal = (rows.length - 1) * hStep
      rows.forEach((row: Row, rIdx: number) => {
        const ry = histY + (hTotal * 0.5 - rIdx * hStep)
        const run = f.run(row.text, histSize, f.regular, laneW * 0.92)
        const sdf = computeSdfSafe(f, run, 10)
        p.glyph(run, 0, ry, f.muted, {
          opacity: histFade,
          z: -16 - ageRank * 4,
          softness: f.quiet ? 0 : clamp(0.14 + (ageRank - 1) * 0.12, 0, 0.48),
          inkBleed: {
            sdfMap: sdf,
            age: 1,
            bleed: f.quiet ? 0 : 0.24 * denseFactor,
            wetRim: f.quiet ? 0 : 0.18,
            edgeColor: f.backing,
          },
        })
      })
      continue
    }

    // Active cue presentation
    const totalH = (activeRows.length - 1) * activeStep
    const rowLeadDur = Math.max(240, (cue.endMs - cue.startMs) / Math.max(1, activeRows.length))

    // RTL, mixed-script, or untimed cues: preserve intact shaping on whole runs
    if (cue.rtl || cue.mixed || !cue.timed || !cue.tokens.length) {
      activeRows.forEach((row: Row, rIdx: number) => {
        const ry = f.y + (totalH * 0.5 - rIdx * activeStep)
        const run = f.run(row.text, activeSize, f.heavy, laneW)
        const sdf = computeSdfSafe(f, run, 12)
        const rowStart = cue.startMs + rIdx * rowLeadDur * 0.72
        const uBloom = f.quiet ? 1 : clamp((f.time - rowStart) / (460 / f.speed))
        const edgeMix = clamp(0.45 + 0.45 * accentAmt, 0, 1.2)
        const paint: GlyphPaint = {
          z: 8,
          scale: f.quiet ? 1 : mix(1.06, 1.0, settle(uBloom)),
          opacity: f.quiet ? 1 : smooth(uBloom * 2.1),
          accent: f.active,
          inkBleed: {
            sdfMap: sdf,
            age: f.quiet ? 1 : uBloom,
            bleed: f.quiet ? 0 : (0.68 + 0.28 * impacts) * denseFactor,
            wetRim: f.quiet ? 0 : 0.85 * edgeMix,
            edgeColor: f.backing,
          },
        }
        p.glyph(run, 0, ry, f.foreground, paint)
      })
      continue
    }

    // Timed LTR cue: per-token capillary bloom, organic paper fiber tendrils, and splatter droplets
    const spaceW = f.atlas.width(' ', activeSize, f.heavy)
    const activeTok = f.token
    const activeIdx = activeTok ? activeTok.tokenIndex : -1
    const zeta = clamp(0.71 - 0.10 * clamp(impacts - 0.5, 0, 1), 0.58, 0.82)

    activeRows.forEach((row: Row, rIdx: number) => {
      const baseRy = f.y + (totalH * 0.5 - rIdx * activeStep)
      const rowTokens: Token[] = cue.tokens.filter(t => t.from < row.to && t.to > row.from)
      if (!rowTokens.length) {
        const run = f.run(row.text, activeSize, f.heavy, laneW)
        const sdf = computeSdfSafe(f, run, 12)
        p.glyph(run, 0, baseRy, f.foreground, {
          z: 4,
          inkBleed: { sdfMap: sdf, age: 1, bleed: 0.16 * denseFactor, wetRim: 0.15, edgeColor: f.backing },
        })
        return
      }

      const activeLocalIdx = activeTok ? rowTokens.findIndex(tok => tok === activeTok || tok.tokenIndex === activeIdx) : -1
      const faces: Face[] = rowTokens.map((tok, idx) => {
        const isBig = idx === activeLocalIdx || f.time >= tok.startMs
        return isBig ? f.heavy : f.medium
      })
      const widths = rowTokens.map((tok, idx) => f.atlas.width(tok.text, activeSize, faces[idx]))
      const gap = Math.max(spaceW * 1.22, 11 * f.unit)
      const totalW = widths.reduce((sum, w) => sum + w, 0) + gap * Math.max(0, rowTokens.length - 1)
      const fitScale = Math.min(1, laneW / Math.max(1, totalW))
      const wordSize = Math.max(14, activeSize * fitScale)
      const scaledGap = gap * fitScale
      let cursorX = -totalW * fitScale * 0.5

      rowTokens.forEach((tok, idx) => {
        const w = widths[idx] * fitScale
        const wx = cursorX + w * 0.5
        cursorX += w + scaledGap

        const tokSeed = hash(`${cue.id}:${tok.tokenIndex}:${tok.text}`)
        const started = f.quiet || f.time >= tok.startMs
        const isCurrent = idx === activeLocalIdx
        const spoken = f.time >= tok.endMs
        const dt = f.time - tok.startMs
        const uBloom = f.quiet ? 1 : started ? clamp(dt / (420 / f.speed)) : 1
        const uPop = f.quiet ? 1 : started ? overshootImpulse(clamp(dt / (300 / f.speed)), zeta) : 0

        const run = f.run(tok.text, wordSize, faces[idx], laneW)
        const sdf = computeSdfSafe(f, run, 12)

        const wordScale = started
          ? (f.quiet ? 1 : mix(1.09, isCurrent ? 1 + 0.045 * uPop * impacts : 1.0, settle(uBloom)))
          : 0.96
        const driftY = f.quiet || !started ? 0 : (1 - settle(uBloom)) * -6 * f.unit * impacts
        const wobbleAng = f.quiet ? 0 : (rand(tokSeed, 1) - 0.5) * 0.022 * curv
        const wy = baseRy + (isCurrent ? 2.5 * f.unit * impacts : 0) + driftY

        const wordOpacity = !started
          ? 0.34
          : isCurrent
            ? 1.0
            : spoken
              ? 0.94
              : 0.72

        const color = isCurrent
          ? f.active
          : started
            ? f.foreground
            : f.muted

        const bleed = !started || f.quiet
          ? 0.10 * denseFactor
          : spoken
            ? 0.28 * denseFactor
            : (0.76 + 0.28 * impacts) * denseFactor
        const wetRim = !started || f.quiet
          ? 0.12
          : spoken
            ? 0.20
            : 0.95 * (0.45 + 0.55 * accentAmt)

        p.glyph(run, wx, wy, color, {
          z: isCurrent ? 14 : started ? 6 : 0,
          scale: wordScale,
          angle: wobbleAng,
          opacity: wordOpacity,
          accent: f.active,
          inkBleed: {
            sdfMap: sdf,
            age: !started || f.quiet ? 1 : uBloom,
            bleed,
            wetRim,
            edgeColor: f.backing,
          },
        })

        // Deterministic beat-synced watercolor splatter droplets around active/recent words
        if (!f.quiet && !f.overlay && !f.low && started && dt >= 0 && dt <= 760 / f.speed) {
          const dropU = clamp(dt / (760 / f.speed))
          const grow = 1 - Math.exp(-7 * dropU)
          const dropFade = (1 - smooth((dropU - 0.42) / 0.58)) * clamp(0.45 + 0.55 * accentAmt, 0.2, 1.2)
          if (dropFade > 0.02) {
            const halfW = Math.max(wordSize * 0.4, w * 0.52)
            const halfH = wordSize * 0.52
            for (let d = 0; d < 4; d++) {
              const theta = rand(tokSeed ^ (d * 97), d + 3) * Math.PI * 2
              const lobe = 1 + 0.32 * Math.sin(5 * theta + d * 1.7)
              const radialDist = (0.78 + 0.65 * rand(tokSeed ^ (d * 211), d + 9)) * (0.45 + 0.55 * grow)
              const dx = wx + Math.cos(theta) * halfW * radialDist
              const dy = wy + Math.sin(theta) * halfH * radialDist
              const rDrop = (2.6 + 3.8 * rand(tokSeed ^ (d * 409), d + 13)) * lobe * grow * f.unit * (0.7 + 0.3 * impacts)
              p.card(dx, dy, rDrop * 2, rDrop * 2, d % 2 === 0 ? f.backing : f.active, {
                radius: rDrop * 2,
                fill: 0.24,
                border: 0.88,
                glow: 0.68 * accentAmt,
                accent: f.active,
                opacity: dropFade * 0.82,
                z: 4,
              })
            }
          }
        }
      })
    })
  }
}
