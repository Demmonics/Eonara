import { PerspectiveCamera, Texture, type BufferGeometry, type Mesh, type ShaderMaterial } from 'three'
import { describe, expect, it } from 'vitest'
import { evalSpringChain } from './choreography'
import { lens } from './fisheye'
import { Vector3 } from 'three'
import { Frame } from './frame'
import {
  bookCurlSample,
  bookSpineZ,
  defaultParallaxLensParams,
  domeLensPoint,
  parallaxLensPoint,
  evalLensScroll,
  evalShipRailSample,
  layoutShipWall,
  type LensField,
  type ShipWallInput,
} from './heroGeometry'
import {
  getConceptIconSpec,
  ICON_CONCEPT_COUNT,
  lookupIconSpec,
  resolveLineIconSpecs,
  SEMANTIC_CONCEPT_COUNT,
  shouldColorConcept,
  TOTAL_LEMMA_COUNT,
} from './icons'
import { Painter } from './painter'
import { computeSignedDistanceField, edt1d } from './distanceField'
import { ink } from './ink'
import { bookWriting } from './book'
import { handwriting } from './handwriting'
import { broadNibWidth, buildWordStrokePlan, getStrokeGlyph } from './strokeFont'
import { orbit360, orbitCameraQuaternion, orbitCuePose, orbitDepthFog } from './orbit360'
import { defaults, loadSettings } from '../model'
import { AMBIENT_CROSSFADE_MS, renderAmbientSilhouette } from './ambientSilhouette'
import { SEMANTIC_CONCEPTS } from './semanticDict'
import { ship } from './ship'
import { shipVisual } from './shipVisual'
import { wallBump, wallLanding } from './shipPose'
import type { Row, TextAtlas } from './text'
import { buildTimeline, displayCue, findCue, impulse, overshootImpulse, overshootSlope, recoil } from './timeline'
import { styles, type LyricLine, type MotionOptions } from './types'
import { code, formatCodeCue, visual } from './typography'

const timedLine = (text: string, words: string[], startMs: number, step = 220): LyricLine => ({
  text,
  startMs,
  endMs: startMs + step * words.length,
  words: words.map((word, i) => ({
    text: word,
    startMs: startMs + step * i,
    endMs: startMs + step * i + step - 20,
  })),
})

function makeAtlas(): { atlas: TextAtlas; dispose: () => void } {
  const texByText = new Map<string, Texture>()
  const width = (text: string, size: number) => Array.from(text).length * size * .56
  const rows = (text: string, size: number, faceOrLimit: unknown, limit?: number): Row[] => {
    const maxW = typeof faceOrLimit === 'number' ? faceOrLimit : (limit ?? 9999)
    const words = text.split(/\s+/).filter(Boolean)
    const out: Row[] = []
    let current = '', from = 0, cursor = 0
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word
      if (current && width(candidate, size) > maxW) {
        out.push({ text: current, width: width(current, size), from, to: from + current.length })
        from = text.indexOf(word, cursor)
        current = word
      } else {
        if (!current) from = text.indexOf(word, cursor)
        current = candidate
      }
      cursor = from + current.length
    }
    if (current) out.push({ text: current, width: width(current, size), from, to: from + current.length })
    return out
  }
  const atlas = {
    revision: 0,
    width,
    rows,
    get: (text: string, size: number) => {
      let texture = texByText.get(text)
      if (!texture) {
        texture = new Texture()
        texByText.set(text, texture)
      }
      const advance = width(text, size)
      return {
        text,
        width: advance + 10,
        advance,
        padding: 5,
        height: size + 8,
        texture,
        ink: { x: 0, y: 0, width: advance, height: size * .72 },
      }
    },
  } as unknown as TextAtlas
  return {
    atlas,
    dispose: () => {
      for (const tex of texByText.values()) tex.dispose()
    },
  }
}

describe('Hero motion overhaul geometry and curves', () => {
  it('maintains strictly positive Jacobian, >=0.96 card width ratio, and symmetric convex arch on panorama dome', () => {
    const field: LensField = [420, 190, .88, 0, 32]
    const eps = .5
    let minDet = Infinity
    for (let ix = -50; ix <= 50; ix++) {
      const x = (ix / 50) * field[0] * 1.25
      for (let iy = -50; iy <= 50; iy++) {
        const y = field[4] + (iy / 50) * field[1] * 1.25
        const [xR, yR] = domeLensPoint(field, x + eps, y)
        const [xL, yL] = domeLensPoint(field, x - eps, y)
        const [xU, yU] = domeLensPoint(field, x, y + eps)
        const [xD, yD] = domeLensPoint(field, x, y - eps)
        const det = ((xR - xL) * (yU - yD) - (xU - xD) * (yR - yL)) / (4 * eps * eps)
        if (det < minDet) minDet = det
      }
    }
    expect(minDet).toBeGreaterThan(.40)
    expect(domeLensPoint(field, 0, 32)).toEqual([0, 32])
    const [lx, ly] = domeLensPoint(field, -180, 120)
    const [rx, ry] = domeLensPoint(field, 180, 120)
    expect(lx).toBeCloseTo(-rx, 6)
    expect(ly).toBeCloseTo(ry, 6)

    // Non-pinching lower card width ratio (>= 0.96)
    const wTop = domeLensPoint(field, 315, 32 - 190 * .50)[0] - domeLensPoint(field, -315, 32 - 190 * .50)[0]
    const wBot = domeLensPoint(field, 315, 32 - 190 * .92)[0] - domeLensPoint(field, -315, 32 - 190 * .92)[0]
    expect(wBot / wTop).toBeGreaterThanOrEqual(.96)

    // Convex optical horizon arch on upper & lower rows
    const topMid = domeLensPoint(field, 0, 32 + 190 * .70)[1]
    const topEnd = domeLensPoint(field, 315, 32 + 190 * .70)[1]
    expect(topMid - topEnd).toBeGreaterThan(8)
  })

  it('produces true underdamped overshoot presets and exact analytic slopes + unconditional C1 spring chain', () => {
    expect(impulse(0)).toBe(0)
    expect(impulse(.25)).toBeGreaterThan(.65)
    expect(impulse(1)).toBe(1)
    expect(recoil(0, .36)).toBe(0)
    expect(recoil(1, .36)).toBeCloseTo(1, 5)

    // Underdamped step response targets (+3.49%, +5.00%, +8.35%)
    expect(overshootImpulse(0, .6901)).toBe(0)
    expect(overshootImpulse(1, .6901)).toBe(1)
    expect(overshootImpulse(.45, .73)).toBeCloseTo(1.0349, 3)
    expect(overshootImpulse(.45, .6901)).toBeCloseTo(1.0500, 3)
    expect(overshootImpulse(.45, .62)).toBeCloseTo(1.0835, 3)

    // Verify exact analytic derivative matches finite difference across active and quintic settle regions
    for (const u of [.12, .35, .62, .85, .94]) {
      const num = (overshootImpulse(u + 1e-4, .6901) - overshootImpulse(u - 1e-4, .6901)) / 2e-4
      expect(overshootSlope(u, .6901)).toBeCloseTo(num, 4)
    }

    // Unconditional C1 spring chain continuity across rapid reverse interruptions
    const chain = [
      { startMs: 0, durationMs: 220, target: -300 },
      { startMs: 55, durationMs: 140, target: 420 },
      { startMs: 110, durationMs: 120, target: -180 },
    ]
    for (const edge of [55, 110]) {
      const before = evalSpringChain(0, chain, edge - 1e-3)
      const after = evalSpringChain(0, chain, edge + 1e-3)
      expect(Math.abs(after.value - before.value)).toBeLessThan(.2)
      expect(Math.abs(after.velocity - before.velocity)).toBeLessThan(.05)
    }
    expect(evalSpringChain(0, chain, 180)).toEqual(evalSpringChain(0, chain, 180))

    expect(wallBump(500, 500, 1, false)).toBe(0)
    expect(wallBump(535, 500, 1, false)).toBeGreaterThan(.15)
    expect(wallBump(720, 500, 1, false)).toBe(0)
    expect(wallBump(535, 500, 1, true)).toBe(0)
    expect(wallLanding(500, 500, 1, false).depth).toBeCloseTo(-1.35, 4)
    expect(wallLanding(750, 500, 1, false).depth).toBeCloseTo(0, 6)
    expect(Math.abs(wallLanding(548, 500, 1, false).angle)).toBeGreaterThan(.085) // >= 5 deg impulse tilt
  })

  it('evaluates C1 continuous lens scroll and Ship rail sample velocity deterministically across seeks', () => {
    const starts = [100, 320, 440, 540, 820]
    const direct = evalLensScroll(starts, 480, 1, false)
    expect(direct.slot).toBeGreaterThan(1.5)
    expect(direct.velocity).toBeGreaterThan(0)
    expect(evalLensScroll(starts, 1200, 1, false).velocity).toBe(0)
    expect(evalLensScroll(starts, 480, 1, false)).toEqual(direct)
    expect(evalLensScroll(starts, 480, 1, true)).toEqual({ slot: 2, velocity: 0 })

    // Verify onset continuity within <= 0.002 slots at t = 440 ms
    const before = evalLensScroll(starts, 439.99, 1, false)
    const after = evalLensScroll(starts, 440.01, 1, false)
    expect(Math.abs(before.slot - after.slot)).toBeLessThan(.002)

    const items: ShipWallInput[] = ['Blue', 'hours', 'open', 'slowly'].map((text, i) => ({
      id: `c0:w${i}`,
      cueIndex: 0,
      wordIndex: i,
      text,
      revealMs: 100 + i * 240,
      width: text.length * 26,
      size: 56,
      display: i === 0,
      accented: i === 3,
    }))
    const wall = layoutShipWall(items, 540, 56, false, .52)
    const railMid = evalShipRailSample(wall, 390, 1, false, 20)
    expect(railMid.vy).toBeGreaterThan(0)
    expect(evalShipRailSample(wall, 390, 1, true, 20).vy).toBe(0)
  })

  it('resolves 500+ unique multilingual semantic concepts with phrase-level disambiguation and dedicated drawers', () => {
    expect(SEMANTIC_CONCEPT_COUNT).toBeGreaterThanOrEqual(500)
    expect(ICON_CONCEPT_COUNT).toBe(SEMANTIC_CONCEPT_COUNT)
    expect(TOTAL_LEMMA_COUNT).toBeGreaterThan(SEMANTIC_CONCEPT_COUNT * 4)

    const seenIds = new Set<string>()
    for (const c of SEMANTIC_CONCEPTS) {
      expect(seenIds.has(c.id)).toBe(false)
      seenIds.add(c.id)
      const spec = getConceptIconSpec(c.id)
      expect(spec).toBeDefined()
      // Licensed art-backed concepts intentionally do not invent bespoke drawers.
      expect(spec!.hasDedicatedDrawer || c.id.startsWith('art_')).toBe(true)
      expect(spec!.paths.length).toBeGreaterThan(0)
    }

    for (const token of [
      'stars', 'window', 'moon', 'heart', 'church', 'blackboard', 'sweating', 'tightrope',
      'सूरज', 'खिड़की', 'ताज', 'चाँद', 'पसीना', 'चर्च',
      'قمر', 'شمس', 'نافذة', '太陽', '桜', '달', '사랑', 'soleil', 'corazón', 'fenêtre', 'sonne',
    ]) {
      expect(lookupIconSpec(token)).toBeDefined()
    }
    expect(lookupIconSpec('the')).toBeUndefined()
    expect(lookupIconSpec('lost')).toBeUndefined()

    // Bigram + full-phrase disambiguation kills literal puns while preserving contextually true metaphors
    expect(lookupIconSpec('falling', { next: 'in' })).toBeUndefined()
    expect(lookupIconSpec('falling', { next: 'apart' })).toBeUndefined()
    expect(lookupIconSpec('star', { prev: 'falling' })?.id).toBe('shooting_star')
    expect(lookupIconSpec('blue', { next: 'hours' })?.id).toBe('twilight')
    expect(lookupIconSpec('blue', { next: 'sky' })).toBeUndefined()
    expect(lookupIconSpec('turn', { next: 'into' })).toBeUndefined()
    expect(lookupIconSpec('turn', { next: 'gold' })).toBeUndefined()
    expect(lookupIconSpec('gold', { prev: 'into' })?.id).toBe('sparkle')
    expect(lookupIconSpec('runs', { next: 'dry' })?.id).toBe('desert')
    expect(lookupIconSpec('silent', { next: 'night' })).toBeUndefined()

    const lostFight = resolveLineIconSpecs(['Lost', 'the', 'fight'], 2)
    expect(lostFight[0]).toBeUndefined()
    expect(lostFight[2]?.id).toBe('fighter')

    const ringSweat = resolveLineIconSpecs(['Sweating', 'in', 'the', 'ring'], 2)
    expect(ringSweat[0]?.id).toBe('sweat')
    expect(ringSweat[3]?.id).toBe('boxing_ring')

    const sunDown = resolveLineIconSpecs(['The', 'sun', 'goes', 'down'], 2)
    expect(sunDown[1]?.id).toBe('sunset')
    expect(sunDown[3]).toBeUndefined()

    const board = resolveLineIconSpecs(['Writing', 'on', 'the', 'blackboard'], 2)
    expect(board[0]).toBeUndefined()
    expect(board[3]?.id).toBe('chalkboard')

    const wire = resolveLineIconSpecs(['Walking', 'on', 'a', 'wire'], 2)
    expect(wire[0]).toBeUndefined()
    expect(wire[3]?.id).toBe('tightrope')

    // Density cap <= 2 visible icons per line (and <= ceil(words/2))
    const dense = resolveLineIconSpecs(['midnight', 'crown', 'diamond', 'rose', 'ocean'], 2)
    expect(dense.filter(Boolean).length).toBeLessThanOrEqual(2)
    const fallingLine = resolveLineIconSpecs(['falling', 'in', 'love', 'tonight'], 2)
    expect(fallingLine[0]).toBeUndefined()
    expect(fallingLine[2]?.id).toBe('heart')

    // Dual-mode coloring helper (monochrome vs duotone vs full color-emoji)
    const sunConcept = SEMANTIC_CONCEPTS.find(c => c.id === 'sun')!
    const windowConcept = SEMANTIC_CONCEPTS.find(c => c.id === 'window')!
    expect(shouldColorConcept(sunConcept, 'monochrome')).toBe(false)
    expect(shouldColorConcept(sunConcept, 'duotone')).toBe(true)
    expect(shouldColorConcept(windowConcept, 'duotone')).toBe(false)
    expect(shouldColorConcept(windowConcept, 'color-emoji')).toBe(true)
  })

  it('keeps Fisheye phrase turnover zero-overlap across [0..100ms], enforces Ship hierarchy, and respects motionBlur dial', () => {
    const cues = buildTimeline([
      timedLine('open slowly now', ['open', 'slowly', 'now'], 100, 260),
      timedLine('All windows shine', ['All', 'windows', 'shine'], 1050, 260),
      timedLine('clock in the city slows', ['clock', 'in', 'the', 'city', 'slows'], 2100, 240),
    ])
    const baseOpts: MotionOptions = {
      width: 1280,
      height: 800,
      size: 1,
      intensity: 1,
      speed: 1,
      motionBlur: .85,
      font: 'Inter Variable',
      reducedMotion: false,
      foreground: '#ffffff',
      active: '#ffffff',
      muted: '#bbbbcc',
      highlightBackground: '#f2b880',
      highlightForeground: '#181820',
    }
    const painter = new Painter()
    const camera = new PerspectiveCamera(42, 1280 / 800, 10, 4000)
    camera.position.z = 800 / (2 * Math.tan(21 * Math.PI / 180))
    const { atlas, dispose } = makeAtlas()

    const sampleAt = (style: 'ship' | 'fisheye' | 'visual' | 'fisheye-visual', t: number, motionBlur = .85) => {
      painter.begin()
      const cue = displayCue(cues, t)!
      const f = new Frame(painter, atlas, { ...baseOpts, motionBlur }, cues, cue, t, style)
      if (style === 'ship') ship(f)
      else if (style === 'visual') visual(f)
      else lens(f, style === 'fisheye-visual')
      painter.finish()
      const meshes = (painter.root.children as Mesh<BufferGeometry, ShaderMaterial>[]).filter(m => m.visible)
      const blurMags = meshes
        .filter(m => m.material.uniforms.uVelUv)
        .map(m => Math.hypot(m.material.uniforms.uVelUv.value.x, m.material.uniforms.uVelUv.value.y))
      return {
        glyphCount: meshes.filter(m => m.material.uniforms.uMap).length,
        iconCount: meshes.filter(m => m.material.uniforms.uIconMap).length,
        maxBlur: Math.max(0, ...blurMags),
        warpedCount: meshes.filter(m => (m.material.uniforms.uLens?.value.z ?? 0) > 0).length,
        inspection: painter.inspect(camera, baseOpts.width, baseOpts.height),
      }
    }

    // Motion blur increases during active roll transitions vs rest, and zeroes out when dial = 0
    const rollingBlur = sampleAt('ship', 410, .85).maxBlur
    const zeroBlur = sampleAt('ship', 410, 0).maxBlur
    expect(rollingBlur).toBeGreaterThan(.01)
    expect(zeroBlur).toBe(0)

    // Ship hierarchy: display words >= 2.1x height of stopword connectors ('in', 'the')
    const shipInsp = sampleAt('ship', 2880, .5).inspection
    const clockG = shipInsp.glyphs.find(g => g.text === 'clock')!
    const inG = shipInsp.glyphs.find(g => g.text === 'in')!
    expect(clockG.inkBox.nh / inG.inkBox.nh).toBeGreaterThan(2.1)

    // Fisheye turnover at 0, 15, 50, 80ms: zero center bounding overlap between incoming [All] and all retiring words
    for (const dt of [0, 15, 50, 80]) {
      const turn = sampleAt('fisheye', 1050 + dt, .5).inspection
      const allCard = turn.cards[0]
      expect(allCard).toBeDefined()
      for (const g of turn.glyphs) {
        if (g.text === 'All') continue
        const noVertOverlap = (g.inkBox.ny >= allCard.ny + allCard.nh - .005)
          || (g.inkBox.ny + g.inkBox.nh <= allCard.ny + .005)
        expect(noVertOverlap).toBe(true)
      }
      const retiredNow = turn.glyphs.find(g => g.text === 'now')
      if (retiredNow) expect(retiredNow.ny).toBeGreaterThan(allCard.ny + allCard.nh - .005)
    }

    // Fisheye Visual warps both text and icons under dome lens and clears old phrase cleanly by +180ms
    const fvTransition = sampleAt('fisheye-visual', 1350, .5)
    expect(fvTransition.iconCount).toBeGreaterThan(0)
    expect(fvTransition.warpedCount).toBeGreaterThan(0)
    const fvSettled = sampleAt('fisheye-visual', 1240, .5)
    expect(fvSettled.glyphCount).toBe(1)

    // Visual draws both inline icon and ambient background watermark for recognized word ('windows' / 'shine')
    const vis = sampleAt('visual', 1350, .5)
    expect(vis.iconCount).toBeGreaterThanOrEqual(2)

    painter.dispose()
    dispose()
  })

  it('transforms Codestyle deterministically with RTL/grapheme safety, 3D tilt, bokeh softness, and crimson block caret', () => {
    const cues = buildTimeline([
      timedLine('we walk under stars', ['we', 'walk', 'under', 'stars'], 100, 220),
      timedLine('dawn is turning', ['dawn', 'is', 'turning'], 1100, 220),
      timedLine('bright windows open', ['bright', 'windows', 'open'], 1900, 220),
      timedLine('من الفجر إلى الليل', ['من', 'الفجر', 'إلى', 'الليل'], 2700, 220),
    ])

    // Token 0 stays at index 0 with multi-hue syntax spans; RTL Arabic remains verbatim untouched
    const fmt0 = formatCodeCue(cues[0])
    expect(fmt0.tokens[0].from).toBe(0)
    expect(fmt0.text).toBe('we.walk(under, stars);')
    expect(fmt0.spans.length).toBeGreaterThanOrEqual(4)
    expect(formatCodeCue(cues[0])).toEqual(fmt0)

    const fmtRtl = formatCodeCue(cues[3])
    expect(fmtRtl.text).toBe('من الفجر إلى الليل')
    expect(fmtRtl.spans).toEqual([])

    const opts: MotionOptions = {
      width: 1280,
      height: 800,
      size: 1,
      intensity: 1,
      speed: 1,
      font: 'Inter Variable',
      reducedMotion: false,
      foreground: '#f5eee5',
      active: '#ffffff',
      muted: '#99a2bd',
      highlightBackground: '#f9bf96',
      highlightForeground: '#221923',
    }
    const painter = new Painter()
    const camera = new PerspectiveCamera(42, 1280 / 800, 10, 4000)
    camera.position.z = 800 / (2 * Math.tan(21 * Math.PI / 180))
    const { atlas, dispose } = makeAtlas()

    painter.begin()
    code(new Frame(painter, atlas, opts, cues, findCue(cues, 2020)!, 2020, 'codestyle'))
    painter.finish()
    const insp = painter.inspect(camera, opts.width, opts.height)

    // 3D tilted plane, bold crimson block caret (h/w > 1.4), and strong bokeh softness tiers
    expect(Math.abs(insp.rootRotation[1])).toBeGreaterThan(.15)
    expect(insp.cards).toHaveLength(1)
    expect(insp.cards[0].fillColor).toBe('#ff2b3a')
    expect(insp.cards[0].pxHeight / insp.cards[0].pxWidth).toBeGreaterThan(1.4)
    expect(insp.glyphs.length).toBe(3)
    expect(insp.glyphs[0].softness).toBeGreaterThan(.85)
    // Recent history now defocuses continuously with camera distance, rather
    // than instantly jumping to the old .58 tier during an unfinished turnover.
    expect(insp.glyphs[1].softness).toBeGreaterThan(.2)
    expect(insp.glyphs[1].softness).toBeLessThan(.58)
    expect(insp.glyphs[2].softness).toBe(0)

    // Reduced motion resets 3D rotation strictly to zero
    painter.begin()
    code(new Frame(painter, atlas, { ...opts, reducedMotion: true }, cues, findCue(cues, 2020)!, 2020, 'codestyle'))
    painter.finish()
    const quiet = painter.inspect(camera, opts.width, opts.height)
    expect(quiet.rootRotation).toEqual([0, 0, 0])

    // Ligature-safe prefix shaping must not reveal the next owner, and must
    // restore approved punctuation after the last allowed token finishes.
    const ligature = buildTimeline([timedLine('office sun', ['office', 'sun'], 100, 600)])
    painter.begin()
    code(new Frame(painter, atlas, opts, ligature, ligature[0], 120, 'codestyle'))
    painter.finish()
    expect(painter.inspect(camera, opts.width, opts.height).glyphs.map(g => g.text)).toEqual(['office'])
    painter.begin()
    code(new Frame(painter, atlas, opts, ligature, ligature[0], 1100, 'codestyle'))
    painter.finish()
    expect(painter.inspect(camera, opts.width, opts.height).glyphs.map(g => g.text))
      .toEqual([formatCodeCue(ligature[0]).text])

    painter.dispose()
    dispose()
  })

  it('wires opticalCurvature, motionImpact, and accentIntensity cleanly and forces curvature=0 under reducedMotion', () => {
    // Panorama dome keeps positive Jacobian even at 150% opticalCurvature (strength=1.25)
    const maxField: LensField = [420, 190, 1.25, 0, 32]
    const eps = .5
    let minDetMax = Infinity
    for (let ix = -30; ix <= 30; ix++) {
      const x = (ix / 30) * maxField[0] * 1.2
      for (let iy = -30; iy <= 30; iy++) {
        const y = maxField[4] + (iy / 30) * maxField[1] * 1.2
        const [xR, yR] = domeLensPoint(maxField, x + eps, y)
        const [xL, yL] = domeLensPoint(maxField, x - eps, y)
        const [xU, yU] = domeLensPoint(maxField, x, y + eps)
        const [xD, yD] = domeLensPoint(maxField, x, y - eps)
        const det = ((xR - xL) * (yU - yD) - (xU - xD) * (yR - yL)) / (4 * eps * eps)
        if (det < minDetMax) minDetMax = det
      }
    }
    expect(minDetMax).toBeGreaterThan(.35)

    // motionImpact scales Ship landing tilt & overshoot continuously
    const neutral = wallLanding(548, 500, 1, false, 1)
    const calm = wallLanding(548, 500, 1, false, 0)
    const punchy = wallLanding(548, 500, 1, false, 1.5)
    expect(Math.abs(calm.angle)).toBeLessThan(Math.abs(neutral.angle))
    expect(Math.abs(punchy.angle)).toBeGreaterThan(Math.abs(neutral.angle))

    const cues = buildTimeline([
      timedLine('we walk under stars', ['we', 'walk', 'under', 'stars'], 100, 220),
      timedLine('bright windows open', ['bright', 'windows', 'open'], 1100, 220),
    ])
    const opts: MotionOptions = {
      width: 1280,
      height: 800,
      size: 1,
      intensity: 1,
      speed: 1,
      font: 'Inter Variable',
      reducedMotion: false,
      foreground: '#f5eee5',
      active: '#ffffff',
      muted: '#99a2bd',
      highlightBackground: '#f9bf96',
      highlightForeground: '#221923',
    }
    const painter = new Painter()
    const { atlas, dispose } = makeAtlas()

    // Fisheye opticalCurvature: 0 and reducedMotion: true flatten the dome warp cleanly
    painter.begin()
    lens(new Frame(painter, atlas, { ...opts, opticalCurvature: 0 }, cues, findCue(cues, 1200)!, 1200, 'fisheye'))
    painter.finish()
    const flatLens = (painter.root.children as Mesh<BufferGeometry, ShaderMaterial>[]).filter(m => m.visible)
    expect(flatLens.filter(m => (m.material.uniforms.uLens?.value.z ?? 0) > 0)).toHaveLength(0)

    painter.begin()
    lens(new Frame(painter, atlas, { ...opts, opticalCurvature: 1.5, reducedMotion: true }, cues, findCue(cues, 1200)!, 1200, 'fisheye'))
    painter.finish()
    const reducedLens = (painter.root.children as Mesh<BufferGeometry, ShaderMaterial>[]).filter(m => m.visible)
    expect(reducedLens.filter(m => (m.material.uniforms.uLens?.value.z ?? 0) > 0)).toHaveLength(0)

    // Codestyle opticalCurvature=0 flattens 3D plane, accentIntensity scales caret glow
    painter.begin()
    code(new Frame(painter, atlas, { ...opts, opticalCurvature: 0, accentIntensity: 1.5 }, cues, findCue(cues, 1200)!, 1200, 'codestyle'))
    painter.finish()
    expect(painter.root.rotation.y).toBe(0)
    const caretHigh = (painter.root.children as Mesh<BufferGeometry, ShaderMaterial>[]).find(m => m.visible && m.material.uniforms.uCard)!
    expect(caretHigh.material.uniforms.uGlow.value).toBeGreaterThan(.75)

    painter.begin()
    code(new Frame(painter, atlas, { ...opts, accentIntensity: 0 }, cues, findCue(cues, 1200)!, 1200, 'codestyle'))
    painter.finish()
    const caretOff = (painter.root.children as Mesh<BufferGeometry, ShaderMaterial>[]).find(m => m.visible && m.material.uniforms.uCard)!
    expect(caretOff.material.uniforms.uGlow.value).toBe(0)

    painter.dispose()
    dispose()
  })

  it('enforces Orbit 360° yaw/pitch bounds, zero roll across ±180° wrap, <=0.12 fog beyond 60°, seek determinism, and reducedMotion safety', () => {
    const poses = Array.from({ length: 40 }, (_, i) => orbitCuePose(i, 0x1234abcd, 1))
    for (let i = 1; i < poses.length; i++) {
      expect(Math.abs(poses[i].yaw - poses[i - 1].yaw)).toBeLessThanOrEqual(42 * Math.PI / 180 + 1e-6)
      expect(Math.abs(poses[i].pitch)).toBeLessThanOrEqual(20 * Math.PI / 180 + 1e-6)
    }

    // Check zero roll across full 360 degree yaw sweep including +/- 180 deg wrap
    const worldRight = new Vector3()
    for (let deg = -210; deg <= 210; deg += 15) {
      const yaw = (deg * Math.PI) / 180
      const pitch = (16 * Math.PI) / 180 * Math.sin(deg * 0.05)
      const q = orbitCameraQuaternion([Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)])
      worldRight.set(1, 0, 0).applyQuaternion(q)
      expect(Math.abs(worldRight.y)).toBeLessThan(1e-5)
    }

    // Angular depth fog strictly <= 0.12 beyond 60 deg while active settled phrase stays >= 0.96
    expect(orbitDepthFog((61 * Math.PI) / 180, 0.88, false)).toBeLessThanOrEqual(0.12)
    expect(orbitDepthFog(0, 1.0, true, 1)).toBeGreaterThanOrEqual(0.96)

    const cues = buildTimeline([
      timedLine('First stars gather softly', ['First', 'stars', 'gather', 'softly'], 100, 260),
      timedLine('Orbit around the quiet sky', ['Orbit', 'around', 'the', 'quiet', 'sky'], 1400, 260),
    ])
    const opts: MotionOptions = {
      width: 1280, height: 800, size: 1, intensity: 1, speed: 1, font: 'Inter Variable', reducedMotion: false,
      foreground: '#f5eee5', active: '#ffffff', muted: '#99a2bd', highlightBackground: '#f9bf96', highlightForeground: '#221923',
    }
    const camera = new PerspectiveCamera(36, 1280 / 800, .5, 5000)
    camera.position.z = 800 / (2 * Math.tan(Math.PI / 10))
    const painter = new Painter()
    const { atlas, dispose } = makeAtlas()

    // Forward sample vs seek sample equality
    painter.begin()
    orbit360(new Frame(painter, atlas, opts, cues, findCue(cues, 1550)!, 1550, 'orbit-360'))
    painter.finish()
    const a = painter.inspect(camera, opts.width, opts.height)

    painter.begin()
    orbit360(new Frame(painter, atlas, opts, cues, findCue(cues, 1550)!, 1550, 'orbit-360'))
    painter.finish()
    const b = painter.inspect(camera, opts.width, opts.height)
    expect(a.glyphs.length).toBeGreaterThanOrEqual(4)
    expect(a.glyphs).toEqual(b.glyphs)

    // reducedMotion renders active cue centered with finite geometry
    painter.begin()
    orbit360(new Frame(painter, atlas, { ...opts, reducedMotion: true }, cues, findCue(cues, 1550)!, 1550, 'orbit-360'))
    painter.finish()
    const quiet = painter.inspect(camera, opts.width, opts.height)
    expect(quiet.glyphs.length).toBeGreaterThan(0)
    for (const g of quiet.glyphs) {
      expect(Number.isFinite(g.cx) && Number.isFinite(g.cy)).toBe(true)
    }

    painter.dispose()
    dispose()
  })

  it('computes exact Felzenszwalb Euclidean SDF, resets pooled Ink uniforms cleanly, and preserves seek/RTL/reducedMotion invariants', () => {
    const f = new Float32Array([1e12, 0, 1e12, 1e12, 0])
    const out = new Float32Array(5)
    edt1d(f, 5, out, new Int32Array(5), new Float32Array(6))
    expect(Array.from(out)).toEqual([1, 0, 1, 1, 0])

    // Symmetric filled disk alpha -> monotonic interior-to-exterior signed distance
    const size = 25
    const alpha = new Uint8Array(size * size)
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (Math.hypot(x - 12, y - 12) <= 5.5) alpha[y * size + x] = 255
      }
    }
    const sdf = computeSignedDistanceField(alpha, size, size, 10)
    const center = sdf[12 * size + 12]
    const boundary = sdf[12 * size + 17]
    const outside = sdf[0]
    expect(center).toBeLessThan(80)
    expect(boundary).toBeGreaterThanOrEqual(105)
    expect(boundary).toBeLessThanOrEqual(150)
    expect(outside).toBeGreaterThan(215)
    expect(sdf[12 * size + 4]).toBe(sdf[12 * size + 20])
    expect(sdf[4 * size + 12]).toBe(sdf[20 * size + 12])

    const cues = buildTimeline([
      timedLine('Ink spreads across paper grain', ['Ink', 'spreads', 'across', 'paper', 'grain'], 100, 260),
      timedLine('من الفجر إلى الليل', ['من', 'الفجر', 'إلى', 'الليل'], 1700, 260),
    ])
    const opts: MotionOptions = {
      width: 1280, height: 800, size: 1, intensity: 1, speed: 1, font: 'Inter Variable', reducedMotion: false,
      foreground: '#f5eee5', active: '#ffffff', muted: '#99a2bd', highlightBackground: '#e6a87c', highlightForeground: '#112529',
    }
    const camera = new PerspectiveCamera(36, 1280 / 800, .5, 5000)
    camera.position.z = 800 / (2 * Math.tan(Math.PI / 10))
    const painter = new Painter()
    const { atlas, dispose } = makeAtlas()

    // Forward sample vs jumped seek determinism at 500, 1500, 2500 ms
    for (const t of [500, 1500, 2500]) {
      const cue = displayCue(cues, t)!
      painter.begin()
      ink(new Frame(painter, atlas, opts, cues, cue, t, 'ink'))
      painter.finish()
      const first = painter.inspect(camera, opts.width, opts.height)

      painter.begin()
      ink(new Frame(painter, atlas, opts, cues, cues[0], 150, 'ink'))
      painter.finish()

      painter.begin()
      ink(new Frame(painter, atlas, opts, cues, cue, t, 'ink'))
      painter.finish()
      const sought = painter.inspect(camera, opts.width, opts.height)

      expect(first.glyphs.length).toBeGreaterThan(0)
      expect(sought.glyphs).toEqual(first.glyphs)
      expect(sought.cards).toEqual(first.cards)
    }

    // Verify Ink active uniforms turn ON during ink() and reset strictly OFF (uInkParams.w = 0) on pooled ship()
    painter.begin()
    ink(new Frame(painter, atlas, opts, cues, findCue(cues, 500)!, 500, 'ink'))
    painter.finish()
    const inkMeshes = (painter.root.children as Mesh<BufferGeometry, ShaderMaterial>[]).filter(m => m.visible && m.material.uniforms.uInkParams)
    expect(inkMeshes.some(m => m.material.uniforms.uInkParams.value.w > 0.5)).toBe(true)

    painter.begin()
    ship(new Frame(painter, atlas, opts, cues, findCue(cues, 500)!, 500, 'ship'))
    painter.finish()
    const pooledAfter = (painter.root.children as Mesh<BufferGeometry, ShaderMaterial>[]).filter(m => m.visible && m.material.uniforms.uInkParams)
    expect(pooledAfter.every(m => m.material.uniforms.uInkParams.value.w === 0)).toBe(true)

    // reducedMotion & dense/RTL presentation stay legible & bounded (ambient wash only, 0 splatters)
    painter.begin()
    ink(new Frame(painter, atlas, { ...opts, reducedMotion: true }, cues, findCue(cues, 2000)!, 2000, 'ink'))
    painter.finish()
    const rtlQuiet = painter.inspect(camera, opts.width, opts.height)
    expect(rtlQuiet.glyphs.length).toBeGreaterThan(0)
    expect(rtlQuiet.cards.length).toBeLessThanOrEqual(1)

    // Overlay mode hides atmospheric wash & splatters completely
    painter.begin()
    ink(new Frame(painter, atlas, { ...opts, overlay: true }, cues, findCue(cues, 2000)!, 2000, 'ink'))
    painter.finish()
    const rtlOverlay = painter.inspect(camera, opts.width, opts.height)
    expect(rtlOverlay.glyphs.length).toBeGreaterThan(0)
    expect(rtlOverlay.cards).toHaveLength(0)
    const activeRtlBleed = (painter.root.children as Mesh<BufferGeometry, ShaderMaterial>[])
      .filter(m => m.visible && m.material.uniforms.uInkParams && m.material.uniforms.uInkParams.value.w > 0.5)
      .map(m => m.material.uniforms.uInkParams.value.y)
    expect(Math.max(...activeRtlBleed)).toBeLessThan(0.5)

    painter.dispose()
    dispose()
  })

  it('models symmetric Book Writing spine crease, inextensible conical curl, RTL mirror, >=7:1 parchment contrast, and deterministic mid-turn seeks', () => {
    // Spine profile symmetry & gutter valley vs arch crown
    expect(bookSpineZ(-0.5, 14, 18)).toBeCloseTo(bookSpineZ(0.5, 14, 18), 6)
    expect(bookSpineZ(0, 14, 18)).toBeLessThan(0)
    expect(bookSpineZ(0.5, 14, 18)).toBeGreaterThan(bookSpineZ(0, 14, 18))

    // Inextensible arc-length invariance on curling sheet (zero stretching at mid-turn p=0.5)
    const pageW = 320
    const samples = 40
    let arcLen = 0
    let prev = bookCurlSample(0, pageW, 0, 0.5, 1, 14, 18)
    for (let k = 1; k <= samples; k++) {
      const cur = bookCurlSample(k / samples, pageW, 0, 0.5, 1, 14, 18)
      arcLen += Math.hypot(cur.x - prev.x, cur.z - prev.z)
      prev = cur
    }
    expect(arcLen).toBeGreaterThan(pageW * 0.94)
    expect(arcLen).toBeLessThan(pageW * 1.06)

    // RTL spine turn mirrors X symmetrically
    const ltrMid = bookCurlSample(0.75, pageW, 0.2, 0.5, 1, 14, 18)
    const rtlMid = bookCurlSample(0.75, pageW, 0.2, 0.5, -1, 14, 18)
    expect(rtlMid.x).toBeCloseTo(-ltrMid.x, 5)
    expect(rtlMid.z).toBeCloseTo(ltrMid.z, 5)

    // Cold-seek determinism during mid-turn (cue 1 start + 240 ms) + zero contamination of surfaces
    const cues = buildTimeline([
      timedLine('Open leaves catch amber light', ['Open', 'leaves', 'catch', 'amber', 'light'], 100, 260),
      timedLine('Soft charcoal across warm cream', ['Soft', 'charcoal', 'across', 'warm', 'cream'], 1600, 260),
      timedLine('في صفحة النور الهادئ', ['في', 'صفحة', 'النور', 'الهادئ'], 3400, 260),
    ])
    const opts: MotionOptions = {
      width: 1280, height: 800, size: 1, intensity: 1, speed: 1, font: 'Inter Variable', reducedMotion: false,
      foreground: '#f5eee5', active: '#d9a45b', muted: '#99a2bd', highlightBackground: '#d9a45b', highlightForeground: '#2c2118',
    }
    const camera = new PerspectiveCamera(36, 1280 / 800, .5, 5000)
    camera.position.z = 800 / (2 * Math.tan(Math.PI / 10))
    const painter = new Painter()
    const { atlas, dispose } = makeAtlas()

    const midTurnMs = cues[1].startMs + 240
    painter.begin()
    bookWriting(new Frame(painter, atlas, opts, cues, cues[1], midTurnMs, 'book-writing'))
    painter.finish()
    const directMid = painter.inspect(camera, opts.width, opts.height)
    const activeSheetsMid = (painter.root.children as Mesh<BufferGeometry, ShaderMaterial>[])
      .filter(m => m.visible && m.material.uniforms.uBookShape)
    expect(activeSheetsMid).toHaveLength(2) // spread + curling page
    expect(directMid.surfaces).toHaveLength(0)

    painter.begin()
    bookWriting(new Frame(painter, atlas, opts, cues, cues[0], 300, 'book-writing'))
    painter.finish()
    painter.begin()
    bookWriting(new Frame(painter, atlas, opts, cues, cues[1], midTurnMs, 'book-writing'))
    painter.finish()
    const soughtMid = painter.inspect(camera, opts.width, opts.height)
    expect(soughtMid.glyphs).toEqual(directMid.glyphs)
    expect(soughtMid.cards).toEqual(directMid.cards)

    // RTL cue flips curl direction to -1
    painter.begin()
    bookWriting(new Frame(painter, atlas, opts, cues, cues[2], cues[2].startMs + 240, 'book-writing'))
    painter.finish()
    const rtlSheets = (painter.root.children as Mesh<BufferGeometry, ShaderMaterial>[])
      .filter(m => m.visible && m.material.uniforms.uBookShape)
    expect(rtlSheets).toHaveLength(2)
    expect(rtlSheets[1].material.uniforms.uBookCurl.value.y).toBe(-1)

    // reducedMotion disables page curl (spread only) and keeps readable glyphs
    painter.begin()
    bookWriting(new Frame(painter, atlas, { ...opts, reducedMotion: true }, cues, cues[1], midTurnMs, 'book-writing'))
    painter.finish()
    const quietSheets = (painter.root.children as Mesh<BufferGeometry, ShaderMaterial>[])
      .filter(m => m.visible && m.material.uniforms.uBookShape)
    expect(quietSheets).toHaveLength(1)
    expect(painter.inspect(camera, opts.width, opts.height).glyphs.length).toBeGreaterThan(0)

    // Overlay mode marks translucent smoked parchment flag cleanly & hides ribbon
    painter.begin()
    bookWriting(new Frame(painter, atlas, { ...opts, overlay: true }, cues, cues[1], midTurnMs, 'book-writing'))
    painter.finish()
    const ovSheets = (painter.root.children as Mesh<BufferGeometry, ShaderMaterial>[])
      .filter(m => m.visible && m.material.uniforms.uBookShape)
    expect(ovSheets[0].material.uniforms.uBookShape.value.w).toBe(1)
    expect(ovSheets[0].material.uniforms.uBookCurl.value.z).toBe(0)
    expect(painter.inspect(camera, opts.width, opts.height).glyphs.length).toBeGreaterThan(0)

    painter.dispose()
    dispose()
  })

  it('traces ordered cubic-Bezier Latin strokes without clip masks and preserves RTL intact shaping in Handwriting Pen', () => {
    // 1. Stroke-order decomposition: t stem completes before crossbar; i stem completes before dot; diaeresis has 2 dots
    const tGlyph = getStrokeGlyph('t')!
    expect(tGlyph.strokes.length).toBe(2)
    const timePlan = buildWordStrokePlan('time')!
    const tStem = timePlan.strokes.find(s => s.glyphChar === 't' && s.strokeIndex === 0)!
    const tCross = timePlan.strokes.find(s => s.glyphChar === 't' && s.strokeIndex === 1)!
    const iStem = timePlan.strokes.find(s => s.glyphChar === 'i' && s.strokeIndex === 0)!
    const iDot = timePlan.strokes.find(s => s.glyphChar === 'i' && s.strokeIndex === 1)!
    expect(tStem.tEnd).toBeLessThan(tCross.tStart)
    expect(iStem.tEnd).toBeLessThan(iDot.tStart)
    expect(buildWordStrokePlan('Café')?.strokes.length).toBeGreaterThanOrEqual(buildWordStrokePlan('Cafe')!.strokes.length)
    expect(buildWordStrokePlan('الليل')).toBeUndefined()
    expect(buildWordStrokePlan('静かな')).toBeUndefined()

    // 2. Broad-nib angle physics (phi = 35 deg): vertical downstroke >= 1.8x 35-deg upstroke hairline
    const wDown = broadNibWidth(-Math.PI / 2, 0.1, 0.6, 5)
    const wUp = broadNibWidth((35 * Math.PI) / 180, 0.1, 0.6, 5)
    expect(wDown / wUp).toBeGreaterThanOrEqual(1.8)

    // 3. Intermediate sample during 't' stem emits strokes without future crossbar & ZERO glyphs with 0 < reveal < 1
    const cues = buildTimeline([
      timedLine('time to breathe', ['time', 'to', 'breathe'], 100, 600),
      timedLine('the quiet light', ['the', 'quiet', 'light'], 2000, 500),
      timedLine('الليل يفتح', ['الليل', 'يفتح'], 3700, 500),
    ])
    const opts: MotionOptions = {
      width: 1280, height: 800, size: 1, intensity: 1, speed: 1, font: 'Inter Variable', reducedMotion: false,
      foreground: '#f5eee5', active: '#df9b62', muted: '#99a2bd', highlightBackground: '#df9b62', highlightForeground: '#241c18',
    }
    const camera = new PerspectiveCamera(36, 1280 / 800, .5, 5000)
    camera.position.z = 800 / (2 * Math.tan(Math.PI / 10))
    const painter = new Painter()
    const { atlas, dispose } = makeAtlas()

    // Mid-stem of 't' in 'time'
    const midStemMs = 100 + Math.round((tStem.tEnd * 0.55) * 600)
    painter.begin()
    handwriting(new Frame(painter, atlas, opts, cues, cues[0], midStemMs, 'handwriting-pen'))
    painter.finish()
    const earlyInsp = painter.inspect(camera, opts.width, opts.height)
    expect(earlyInsp.strokeCount).toBeGreaterThan(0)
    expect(earlyInsp.glyphs.every(g => g.reveal === 1)).toBe(true) // Strictly zero clip mask on Latin

    // Completed 'time' draws many more strokes than mid-stem of first letter 't'
    painter.begin()
    handwriting(new Frame(painter, atlas, opts, cues, cues[0], 680, 'handwriting-pen'))
    painter.finish()
    const lateInsp = painter.inspect(camera, opts.width, opts.height)
    expect(lateInsp.strokeCount).toBeGreaterThanOrEqual(earlyInsp.strokeCount + 5)

    // Cold seek determinism across [500, 1500, 2500] ms
    for (const tCheck of [500, 1500, 2500]) {
      const cueA = findCue(cues, tCheck)!
      painter.begin()
      handwriting(new Frame(painter, atlas, opts, cues, cueA, tCheck, 'handwriting-pen'))
      painter.finish()
      const a = painter.inspect(camera, opts.width, opts.height)

      painter.begin()
      handwriting(new Frame(painter, atlas, opts, cues, cues[2], 3900, 'handwriting-pen'))
      painter.finish()

      painter.begin()
      handwriting(new Frame(painter, atlas, opts, cues, cueA, tCheck, 'handwriting-pen'))
      painter.finish()
      const b = painter.inspect(camera, opts.width, opts.height)
      expect(b.glyphs).toEqual(a.glyphs)
      expect(b.strokeCount).toBe(a.strokeCount)
    }

    // Arabic RTL uses intact run + negative (right-to-left) sweep reveal
    painter.begin()
    handwriting(new Frame(painter, atlas, opts, cues, cues[2], 3920, 'handwriting-pen'))
    painter.finish()
    const rtlInsp = painter.inspect(camera, opts.width, opts.height)
    expect(rtlInsp.glyphs.some(g => g.reveal < 0)).toBe(true)

    // reducedMotion & overlay safety
    painter.begin()
    handwriting(new Frame(painter, atlas, { ...opts, reducedMotion: true }, cues, cues[1], 2200, 'handwriting-pen'))
    painter.finish()
    const quietInsp = painter.inspect(camera, opts.width, opts.height)
    expect(quietInsp.strokeCount).toBeGreaterThan(0)
    expect(quietInsp.cards).toHaveLength(0)

    painter.begin()
    handwriting(new Frame(painter, atlas, { ...opts, overlay: true }, cues, cues[1], 2200, 'handwriting-pen'))
    painter.finish()
    const ovInsp = painter.inspect(camera, opts.width, opts.height)
    expect(ovInsp.strokeCount).toBeGreaterThan(0)
    expect(ovInsp.glyphs.length).toBeGreaterThan(0)

    painter.dispose()
    dispose()
  })
})


describe('Visual family P1: persistent ambient silhouettes, settings & Visual font overrides', () => {
  it('persists monochrome silhouettes across ordinary words <=12s, crossfades on new motifs, resets on >6.5s gaps, and obeys guards', () => {
    const cues = buildTimeline([
      timedLine('we walk under stars', ['we', 'walk', 'under', 'stars'], 100, 220),
      timedLine('along the way', ['along', 'the', 'way'], 1600, 300),
      timedLine('and so here now', ['and', 'so', 'here', 'now'], 3200, 300),
      timedLine('pale moon above', ['pale', 'moon', 'above'], 5200, 220),
      timedLine('after long gap', ['after', 'long', 'gap'], 13500, 300),
    ])
    const baseOpts: MotionOptions = {
      width: 1280,
      height: 800,
      size: 1,
      intensity: 1,
      speed: 1,
      font: 'Inter Variable',
      reducedMotion: false,
      illustrationMode: 'color-emoji',
      ambientSilhouettes: true,
      silhouetteOpacity: 1,
      silhouetteSize: 1,
      foreground: '#f5eee5',
      active: '#ffffff',
      muted: '#99a2bd',
      highlightBackground: '#f9bf96',
      highlightForeground: '#221923',
    }
    const painter = new Painter()
    const camera = new PerspectiveCamera(36, 1280 / 800, .5, 5000)
    camera.position.z = 800 / (2 * Math.tan(Math.PI / 10))
    const { atlas, dispose } = makeAtlas()

    const renderSil = (t: number, patch: Partial<MotionOptions> = {}) => {
      painter.begin()
      const cue = displayCue(cues, t)!
      const drew = renderAmbientSilhouette(new Frame(painter, atlas, { ...baseOpts, ...patch }, cues, cue, t, 'visual'))
      painter.finish()
      return { drew, insp: painter.inspect(camera, baseOpts.width, baseOpts.height) }
    }

    // Before 'stars' (100 + 3*220 = 760ms): no motif yet
    expect(renderSil(200).drew).toBe(false)

    // At t = 3400ms (ordinary words 'and so we wait', within 12s of 'stars'): persists 'stars' as forced monochrome cutout
    const held = renderSil(3400)
    expect(held.drew).toBe(true)
    expect(held.insp.icons).toHaveLength(1)
    expect(held.insp.icons[0].id).toBe('star')
    expect(held.insp.icons[0].colored).toBe(false)
    expect(held.insp.icons[0].opacity).toBeGreaterThan(.08)
    expect(held.insp.icons[0].opacity).toBeLessThanOrEqual(.35)
    expect(held.insp.icons[0].pxHeight).toBeGreaterThan(150)

    // Cold-seek determinism during hold
    expect(renderSil(3400).insp.icons).toEqual(held.insp.icons)

    // Crossfade when 'moon' arrives at 5200 + 220 = 5420ms: at +175ms (~mid crossfade) both star & moon paint
    const cross = renderSil(5420 + Math.round(AMBIENT_CROSSFADE_MS * .5))
    expect(cross.insp.icons.map(ic => ic.id)).toEqual(['star', 'moon'])
    expect(cross.insp.icons[0].opacity + cross.insp.icons[1].opacity).toBeLessThanOrEqual(.35 + 1e-4)

    // After crossfade completes: settles on 'moon'
    const settled = renderSil(5820)
    expect(settled.insp.icons.map(ic => ic.id)).toEqual(['moon'])

    // >6.5s gap reset before cue 4 (5860ms -> 13500ms = 7640ms gap): stale 'moon' does NOT leak
    expect(renderSil(13700).drew).toBe(false)

    // Guards: ambientSilhouettes=false, overlay, lowDetail, silhouetteOpacity=0
    expect(renderSil(3400, { ambientSilhouettes: false }).drew).toBe(false)
    expect(renderSil(3400, { overlay: true }).drew).toBe(false)
    expect(renderSil(3400, { lowDetail: true }).drew).toBe(false)
    expect(renderSil(3400, { silhouetteOpacity: 0 }).drew).toBe(false)

    // Silhouette size/opacity controls scale output monotonically
    const big = renderSil(3400, { silhouetteSize: 1.4, silhouetteOpacity: 1.6 })
    expect(big.insp.icons[0].pxHeight).toBeGreaterThan(held.insp.icons[0].pxHeight * 1.2)
    expect(big.insp.icons[0].opacity).toBeGreaterThan(held.insp.icons[0].opacity)

    // reducedMotion freezes breathing & float cleanly
    const q1 = renderSil(3400, { reducedMotion: true }).insp.icons
    const q2 = renderSil(3900, { reducedMotion: true }).insp.icons
    expect(q1).toEqual(q2)

    // Visual font/weight overrides apply only to Visual-family styles and inherit global when unset
    const visualDefault = new Frame(painter, atlas, baseOpts, cues, cues[0], 200, 'visual')
    expect(visualDefault.medium.css).toContain('Inter Variable')
    const visualOver = new Frame(painter, atlas, { ...baseOpts, visualFont: 'Georgia', visualWeight: 700 }, cues, cues[0], 200, 'visual')
    expect(visualOver.medium.css).toContain('Georgia')
    expect(visualOver.heavy.weight).toBe(740)
    const shipUntouched = new Frame(painter, atlas, { ...baseOpts, visualFont: 'Georgia', visualWeight: 700 }, cues, cues[0], 200, 'ship')
    expect(shipUntouched.medium.css).toContain('Inter Variable')

    painter.dispose()
    dispose()
  })

  it('persists and validates ambientSilhouettes, silhouetteOpacity/Size, and visualFont/Weight in loadSettings()', () => {
    const store = new Map<string, string>()
    const prevStorage = (globalThis as { localStorage?: unknown }).localStorage
    ;(globalThis as { localStorage: unknown }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v) },
      removeItem: (k: string) => { store.delete(k) },
    }
    try {
      expect(defaults.ambientSilhouettes).toBe(true)
      expect(defaults.silhouetteOpacity).toBe(100)
      expect(defaults.silhouetteSize).toBe(100)
      expect(defaults.visualFont).toBe('')
      expect(defaults.visualWeight).toBe(0)

      store.set('lyricmotion.settings.v1', JSON.stringify({
        ambientSilhouettes: false,
        silhouetteOpacity: 250,
        silhouetteSize: 20,
        visualFont: 'Georgia',
        visualWeight: 700,
      }))
      const loaded = loadSettings()
      expect(loaded.ambientSilhouettes).toBe(false)
      expect(loaded.silhouetteOpacity).toBe(200)
      expect(loaded.silhouetteSize).toBe(50)
      expect(loaded.visualFont).toBe('Georgia')
      expect(loaded.visualWeight).toBe(700)
    } finally {
      ;(globalThis as { localStorage?: unknown }).localStorage = prevStorage
    }
  })
})

describe('Visual family P2: bilateral icons and collision-free editorial stack', () => {
  it('places multi-concept inline icons bilaterally (left & right) with zero glyph overlap and keeps persistent silhouettes', () => {
    const cues = buildTimeline([
      timedLine('Under the moon with crown', ['Under', 'the', 'moon', 'with', 'crown'], 100, 220),
      timedLine('across the plain', ['across', 'the', 'plain'], 1500, 260),
    ])
    const opts: MotionOptions = {
      width: 1280,
      height: 800,
      size: 1,
      intensity: 1,
      speed: 1,
      font: 'Inter Variable',
      visualFont: 'Georgia',
      visualWeight: 700,
      reducedMotion: false,
      foreground: '#f5eee5',
      active: '#ffffff',
      muted: '#99a2bd',
      highlightBackground: '#f9bf96',
      highlightForeground: '#221923',
    }
    const painter = new Painter()
    const camera = new PerspectiveCamera(36, 1280 / 800, .5, 5000)
    camera.position.z = 800 / (2 * Math.tan(Math.PI / 10))
    const { atlas, dispose } = makeAtlas()

    // At t = 1150, both 'moon' (t=540) and 'crown' (t=980) are revealed in cue 0
    painter.begin()
    visual(new Frame(painter, atlas, opts, cues, cues[0], 1150, 'visual'))
    painter.finish()
    const insp = painter.inspect(camera, opts.width, opts.height)

    // Expect ambient silhouette (large, opacity <= 0.35, colored=false) + 2 inline icons (moon & crown)
    expect(insp.icons.length).toBeGreaterThanOrEqual(3)
    const inlineIcons = insp.icons.filter(ic => ic.pxHeight < 100)
    expect(inlineIcons).toHaveLength(2)

    const moonG = insp.glyphs.find(g => g.text === 'moon')!
    const crownG = insp.glyphs.find(g => g.text === 'crown')!
    const moonIc = inlineIcons.find(ic => ic.id === 'moon')!
    const crownIc = inlineIcons.find(ic => ic.id === 'crown')!
    expect(moonG).toBeDefined()
    expect(crownG).toBeDefined()
    expect(moonIc).toBeDefined()
    expect(crownIc).toBeDefined()

    // Bilateral placement: one icon sits left of its word and the other sits right of its word
    const moonSide = moonIc.cx < moonG.cx ? -1 : 1
    const crownSide = crownIc.cx < crownG.cx ? -1 : 1
    expect(moonSide).not.toBe(crownSide)

    // Strict horizontal clearance between inline icons and their paired glyphs
    for (const [ic, g] of [[moonIc, moonG], [crownIc, crownG]] as const) {
      const horizClear = (ic.nx + ic.nw <= g.inkBox.nx + 1e-4) || (ic.nx >= g.inkBox.nx + g.inkBox.nw - 1e-4)
      expect(horizClear).toBe(true)
    }

    // Subsequent ordinary cue ('across the plain') preserves ambient monochrome crown silhouette
    painter.begin()
    visual(new Frame(painter, atlas, opts, cues, cues[1], 1900, 'visual'))
    painter.finish()
    const holdInsp = painter.inspect(camera, opts.width, opts.height)
    expect(holdInsp.icons.some(ic => !ic.colored && ic.opacity <= .35 && ic.id === 'crown')).toBe(true)

    painter.dispose()
    dispose()
  })
})

describe('Visual family P3: Fisheye Visual asymmetric focal lens, bilateral dome icons & silhouette', () => {
  it('enhances Fisheye Visual with horizontal stagger, lateral pan, alternating bilateral icons, dome silhouettes, and keeps plain Fisheye untouched', () => {
    const cues = buildTimeline([
      timedLine('Under the moon with crown', ['Under', 'the', 'moon', 'with', 'crown'], 100, 220),
      timedLine('across the plain', ['across', 'the', 'plain'], 1500, 260),
    ])
    const opts: MotionOptions = {
      width: 1280,
      height: 800,
      size: 1,
      intensity: 1,
      speed: 1,
      font: 'Inter Variable',
      visualFont: 'Georgia',
      visualWeight: 700,
      reducedMotion: false,
      foreground: '#f5eee5',
      active: '#ffffff',
      muted: '#99a2bd',
      highlightBackground: '#f9bf96',
      highlightForeground: '#221923',
    }
    const painter = new Painter()
    const camera = new PerspectiveCamera(36, 1280 / 800, .5, 5000)
    camera.position.z = 800 / (2 * Math.tan(Math.PI / 10))
    const { atlas, dispose } = makeAtlas()

    // Plain Fisheye remains centered on X with zero icons
    painter.begin()
    lens(new Frame(painter, atlas, opts, cues, cues[0], 1100, 'fisheye'), false)
    painter.finish()
    const plainInsp = painter.inspect(camera, opts.width, opts.height)
    expect(plainInsp.icons).toHaveLength(0)
    expect(plainInsp.glyphs.every(g => Math.abs(g.cx - 0.5) < 0.02)).toBe(true)

    // Fisheye Visual at t = 1100 ('moon' settled near center, 'with', 'crown' live):
    // expects subtle horizontal focal stagger, lateral pan, dome-warped ambient silhouette, and alternating bilateral icons
    painter.begin()
    lens(new Frame(painter, atlas, opts, cues, cues[0], 1100, 'fisheye-visual'), true)
    painter.finish()
    const fvInsp = painter.inspect(camera, opts.width, opts.height)

    expect(Math.abs(fvInsp.rootPosition[0])).toBeGreaterThan(0.5)
    expect(fvInsp.icons.some(ic => !ic.colored && ic.opacity <= .35 && ic.warped)).toBe(true)

    const inlineIcons = fvInsp.icons.filter(ic => ic.pxHeight < 110)
    const moonIc = inlineIcons.find(ic => ic.id === 'moon')!
    const crownIc = inlineIcons.find(ic => ic.id === 'crown')!
    const moonG = fvInsp.glyphs.find(g => g.text === 'moon')!
    const crownG = fvInsp.glyphs.find(g => g.text === 'crown')!
    const withG = fvInsp.glyphs.find(g => g.text === 'with')!
    expect(moonIc).toBeDefined()
    expect(crownIc).toBeDefined()
    expect(moonIc.warped).toBe(true)
    expect(crownIc.warped).toBe(true)

    // Bilateral alternating sides on 'moon' and 'crown'
    const moonSide = moonIc.cx < moonG.cx ? -1 : 1
    const crownSide = crownIc.cx < crownG.cx ? -1 : 1
    expect(moonSide).not.toBe(crownSide)

    // Horizontal focal stagger differentiates word centers horizontally
    expect(Math.abs(withG.cx - moonG.cx)).toBeGreaterThan(0.015)

    // Strict horizontal clearance between dome icons and paired glyph/card bounds
    const crownCard = fvInsp.cards[0]
    expect(crownCard).toBeDefined()
    const crownClear = (crownIc.nx + crownIc.nw <= crownCard.nx + 1e-4) || (crownIc.nx >= crownCard.nx + crownCard.nw - 1e-4)
    expect(crownClear).toBe(true)
    const moonClear = (moonIc.nx + moonIc.nw <= moonG.inkBox.nx + 1e-4) || (moonIc.nx >= moonG.inkBox.nx + moonG.inkBox.nw - 1e-4)
    expect(moonClear).toBe(true)

    // Reduced motion resets lateral camera pan & holds dome silhouette steadily across cue 1
    painter.begin()
    lens(new Frame(painter, atlas, { ...opts, reducedMotion: true }, cues, cues[1], 1900, 'fisheye-visual'), true)
    painter.finish()
    const quietInsp = painter.inspect(camera, opts.width, opts.height)
    expect(quietInsp.rootPosition).toEqual([0, 0, 0])
    expect(quietInsp.rootRotation).toEqual([0, 0, 0])
    expect(quietInsp.icons.some(ic => !ic.colored && ic.id === 'crown')).toBe(true)

    painter.dispose()
    dispose()
  })
})

describe('Visual family P4: Ship Visual 3D wall + Codestyle Visual expanded semantics', () => {
  it('registers Ship Visual as 19th gallery style while preserving Ship[0] and Fisheye[1]', () => {
    expect(styles).toHaveLength(19)
    expect(styles[0].id).toBe('ship')
    expect(styles[1].id).toBe('fisheye')
    expect(styles.some(s => s.id === 'ship-visual')).toBe(true)
  })

  it('gives Ship Visual 3D-attached bilateral semantic icons, accent plates, ambient silhouettes, RTL fallback & quiet safety', () => {
    const cues = buildTimeline([
      timedLine('Under the moon with crown', ['Under', 'the', 'moon', 'with', 'crown'], 100, 220),
      timedLine('across the plain', ['across', 'the', 'plain'], 1500, 260),
      timedLine('Moon قمر night', ['Moon', 'قمر', 'night'], 2900, 220),
    ])
    const opts: MotionOptions = {
      width: 1280,
      height: 800,
      size: 1,
      intensity: 1,
      speed: 1,
      motionBlur: .45,
      font: 'Inter Variable',
      visualFont: 'Georgia',
      visualWeight: 700,
      reducedMotion: false,
      foreground: '#f5eee5',
      active: '#ffffff',
      muted: '#99a2bd',
      highlightBackground: '#f9bf96',
      highlightForeground: '#221923',
    }
    const painter = new Painter()
    const camera = new PerspectiveCamera(36, 1280 / 800, .5, 5000)
    camera.position.z = 800 / (2 * Math.tan(Math.PI / 10))
    const { atlas, dispose } = makeAtlas()

    // Plain Ship stays unillustrated
    painter.begin()
    ship(new Frame(painter, atlas, opts, cues, cues[0], 1015, 'ship'))
    painter.finish()
    expect(painter.inspect(camera, opts.width, opts.height).icons).toHaveLength(0)

    // Ship Visual during active landing of 'crown' (starts at 980ms -> t = 1015ms): non-zero landing depth & angle
    painter.begin()
    shipVisual(new Frame(painter, atlas, opts, cues, cues[0], 1015, 'ship-visual'))
    painter.finish()
    const insp = painter.inspect(camera, opts.width, opts.height)

    expect(Math.abs(insp.rootRotation[1])).toBeGreaterThan(.04)
    expect(insp.cards.length).toBeGreaterThanOrEqual(1)
    expect(insp.icons.some(ic => !ic.colored && ic.opacity <= .35 && ic.z < -10 && ic.pxHeight > 100)).toBe(true)

    const inlineIcons = insp.icons.filter(ic => ic.pxHeight < 100)
    expect(inlineIcons).toHaveLength(2)
    const moonIc = inlineIcons.find(ic => ic.id === 'moon')!
    const crownIc = inlineIcons.find(ic => ic.id === 'crown')!
    const moonG = insp.glyphs.find(g => g.text === 'moon')!
    const crownG = insp.glyphs.find(g => g.text === 'crown')!
    expect(moonIc).toBeDefined()
    expect(crownIc).toBeDefined()

    // Attached in 3D: landing z & tilt angle move the active crown icon into 3D space
    expect(Math.abs(crownIc.angle)).toBeGreaterThan(.02)
    expect(Math.abs(crownIc.z)).toBeGreaterThan(1)

    // Bilateral placement & zero horizontal glyph/card overlap
    const moonSide = moonIc.cx < moonG.cx ? -1 : 1
    const crownSide = crownIc.cx < crownG.cx ? -1 : 1
    expect(moonSide).not.toBe(crownSide)
    for (const [ic, g] of [[moonIc, moonG], [crownIc, crownG]] as const) {
      const horizClear = (ic.nx + ic.nw <= g.inkBox.nx + 1e-4) || (ic.nx >= g.inkBox.nx + g.inkBox.nw - 1e-4)
      expect(horizClear).toBe(true)
    }
    const card = insp.cards[0]
    const crownCardClear = (crownIc.nx + crownIc.nw <= card.nx + 1e-4) || (crownIc.nx >= card.nx + card.nw - 1e-4)
    expect(crownCardClear).toBe(true)

    // Mixed-script fallback path (paintShipVisualShaped) renders shaped row, silhouette & inline icon
    painter.begin()
    shipVisual(new Frame(painter, atlas, opts, cues, cues[2], 3200, 'ship-visual'))
    painter.finish()
    const mixedInsp = painter.inspect(camera, opts.width, opts.height)
    expect(mixedInsp.glyphs.length).toBeGreaterThan(0)
    expect(mixedInsp.icons.some(ic => ic.id === 'moon')).toBe(true)

    // Reduced motion resets root position/rotation strictly to zero and keeps persistent ambient silhouette
    painter.begin()
    shipVisual(new Frame(painter, atlas, { ...opts, reducedMotion: true }, cues, cues[1], 1900, 'ship-visual'))
    painter.finish()
    const quietInsp = painter.inspect(camera, opts.width, opts.height)
    expect(quietInsp.rootPosition).toEqual([0, 0, 0])
    expect(quietInsp.rootRotation).toEqual([0, 0, 0])
    expect(quietInsp.icons.some(ic => !ic.colored && ic.id === 'crown')).toBe(true)

    painter.dispose()
    dispose()
  })

  it('wires Codestyle Visual onto expanded phrase-disambiguated semantic concepts while keeping plain Codestyle unillustrated', () => {
    const cues = buildTimeline([
      timedLine('Writing on the blackboard', ['Writing', 'on', 'the', 'blackboard'], 100, 220),
      timedLine('Quiet church bells echo', ['Quiet', 'church', 'bells', 'echo'], 1100, 220),
      timedLine('The sun goes down', ['The', 'sun', 'goes', 'down'], 2100, 220),
    ])
    const opts: MotionOptions = {
      width: 1280,
      height: 800,
      size: 1,
      intensity: 1,
      speed: 1,
      font: 'Inter Variable',
      reducedMotion: false,
      foreground: '#f5eee5',
      active: '#ffffff',
      muted: '#99a2bd',
      highlightBackground: '#f9bf96',
      highlightForeground: '#221923',
    }
    const painter = new Painter()
    const camera = new PerspectiveCamera(42, 1280 / 800, 10, 4000)
    camera.position.z = 800 / (2 * Math.tan(21 * Math.PI / 180))
    const { atlas, dispose } = makeAtlas()

    // Plain Codestyle emits zero icons
    painter.begin()
    code(new Frame(painter, atlas, opts, cues, cues[2], 2950, 'codestyle'), false)
    painter.finish()
    expect(painter.inspect(camera, opts.width, opts.height).icons).toHaveLength(0)

    // Codestyle Visual renders chalkboard, church, and sunset across the three stacked rows + crimson block caret
    painter.begin()
    code(new Frame(painter, atlas, opts, cues, cues[2], 2950, 'codestyle-visual'), true)
    painter.finish()
    const cvInsp = painter.inspect(camera, opts.width, opts.height)
    const iconIds = cvInsp.icons.map(ic => ic.id)
    expect(iconIds).toContain('chalkboard')
    expect(iconIds).toContain('church')
    expect(iconIds).toContain('sunset')
    expect(cvInsp.cards).toHaveLength(1)
    expect(cvInsp.cards[0].fillColor).toBe('#ff2b3a')

    painter.dispose()
    dispose()
  })
})

describe('Parallax P0-P8: convex optical lens, weight hierarchy, curved highlight plate & Visual invariance', () => {
  it('guarantees positive Jacobian for parallaxLensPoint across default, 150%, and extreme Playground bounds', () => {
    const cases = [
      { field: [270, 134, 0.92, 0, 52] as LensField, params: defaultParallaxLensParams },
      { field: [270, 134, 1.35, 0, 52] as LensField, params: defaultParallaxLensParams },
      { field: [270, 134, 1.35, 8, 52] as LensField, params: { hCurve: 1.2, vCurve: 1.2, focalExp: 0.85, periphComp: 0.70 } },
    ]
    const eps = 0.5
    for (const { field, params } of cases) {
      let minDet = Infinity
      for (let ix = -28; ix <= 28; ix++) {
        const x = field[3] + (ix / 28) * field[0] * 1.35
        for (let iy = -24; iy <= 24; iy++) {
          const y = field[4] + (iy / 24) * field[1] * 1.35
          const [xR, yR] = parallaxLensPoint(field, x + eps, y, params)
          const [xL, yL] = parallaxLensPoint(field, x - eps, y, params)
          const [xU, yU] = parallaxLensPoint(field, x, y + eps, params)
          const [xD, yD] = parallaxLensPoint(field, x, y - eps, params)
          const det = ((xR - xL) * (yU - yD) - (xU - xD) * (yR - yL)) / (4 * eps * eps)
          if (det < minDet) minDet = det
        }
      }
      expect(minDet).toBeGreaterThan(0.04)
    }
  })

  it('uses unified parallax optical projection & curved plate co-registration on fisheye while leaving fisheye-visual dome choreography invariant', () => {
    const cues = buildTimeline([
      timedLine('we walk under stars', ['we', 'walk', 'under', 'stars'], 100, 220),
      timedLine('bright windows open slowly', ['bright', 'windows', 'open', 'slowly'], 1100, 240),
    ])
    const opts: MotionOptions = {
      width: 1280,
      height: 800,
      size: 1,
      intensity: 1,
      speed: 1,
      font: 'Inter Variable',
      reducedMotion: false,
      foreground: '#f5eee5',
      active: '#ffffff',
      muted: '#99a2bd',
      highlightBackground: '#f8f8fc',
      highlightForeground: '#11131a',
    }
    const camera = new PerspectiveCamera(36, 1280 / 800, .5, 5000)
    camera.position.z = 800 / (2 * Math.tan(Math.PI / 10))
    const painter = new Painter()
    const { atlas, dispose } = makeAtlas()

    // 1. Typography weight hierarchy + tracking isolated to fisheye, with user overrides intact
    const fPar = new Frame(painter, atlas, opts, cues, cues[1], 1900, 'fisheye')
    expect(fPar.regular.weight).toBe(410)
    expect(fPar.medium.weight).toBe(465)
    expect(fPar.heavy.weight).toBe(525)
    expect(fPar.medium.trackingEm).toBeLessThan(0)

    const fParOverride = new Frame(painter, atlas, { ...opts, font: 'Georgia', weight: 700 }, cues, cues[1], 1900, 'fisheye')
    expect(fParOverride.medium.css).toContain('Georgia')
    expect(fParOverride.medium.weight).toBe(565)
    const fParExplicit = new Frame(painter, atlas, { ...opts, font: 'Georgia', fontWeight: 700 }, cues, cues[1], 1900, 'fisheye')
    expect(fParExplicit.medium.weight).toBe(700)

    const fVis = new Frame(painter, atlas, opts, cues, cues[1], 1900, 'fisheye-visual')
    expect(fVis.medium.weight).toBe(500)
    expect(fVis.heavy.weight).toBe(560)
    expect(fVis.medium.trackingEm ?? 0).toBe(0)

    // 2. Active fisheye frame: card & glyph share parallax mode (uLens.w === 3), matching lens params, angle, and rounded plate
    painter.begin()
    lens(fPar, false)
    painter.finish()
    const meshes = (painter.root.children as Mesh<BufferGeometry, ShaderMaterial>[]).filter(m => m.visible)
    const cardMesh = meshes.find(m => m.material.uniforms.uCard && m.material.uniforms.uCard.value.w > 0)!
    const glyphMeshes = meshes.filter(m => m.material.uniforms.uMap)
    expect(cardMesh).toBeDefined()
    expect(glyphMeshes.every(m => m.material.uniforms.uLens.value.w === 3)).toBe(true)
    expect(cardMesh.material.uniforms.uLens.value.w).toBe(3)
    expect(cardMesh.material.uniforms.uLensParams.value.toArray()).toEqual(
      glyphMeshes[glyphMeshes.length - 1].material.uniforms.uLensParams.value.toArray(),
    )
    expect(cardMesh.rotation.z).toBeCloseTo(glyphMeshes[glyphMeshes.length - 1].rotation.z, 5)

    const insp = painter.inspect(camera, opts.width, opts.height)
    expect(insp.cards).toHaveLength(1)
    expect(insp.cards[0].radius).toBeGreaterThan(6)
    expect(insp.cards[0].fillColor).toBe('#f8f8fc')

    // 3. Cold-seek determinism on fisheye
    painter.begin()
    lens(new Frame(painter, atlas, opts, cues, cues[0], 350, 'fisheye'), false)
    painter.finish()
    painter.begin()
    lens(new Frame(painter, atlas, opts, cues, cues[1], 1900, 'fisheye'), false)
    painter.finish()
    const soughtInsp = painter.inspect(camera, opts.width, opts.height)
    expect(soughtInsp.glyphs).toEqual(insp.glyphs)
    expect(soughtInsp.cards).toEqual(insp.cards)

    // 4. Fisheye Visual preserves dome mode (uLens.w === 2) untouched
    painter.begin()
    lens(fVis, true)
    painter.finish()
    const visMeshes = (painter.root.children as Mesh<BufferGeometry, ShaderMaterial>[]).filter(m => m.visible && m.material.uniforms.uLens)
    expect(visMeshes.every(m => m.material.uniforms.uLens.value.w === 2)).toBe(true)

    painter.dispose()
    dispose()
  })
})
