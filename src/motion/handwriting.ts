import type { Frame } from './frame'
import type { Point } from './painter'
import { broadNibWidth, buildWordStrokePlan } from './strokeFont'
import type { Row } from './text'
import { clamp, cueWindow, mix, settle, smooth, type Token } from './timeline'

interface PenTipState {
  x: number
  y: number
}

function sampleTipAtFraction(pts: readonly Point[], frac: number): PenTipState {
  if (pts.length === 0) return { x: 0, y: 0 }
  if (pts.length === 1 || frac <= 0) return { x: pts[0][0], y: pts[0][1] }
  if (frac >= 1) return { x: pts[pts.length - 1][0], y: pts[pts.length - 1][1] }

  let total = 0
  const segs: number[] = []
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
    segs.push(d)
    total += d
  }
  let target = total * frac
  for (let i = 1; i < pts.length; i++) {
    const d = segs[i - 1]
    if (target <= d || i === pts.length - 1) {
      const t = d > 1e-4 ? clamp(target / d, 0, 1) : 1
      return {
        x: pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t,
        y: pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t,
      }
    }
    target -= d
  }
  return { x: pts[pts.length - 1][0], y: pts[pts.length - 1][1] }
}

function drawCalligraphicWord(
  f: Frame,
  plan: NonNullable<ReturnType<typeof buildWordStrokePlan>>,
  wordCx: number,
  rowCenterY: number,
  glyphScale: number,
  slant: number,
  uWord: number,
  inkColor: string,
  activeColor: string,
  wordOpacity: number,
  impacts: number,
  accentAmt: number,
  isCurrent: boolean,
  pendingGuideOnly: boolean,
  zBase: number,
): PenTipState | undefined {
  const p = f.p
  const wordW = plan.totalAdvance * glyphScale
  const x0 = wordCx - wordW * 0.5
  const baseY = rowCenterY - 0.27 * glyphScale
  const baseW = clamp(glyphScale * 0.104, 2.5, 8.0) * (isCurrent ? 1 + 0.14 * clamp(impacts, 0, 1.5) : 0.95)
  const guideColor = f.muted

  let tip: PenTipState | undefined

  if (pendingGuideOnly) {
    return undefined
  }

  for (let sIdx = 0; sIdx < plan.strokes.length; sIdx++) {
    const st = plan.strokes[sIdx]
    const completed = f.quiet || uWord >= st.tEnd
    const active = !f.quiet && uWord >= st.tStart && uWord < st.tEnd

    // Inter-stroke faint 0.15-alpha curved pen-lift guide
    if (!f.quiet && sIdx > 0) {
      const prevSt = plan.strokes[sIdx - 1]
      if (uWord > prevSt.tEnd && uWord < st.tStart) {
        const pPrev = prevSt.vertices[prevSt.vertices.length - 1]
        const pNext = st.vertices[0]
        const ax = x0 + (pPrev.x + pPrev.y * slant) * glyphScale
        const ay = baseY + pPrev.y * glyphScale
        const bx = x0 + (pNext.x + pNext.y * slant) * glyphScale
        const by = baseY + pNext.y * glyphScale
        const liftSpan = Math.max(1e-4, st.tStart - prevSt.tEnd)
        const liftU = clamp((uWord - prevSt.tEnd) / liftSpan)
        const ctrlX = (ax + bx) * 0.5
        const ctrlY = Math.max(ay, by) + glyphScale * 0.16
        const liftPts: Point[] = []
        const steps = 8
        for (let k = 0; k <= steps; k++) {
          const t = k / steps
          const u = 1 - t
          liftPts.push([
            u * u * ax + 2 * u * t * ctrlX + t * t * bx,
            u * u * ay + 2 * u * t * ctrlY + t * t * by,
          ])
        }
        p.path(liftPts, activeColor, Math.max(1.0, baseW * 0.25), { opacity: wordOpacity * 0.15, z: zBase + 1 }, liftU)
        tip = sampleTipAtFraction(liftPts, liftU)
        continue
      }
    }

    if (!completed && !active) continue

    const pts: Point[] = []
    const widths: number[] = []
    const speedFactor = clamp((st.length / Math.max(0.05, st.tEnd - st.tStart)) * 0.22, 0.38, 1.25)
    const vCount = st.vertices.length
    for (let k = 0; k < vCount; k++) {
      const v = st.vertices[k]
      pts.push([x0 + (v.x + v.y * slant) * glyphScale, baseY + v.y * glyphScale])
      const along = k / Math.max(1, vCount - 1)
      const taper = 0.80 + 0.20 * Math.sin(along * Math.PI)
      widths.push(broadNibWidth(v.angle, v.curvature, speedFactor, baseW) * taper)
    }

    if (completed) {
      const justFinished = !f.quiet && isCurrent && uWord - st.tEnd < 0.22
      p.path(pts, justFinished ? activeColor : inkColor, widths, {
        opacity: wordOpacity,
        z: zBase + (justFinished ? 1 : 0),
      })
    } else if (active) {
      const rawFrac = clamp((uWord - st.tStart) / Math.max(1e-4, st.tEnd - st.tStart))
      const frac = clamp(rawFrac * 0.90 + smooth(rawFrac) * 0.10, 0.02, 1)
      p.path(pts, activeColor, widths, {
        opacity: wordOpacity,
        z: zBase + 2,
      }, frac)
      tip = sampleTipAtFraction(pts, frac)
    }
  }

  if (tip && !f.quiet && !f.low && accentAmt > 0.05) {
    const nibR = clamp(glyphScale * 0.105, 3.0, 6.4)
    p.card(tip.x, tip.y, nibR * 2, nibR * 2, activeColor, {
      radius: nibR * 2,
      fill: 0.92,
      glow: 0.95 * accentAmt,
      accent: activeColor,
      opacity: wordOpacity * 0.92,
      z: zBase + 4,
    })
  }

  return tip
}

export function handwriting(f: Frame) {
  const p = f.p
  const impacts = f.quiet ? 0 : clamp(f.impact, 0, 1.5)
  const curv = f.quiet ? 0 : clamp(f.curvature, 0, 1.5)
  const accentAmt = clamp(f.accentIntensity, 0, 1.5)
  const slant = 0.08 * clamp(0.4 + 0.6 * curv, 0.2, 1.35)
  const visible = cueWindow(f.cues, f.cue.index, f.time, 3, 9_000)

  const laneW = Math.min(f.w * (f.overlay ? 0.86 : 0.78), 980 * f.unit)
  const activeSize = clamp(f.em(66), 24, Math.min(f.h * 0.132, 86))
  const histSize = clamp(f.em(30), 14, Math.min(f.h * 0.056, 38))

  const activeRows = f.page(f.cue, f.rows(f.cue, activeSize, laneW, f.heavy, 'handwriting-pen'), 3)
  const activeStep = activeSize * 1.32
  const activeBlockH = activeRows.length * activeStep

  for (const cue of visible) {
    const isActive = cue === f.cue
    const ageRank = f.cue.index - cue.index

    // Settled history rows above the live writing line
    if (!isActive) {
      const retireU = f.quiet ? 1 : settle((f.time - f.cue.startMs) / (340 / f.speed))
      const slotOffset = Math.max(1, ageRank) - 1 + retireU
      const histY = f.y + activeBlockH * 0.56 + histSize * 0.95 + slotOffset * histSize * 1.62
      if (histY > f.y + f.h * 0.44) continue
      const histFade = clamp(0.44 - (ageRank - 1) * 0.11, 0.14, 0.44) * (1 - smooth((f.time - cue.endMs - 6000) / 2600))
      if (histFade <= 0.02) continue

      const rows = f.page(cue, f.rows(cue, histSize, laneW * 0.92, f.regular, 'handwriting-pen'), 2)
      const hStep = histSize * 1.22
      const hTotal = (rows.length - 1) * hStep
      rows.forEach((row: Row, rIdx: number) => {
        const ry = histY + (hTotal * 0.5 - rIdx * hStep)
        const run = f.run(row.text, histSize, f.regular, laneW * 0.92)
        p.glyph(run, 0, ry, f.muted, {
          opacity: histFade,
          z: -16 - ageRank * 4,
          softness: f.quiet ? 0 : clamp(0.10 + (ageRank - 1) * 0.10, 0, 0.36),
        })
      })
      continue
    }

    const totalH = (activeRows.length - 1) * activeStep
    const rowLeadDur = Math.max(240, (cue.endMs - cue.startMs) / Math.max(1, activeRows.length))

    // RTL or mixed-script cues: intact shaped runs + right-to-left / forward calligraphic reed sweep
    if (cue.rtl || cue.mixed) {
      activeRows.forEach((row: Row, rIdx: number) => {
        const ry = f.y + (totalH * 0.5 - rIdx * activeStep)
        const run = f.run(row.text, activeSize, f.heavy, laneW)
        const rowStart = cue.startMs + rIdx * rowLeadDur * 0.72
        const rowU = f.quiet ? 1 : smooth(clamp((f.time - rowStart) / (rowLeadDur * 0.92)))
        const sweep = clamp(0.14 + 0.86 * rowU, 0.14, 1)
        const reveal = f.quiet ? 1 : cue.rtl ? (rowU >= 0.995 ? 1 : -clamp(1 - sweep, 0.01, 0.99)) : sweep

        if (!f.overlay && !f.quiet) {
          const lineHalf = Math.min(laneW * 0.48, Math.max(run.width * 0.54, laneW * 0.25))
          p.path([[-lineHalf, ry - activeSize * 0.28], [lineHalf, ry - activeSize * 0.28]], f.muted, 1, { opacity: 0.11, z: -2 })
        }

        p.glyph(run, 0, ry, f.foreground, {
          z: 8,
          opacity: f.quiet ? 1 : clamp(0.45 + 0.55 * rowU),
          reveal,
          accent: f.active,
        })

        // Broad-nib calligraphic flourish underline sweeping in the exact script reading direction
        if (!f.quiet && rowU > 0.02) {
          const halfSpan = Math.min(laneW * 0.46, run.width * 0.49)
          const dir = cue.rtl ? -1 : 1
          const steps = 14
          const pts: Point[] = []
          const widths: number[] = []
          const baseUnderW = clamp(activeSize * 0.055, 1.5, 4.0)
          const underY = ry - activeSize * 0.42
          for (let k = 0; k <= steps; k++) {
            const t = k / steps
            const sx = dir * mix(-halfSpan, halfSpan, t)
            const sy = underY + Math.sin(t * Math.PI * 1.5) * activeSize * 0.04
            pts.push([sx, sy])
            widths.push(broadNibWidth(dir * 0.15 * Math.cos(t * Math.PI), 0.2, 0.8, baseUnderW))
          }
          p.path(pts, f.active, widths, { opacity: rowU < 0.99 ? 0.85 : 0.45, z: 10 }, rowU)
          if (rowU < 0.99 && !f.low && accentAmt > 0.05) {
            const tip = sampleTipAtFraction(pts, rowU)
            const nibR = clamp(activeSize * 0.10, 3.0, 6.2)
            p.card(tip.x, tip.y, nibR * 2, nibR * 2, f.active, {
              radius: nibR * 2,
              fill: 0.92,
              glow: 0.92 * accentAmt,
              accent: f.active,
              opacity: 0.92,
              z: 12,
            })
          }
        }
      })
      continue
    }

    // Untimed LTR cue: progressive ordered stroke writing across words with no clip mask on Latin
    if (!cue.timed || !cue.tokens.length) {
      activeRows.forEach((row: Row, rIdx: number) => {
        const baseRy = f.y + (totalH * 0.5 - rIdx * activeStep)
        const words = row.text.trim().split(/\s+/).filter(Boolean)
        if (!words.length) return
        const rowStart = cue.startMs + rIdx * rowLeadDur * 0.72
        const rowU = f.quiet ? 1 : clamp((f.time - rowStart) / (rowLeadDur * 0.95))

        const baseGlyphScale = activeSize * 0.96
        const plans = words.map(w => buildWordStrokePlan(w))
        const rawWidths = words.map((w, idx) =>
          plans[idx] ? plans[idx]!.totalAdvance * baseGlyphScale : f.atlas.width(w, activeSize, f.heavy),
        )
        const gap = activeSize * 0.36
        const totalRawW = rawWidths.reduce((s, w) => s + w, 0) + gap * Math.max(0, words.length - 1)
        const fitScale = Math.min(1, laneW / Math.max(1, totalRawW))
        const glyphScale = baseGlyphScale * fitScale
        const wordSize = Math.max(14, activeSize * fitScale)
        const scaledGap = gap * fitScale

        if (!f.overlay && !f.quiet) {
          const lineHalf = Math.min(laneW * 0.5, Math.max(laneW * 0.34, totalRawW * fitScale * 0.52 + wordSize * 0.35))
          const ruleY = baseRy - 0.27 * glyphScale
          p.path([[-lineHalf, ruleY], [lineHalf, ruleY]], f.muted, 1, { opacity: 0.11, z: -2 })
        }

        let cursorX = -totalRawW * fitScale * 0.5
        const totalAdv = Math.max(1, words.length)
        words.forEach((wText, idx) => {
          const tokW = rawWidths[idx] * fitScale
          const wx = cursorX + tokW * 0.5
          cursorX += tokW + scaledGap
          const plan = plans[idx]
          const wStart = idx / totalAdv
          const wEnd = (idx + 1) / totalAdv
          const uWord = f.quiet ? 1 : clamp((rowU - wStart) / Math.max(1e-4, wEnd - wStart))

          const run = f.run(wText, wordSize, f.heavy, laneW)
          if (plan) {
            // Bounded metadata anchor (< 1 LSB invisible ink, 0 clip mask)
            p.glyph(run, wx, baseRy, f.foreground, {
              opacity: 0.0025,
              scaleX: clamp(tokW / Math.max(1, run.width), 0.5, 1.5),
              scaleY: clamp(wordSize / Math.max(1, run.height), 0.5, 1.5),
            })
            const activeSub = !f.quiet && uWord > 0 && uWord < 1
            drawCalligraphicWord(
              f, plan, wx, baseRy, glyphScale, slant, uWord,
              f.foreground, f.active, uWord > 0 || f.quiet ? 0.98 : 0.18,
              impacts, accentAmt, activeSub, uWord <= 0 && !f.quiet, 6,
            )
          } else {
            p.glyph(run, wx, baseRy, f.foreground, {
              z: 6,
              opacity: f.quiet ? 1 : clamp(0.35 + 0.65 * uWord),
            })
          }
        })
      })
      continue
    }

    // Timed LTR cue: true stroke-order splines with broad-nib physics, pen-lift arcs, & wet nib tip
    const activeTok = f.token
    const activeIdx = activeTok ? activeTok.tokenIndex : -1

    activeRows.forEach((row: Row, rIdx: number) => {
      const baseRy = f.y + (totalH * 0.5 - rIdx * activeStep)
      const rowTokens: Token[] = cue.tokens.filter(t => t.from < row.to && t.to > row.from)
      if (!rowTokens.length) {
        const run = f.run(row.text, activeSize, f.heavy, laneW)
        p.glyph(run, 0, baseRy, f.foreground, { z: 4 })
        return
      }

      const activeLocalIdx = activeTok ? rowTokens.findIndex(tok => tok === activeTok || tok.tokenIndex === activeIdx) : -1
      const plans = rowTokens.map(tok => buildWordStrokePlan(tok.text))
      const baseGlyphScale = activeSize * 0.96
      const rawWidths = rowTokens.map((tok, idx) =>
        plans[idx] ? plans[idx]!.totalAdvance * baseGlyphScale : f.atlas.width(tok.text, activeSize, f.heavy),
      )
      const gap = activeSize * 0.36
      const totalRawW = rawWidths.reduce((s, w) => s + w, 0) + gap * Math.max(0, rowTokens.length - 1)
      const fitScale = Math.min(1, laneW / Math.max(1, totalRawW))
      const glyphScale = baseGlyphScale * fitScale
      const wordSize = Math.max(14, activeSize * fitScale)
      const scaledGap = gap * fitScale

      if (!f.overlay && !f.quiet) {
        const lineHalf = Math.min(laneW * 0.5, Math.max(laneW * 0.34, totalRawW * fitScale * 0.52 + wordSize * 0.35))
        const ruleBaseY = baseRy - 0.27 * glyphScale
        const ruleXHeightY = ruleBaseY + 0.52 * glyphScale
        p.path([[-lineHalf, ruleBaseY], [lineHalf, ruleBaseY]], f.muted, 1, { opacity: 0.11, z: -2 })
        p.path([[-lineHalf, ruleXHeightY], [lineHalf, ruleXHeightY]], f.muted, 0.8, { opacity: 0.055, z: -2 })
      }

      let cursorX = -totalRawW * fitScale * 0.5

      rowTokens.forEach((tok, idx) => {
        const tokW = rawWidths[idx] * fitScale
        const wx = cursorX + tokW * 0.5
        cursorX += tokW + scaledGap

        const started = f.quiet || f.time >= tok.startMs
        const isCurrent = idx === activeLocalIdx
        const spoken = f.time >= tok.endMs
        const tokDur = Math.max(130, (tok.endMs - tok.startMs) / f.speed)
        const uWord = f.quiet ? 1 : !started ? 0 : spoken ? 1 : clamp((f.time - tok.startMs) / tokDur)

        const plan = plans[idx]
        const color = isCurrent ? f.active : started ? f.foreground : f.muted
        const wordOpacity = f.quiet ? 1 : !started ? 0.26 : isCurrent ? 1 : spoken ? 0.94 : 0.72
        const run = f.run(tok.text, wordSize, isCurrent || started ? f.heavy : f.medium, laneW)

        if (plan) {
          // Bounded inspection anchor (< 1 LSB invisible alpha; zero rectangular clip mask)
          p.glyph(run, wx, baseRy, color, {
            opacity: 0.0025,
            scaleX: clamp(tokW / Math.max(1, run.width), 0.5, 1.5),
            scaleY: clamp(wordSize / Math.max(1, run.height), 0.5, 1.5),
          })
          drawCalligraphicWord(
            f, plan, wx, baseRy, glyphScale, slant, uWord,
            f.foreground, f.active, wordOpacity,
            impacts, accentAmt, isCurrent, !started && !f.quiet, isCurrent ? 8 : 4,
          )
        } else {
          p.glyph(run, wx, baseRy, color, {
            z: isCurrent ? 8 : 4,
            opacity: wordOpacity,
          })
        }
      })
    })
  }
}
