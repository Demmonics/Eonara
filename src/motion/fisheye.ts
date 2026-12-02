import { renderAmbientSilhouette } from './ambientSilhouette'
import { Frame, resolveLineIconSpecs, type IconSpec } from './frame'
import {
  defaultParallaxLensParams,
  domeLensPoint,
  evalLensScroll,
  parallaxLensPoint,
  type LensField,
  type ParallaxLensParams,
} from './heroGeometry'
import { clamp, hash, impulse, mix, overshootImpulse, settle, smooth } from './timeline'

function resolveAlternatingSides(specs: (IconSpec | undefined)[], seedText: string): (-1 | 1 | 0)[] {
  const seedSide: -1 | 1 = (hash(seedText) & 2) ? 1 : -1
  let count = 0
  return specs.map(spec => {
    if (!spec) return 0
    const side: -1 | 1 = (count & 1) === 0 ? seedSide : (-seedSide as -1 | 1)
    count++
    return side
  })
}

export function lens(f: Frame, visual = false) {
  // Bidi visual order cannot be reconstructed from independent Canvas advances.
  // Preserve full shaping in readable flat phrase rows, never warp a sentence.
  if (f.cue.mixed) {
    const size = f.em(38)
    const rows = f.page(f.cue, f.rows(f.cue, size, f.lane * .82, f.medium), 3)
    if (visual) {
      pCamera(f, 0, f.quiet ? 0 : Math.min(f.motion, 1.15), 0)
      renderAmbientSilhouette(f, {
        y: f.y,
        baseSize: size * .9,
        clip: [f.y - f.h * .38, f.y + f.h * .38] as const,
      })
    }
    rows.forEach((row, i) => {
      const run = f.atlas.get(row.text, size, f.medium, f.dpr, f.overlay)
      f.row(f.cue, row, run, 0, f.y + (rows.length / 2 - .5 - i) * size * 1.25,
        f.foreground, f.active, { opacity: .8 + .2 * settle(f.advance(180)) }, f.medium, size)
    })
    return
  }

  const tokens = f.cue.tokens
  if (!tokens.length) return

  // Focal slot trajectory inside the current phrase:
  // - Token 0 stands alone at center (d = 0).
  // - Token 1 enters crisply below (d = -0.86) while Token 0 remains huge at center (0 jump at Token 1 onset).
  // - From Token 2 onward, center focus tracks index (k - 1) via C1 impulse roll with 11-tap directional blur,
  //   keeping the prior settled word huge at center (unboxed) and the incoming live word accented below!
  const focusStarts: number[] = [tokens[0].startMs]
  for (let i = 2; i < tokens.length; i++) focusStarts.push(tokens[i].startMs)
  const scroll = evalLensScroll(focusStarts, f.time, f.speed, f.quiet)
  const centerCoord = scroll.slot

  const po = !visual ? f.options.parallaxOverrides : undefined
  const space = Math.min(f.em(116), f.h * .212)
  const slotPitch = space * .98 * (po?.slotSpacing ?? 1)
  const size = Math.min(f.em(108), space * .94)
  const max = f.lane * .82
  const baseStrength = (f.quiet ? .80 : clamp(.82 + f.motion * .08, .80, .92)) * clamp(f.w / 680, .68, 1)
  const strength = f.options.reducedMotion ? 0 : clamp(baseStrength * f.curvature, 0, visual ? 1.25 : 1.35)

  const cueHash = hash(f.cue.text)
  const cueParity = cueHash & 1
  const latMult = !visual && !f.quiet ? clamp(po?.lateralDisplacement ?? 1, 0, 2.5) : 0
  const curvFactor = clamp(f.curvature, 0, 1.25)
  const oxOffset = !visual && strength > 0 ? (cueParity ? 1 : -1) * 4.5 * f.unit * latMult * curvFactor : 0

  // Parallax uses a tight, genuinely convex optical lens surface with optional horizontal offset;
  // Parallax Illustrated preserves the panoramic cylindrical-barrel dome verbatim.
  const field: LensField = visual
    ? [Math.min(f.w * .46, 3.85 * space), space * 1.42, strength, 0, f.y]
    : [Math.min(f.w * .40, 2.45 * space), space * 1.18, strength, oxOffset, f.y]
  const lensMode: 'dome' | 'parallax' = visual ? 'dome' : 'parallax'
  const lensParams: ParallaxLensParams | undefined = visual ? undefined : {
    hCurve: po?.horizontalCurvature ?? defaultParallaxLensParams.hCurve,
    vCurve: po?.verticalCurvature ?? defaultParallaxLensParams.vCurve,
    focalExp: po?.focalExpansion ?? defaultParallaxLensParams.focalExp,
    periphComp: po?.peripheralCompression ?? defaultParallaxLensParams.periphComp,
  }
  const hlCurveMul = po?.highlightCurvature ?? 1
  const cardLensParams: ParallaxLensParams | undefined = !lensParams
    ? undefined
    : hlCurveMul === 1
      ? lensParams
      : {
          hCurve: lensParams.hCurve * hlCurveMul,
          vCurve: lensParams.vCurve * hlCurveMul,
          focalExp: lensParams.focalExp,
          periphComp: lensParams.periphComp,
        }

  const edge = Math.min(space * 1.92, f.h * .36)
  const clip = [f.y - edge, f.y + edge] as const

  const motion = f.quiet ? 0 : Math.min(f.motion, 1.15)
  const impactMult = f.impact * (po?.transitionImpact ?? 1)
  const tiltScale = !visual && !f.quiet ? clamp(po?.cameraTilt ?? 1, 0, 2) * curvFactor : 1
  const blurGain = f.blurGain()
  const rollBlurPx = clamp(Math.abs(scroll.velocity) * slotPitch * 24 * blurGain * (po?.transitionImpact ?? 1), 0, size * .58)

  const slotFloor = clamp(Math.floor(centerCoord), 0, tokens.length - 1)
  const slotCeil = clamp(slotFloor + 1, 0, tokens.length - 1)
  const slotT = smooth(centerCoord - slotFloor)
  const polA = ((slotFloor + cueParity) & 1) ? 1 : -1
  const polB = ((slotCeil + cueParity) & 1) ? 1 : -1
  const rawPan = mix(polA, polB, slotT)
  const lateralPan = visual ? rawPan : rawPan * .32 * latMult
  pCamera(f, clamp(Math.abs(scroll.velocity) * 20, 0, 1.4), motion, lateralPan, visual ? 1 : tiltScale, visual ? 7 : 3)

  // Persistent calm monochrome dome-warped ambient silhouette behind Fisheye Visual words
  if (visual) {
    renderAmbientSilhouette(f, {
      y: f.y,
      baseSize: size * .56,
      clip,
      lens: field,
      lensMode: 'dome',
      opacityMul: .92,
    })
  }

  const maxIcons = clamp(Math.round(2 * (f.options.illustrationDensity ?? 1)), 0, 3)

  // 1. Overlapping phrase turnover: retiring previous phrase clears center immediately (push >= 1.10 slots)
  //    so retiring tokens never overlap incoming center tokens/cards in [0, 105 ms].
  const prevCue = f.previous
  const hasPrevTransition = !!(
    prevCue &&
    !prevCue.mixed &&
    prevCue.tokens.length > 0 &&
    !f.quiet &&
    f.cue.startMs - prevCue.endMs <= 760
  )
  if (hasPrevTransition) {
    const overCueMs = Math.max(0, f.time - f.cue.startMs)
    const fadeDur = 105 / f.speed
    if (overCueMs < fadeDur) {
      const fadeU = smooth(overCueMs / fadeDur)
      const phraseFade = clamp(1 - fadeU) ** 2.2
      const prevFinalCenter = Math.max(0, prevCue!.tokens.length - 2)
      const prevBlur = Math.sin(fadeU * Math.PI) * size * .32 * blurGain
      const prevIconSpecs = visual ? resolveLineIconSpecs(prevCue!.tokens.map(t => t.text), maxIcons) : undefined
      const prevIconSides = prevIconSpecs ? resolveAlternatingSides(prevIconSpecs, prevCue!.text) : undefined
      const prevParity = hash(prevCue!.text) & 1
      const firstPrev = Math.max(0, prevCue!.tokens.length - 3)
      for (let idx = firstPrev; idx < prevCue!.tokens.length; idx++) {
        const tok = prevCue!.tokens[idx]
        const baseD = prevFinalCenter - idx
        // Strictly vacate the center focal band [-0.65, +0.65] from frame 0 of incoming cue:
        const pushRate = Math.max(.55, motion)
        const d = baseD >= -.25
          ? baseD + 1.10 + fadeU * .65 * pushRate
          : baseD - .45 - fadeU * .55 * pushRate
        const distance = Math.abs(d)
        const visible = 1 - smooth((distance - 1.24) / .68)
        const op = clamp(visible * phraseFade * mix(.82, .36, smooth(distance / 1.1)))
        if (op <= .01) continue
        const focus = 1 - smooth(distance / 1.12)
        const scale = visual ? mix(.58, 1.22, focus) : mix(.58, 1.12, focus)
        const spec = prevIconSpecs?.[idx]
        const iconSize = spec ? size * mix(.44, .54, focus) * scale : 0
        const side = prevIconSides?.[idx] ?? 0
        const gutter = spec ? iconSize * 1.68 : 0
        const prevFace = visual
          ? f.heavy
          : (d > .45 ? f.regular : f.medium)
        const run = f.run(tok.text, size, prevFace, max - gutter)
        const safeLimit = Math.max(0, f.w * .42 - run.advance * scale * .5 - (spec ? iconSize * 1.2 : 0))
        const staggerMag = visual
          ? Math.min(f.lane * .085, 50 * f.unit) * mix(.72, 1, focus)
          : Math.min(f.lane * .014, 9.5 * f.unit) * latMult * mix(.55, 1, focus)
        const staggerX = visual || latMult > 0
          ? clamp((((idx + prevParity) & 1) ? 1 : -1) * staggerMag, -safeLimit, safeLimit)
          : 0
        const x = staggerX - side * iconSize * .52
        const y = f.y + d * slotPitch
        const blurVec = prevBlur > .35 ? ([0, prevBlur] as const) : undefined

        f.p.glyph(run, x, y, d > .45 ? f.muted : f.foreground, {
          opacity: op,
          clip,
          scale,
          lens: field,
          lensMode,
          lensParams,
          blur: blurVec,
        })
        if (spec) {
          const halfSpan = Math.max(run.ink.width, run.advance) * .5 * scale
          const iconX = x + run.ink.x * scale + side * (halfSpan + size * .14 * scale + iconSize * .5)
          const iconY = y + run.ink.y * scale
          f.icon(tok.text, iconX, iconY, iconSize, f.foreground, 1, op * .7, {
            lens: field,
            lensMode: 'dome',
            clip,
            blur: blurVec,
          }, { spec, anchor: [x, y] })
        }
      }
    }
  }

  // 2. Render revealed tokens of the active phrase in chronological order
  const lineIconSpecs = visual ? resolveLineIconSpecs(tokens.map(t => t.text), maxIcons) : undefined
  const lineIconSides = lineIconSpecs ? resolveAlternatingSides(lineIconSpecs, f.cue.text) : undefined
  const firstIdx = Math.max(0, Math.floor(centerCoord) - 1)
  const lastIdx = Math.min(tokens.length - 1, f.ti + 1)

  for (let idx = firstIdx; idx <= lastIdx; idx++) {
    const tok = tokens[idx]
    if (tok.startMs > f.time) continue

    const d = centerCoord - idx
    const distance = Math.abs(d)
    const live = f.token === tok
    const focus = 1 - smooth(distance / 1.12)
    const visible = 1 - smooth((distance - 1.18) / .65)
    if (visible < .003) continue

    const u = f.quiet ? 1 : clamp((f.time - tok.startMs) / (195 / f.speed))
    const arrive = f.quiet ? 1 : impulse(u)
    const rawOver = overshootImpulse(u, .6901)
    const popOvershoot = f.quiet ? 1 : (rawOver > 1 ? 1 + (rawOver - 1) * impactMult : mix(impulse(u), rawOver, clamp(impactMult, 0, 1)))
    const entryLift = live && !f.quiet && d < -.3 ? -(1 - arrive) * slotPitch * .24 * motion : 0

    // Slight downward settle for active highlighted card in Parallax prevents deep hero descenders from touching top border
    const cardSettleY = !visual && live && d < -.3 ? -slotPitch * .06 : 0
    const y = f.y + d * slotPitch + entryLift + cardSettleY

    const spec = lineIconSpecs?.[idx]
    const iconBaseScale = mix(.66, 1.24, focus)
    const iconReserve = spec ? size * mix(.46, .56, focus) * iconBaseScale * 1.68 : 0
    const tokFace = visual
      ? f.heavy
      : (live ? f.heavy : d > .45 ? f.regular : f.medium)
    const run = f.run(tok.text, size, tokFace, max - iconReserve)
    const side = lineIconSides?.[idx] ?? 0

    // Contextual center prominence: short/punchy hero words span strongly across the focal plane,
    // gracefully capped for long words so margins and lower card clearance stay clean.
    const wordLen = Math.max(1, Array.from(tok.text.trim()).length)
    const heroBoost = visual
      ? mix(1, clamp(1.34 - Math.max(0, wordLen - 5) * .065, 1.0, 1.34), focus ** 1.3)
      : mix(1, clamp(1.26 - Math.max(0, wordLen - 5) * .055, 1.0, 1.26), focus ** 1.25)
    const rawBaseScale = (visual ? mix(.56, 1.24, focus) : live ? mix(.62, 1.12, focus) : mix(.58, 1.14, focus)) * heroBoost
    const maxSafeScale = (f.w * .74 - iconReserve) / Math.max(1, run.advance)
    const baseScale = Math.min(rawBaseScale, Math.max(visual ? .68 : .64, maxSafeScale))
    const scale = live && !f.quiet ? baseScale * mix(.84, 1, popOvershoot) : baseScale

    const iconSize = spec ? size * mix(.46, .56, focus) * Math.min(scale, 1.35) : 0
    const slotSide: -1 | 1 = ((idx + cueParity) & 1) ? 1 : -1
    const rawWordSpan = Math.max(run.ink.width, run.advance) * .5 * scale
    const safeXLimit = Math.max(0, f.w * .42 - rawWordSpan - (spec ? iconSize * 1.25 : size * .14 * scale))
    const staggerMag = visual
      ? Math.min(f.lane * .085, 50 * f.unit) * mix(.72, 1, focus)
      : Math.min(f.lane * .014, 9.5 * f.unit) * latMult * mix(.65, 1, focus)
    const staggerX = visual || latMult > 0
      ? clamp(slotSide * staggerMag, -safeXLimit, safeXLimit)
      : 0
    const x = staggerX - side * iconSize * .52

    const leadFadeOffset = idx === 0 && hasPrevTransition ? 24 : 32
    const entryFade = f.quiet ? 1 : settle(clamp((f.time - tok.startMs + leadFadeOffset) / (135 / f.speed)))
    const historyFade = d > .45
      ? mix(visual ? .92 : .84, visual ? .44 : .40, smooth((d - .45) / .78))
      : mix(.88, 1, focus)
    const opacity = clamp(visible * entryFade * historyFade * (live ? .99 : 1))
    if (opacity <= .005) continue

    const attackBlur = live && !f.quiet ? (1 - arrive) * size * .22 * blurGain * (po?.transitionImpact ?? 1) : 0
    const wordBlurY = clamp(rollBlurPx + attackBlur, 0, size * .58)
    const blurVec = wordBlurY > .35 ? ([0, wordBlurY] as const) : undefined

    const cardCx = x + run.ink.x * scale
    const cardCy = y + run.ink.y * scale
    const cardW = visual
      ? (Math.max(run.ink.width, run.advance) + size * .22) * scale
      : (Math.max(run.ink.width, run.advance) + size * .28) * scale
    const cardH = visual
      ? Math.max(run.ink.height + size * .18, size * .72) * scale
      : Math.max(run.ink.height + size * .22, size * .76) * scale
    const hasCard = live && !f.overlay

    const baseCant = !visual && !f.quiet
      ? slotSide * (.016 + (hash(`${f.cue.text}:${idx}`) % 6) * .0016) * tiltScale * (live ? 1 : distance < .45 ? .72 : .42)
      : 0
    const arrivalTilt = hasCard && !f.quiet
      ? (u < 1 ? -.045 * Math.sin(u * Math.PI) * Math.exp(-2.2 * u) : 0) * motion * impactMult
      : 0
    const tokenTilt = baseCant + arrivalTilt
    const cardTilt = visual ? arrivalTilt : tokenTilt

    if (hasCard) {
      const radius = visual
        ? size * .022 * scale
        : Math.min(cardH * .40, size * (po?.highlightCornerRadius ?? .145) * scale)
      f.p.card(
        cardCx,
        cardCy,
        cardW,
        cardH,
        f.backing,
        {
          accent: f.active,
          angle: cardTilt,
          opacity: clamp(opacity * (visual ? .98 : .985)),
          lens: field,
          lensMode,
          lensParams: cardLensParams,
          clip,
          radius,
          border: (visual ? .84 : .32) * clamp(f.accentIntensity, .2, 1.5),
          sheen: (visual ? .04 : .02) * f.accentIntensity,
          glow: f.accentIntensity > 1 ? (f.accentIntensity - 1) * (visual ? .38 : .26) : 0,
          blur: blurVec,
        },
      )
    }

    const inkColor = live
      ? (f.overlay ? f.active : f.onBacking)
      : distance < .45
        ? f.active
        : d > .48
          ? f.muted
          : f.foreground

    f.p.glyph(run, x, y, inkColor, {
      angle: visual ? cardTilt : tokenTilt,
      opacity,
      clip,
      scale,
      lens: field,
      lensMode,
      lensParams,
      blur: blurVec,
    })

    if (spec) {
      const halfSpan = hasCard ? cardW * .5 + 1.5 : Math.max(run.ink.width, run.advance) * .5 * scale
      const baseGap = (hasCard ? size * .18 : size * .14) * scale
      const iconY = cardCy
      let rawIx = cardCx + side * (halfSpan + baseGap + iconSize * .5)
      if (hasCard) {
        const edgeX = cardCx + side * (cardW * .5 + 1.5)
        const cardOuterX = side > 0
          ? Math.max(
              domeLensPoint(field, edgeX, cardCy - cardH * .5)[0],
              domeLensPoint(field, edgeX, cardCy)[0],
              domeLensPoint(field, edgeX, cardCy + cardH * .5)[0],
            )
          : Math.min(
              domeLensPoint(field, edgeX, cardCy - cardH * .5)[0],
              domeLensPoint(field, edgeX, cardCy)[0],
              domeLensPoint(field, edgeX, cardCy + cardH * .5)[0],
            )
        const minClear = size * .13 * scale
        for (let iter = 0; iter < 3; iter++) {
          const innerX = rawIx - side * iconSize * .5
          const iconInnerX = side > 0
            ? Math.min(
                domeLensPoint(field, innerX, iconY - iconSize * .5)[0],
                domeLensPoint(field, innerX, iconY)[0],
                domeLensPoint(field, innerX, iconY + iconSize * .5)[0],
              )
            : Math.max(
                domeLensPoint(field, innerX, iconY - iconSize * .5)[0],
                domeLensPoint(field, innerX, iconY)[0],
                domeLensPoint(field, innerX, iconY + iconSize * .5)[0],
              )
          const gap = (iconInnerX - cardOuterX) * side
          if (gap >= minClear) break
          rawIx += side * (minClear - gap) * 1.25
        }
      }
      const [, iy] = visual
        ? domeLensPoint(field, rawIx, iconY)
        : parallaxLensPoint(field, rawIx, iconY, lensParams)
      const mask = smooth((iy - clip[0]) / 18) * smooth((clip[1] - iy) / 18)
      const iconProgress = live ? Math.max(.22, arrive) : 1
      const iconOpacity = mask * opacity * (live || distance < .45 ? .96 : .62)
      const iconColor = live || distance < .45 ? f.active : f.foreground
      if (iconOpacity > .005) {
        f.icon(tok.text, rawIx, iconY, iconSize, iconColor, iconProgress, iconOpacity, {
          lens: field,
          lensMode: 'dome',
          clip,
          blur: blurVec,
        }, { spec, anchor: [x, y] })
      }
    }
  }
}

function pCamera(f: Frame, rollNorm: number, motion: number, lateralPan = 0, tiltScale = 1, panPx = 7) {
  if (f.quiet || motion <= 0) {
    f.p.root.rotation.set(0, 0, 0)
    f.p.root.position.set(0, 0, 0)
    return
  }
  f.p.root.rotation.set(
    motion * tiltScale * (.016 * Math.sin(f.time * .00072) - rollNorm * .015),
    motion * tiltScale * (.014 * Math.cos(f.time * .00055) - lateralPan * .012),
    0,
  )
  f.p.root.position.set(
    motion * (-lateralPan * panPx * f.unit),
    0,
    motion * rollNorm * -8 * f.unit,
  )
}
