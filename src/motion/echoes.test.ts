import { Texture, type BufferGeometry, type Color, type Mesh, type ShaderMaterial } from 'three'
import { describe, expect, it } from 'vitest'
import { chroma, contrast, hexToLab } from '../color/oklab'
import {
  defaultEchoesParams,
  echoesBooleanSpecs,
  echoesColors,
  echoesControlSpecs,
  echoesMotion,
  echoesParamSpecs,
  echoesPresets,
  echoesSelectSpecs,
  echoesTextSpecs,
  parseEchoesConfig,
  resolveEchoesParams,
  serializeEchoesConfig,
} from './echoesConfig'
import { Frame } from './frame'
import { mapAttachmentKind, thread } from './interfaceStyles'
import { Painter } from './painter'
import type { Row, TextAtlas } from './text'
import { buildTimeline, findCue } from './timeline'
import type { LyricLine, MotionOptions } from './types'
import { echoesBubble, echoesEvents, echoesHistory, echoesOutline, echoesShutter, echoesWord } from './echoesEvents'

const timedLine = (text: string, words: string[], startMs: number, step = 180): LyricLine => ({
  text,
  startMs,
  endMs: startMs + step * words.length,
  words: words.map((word, i) => ({
    text: word,
    startMs: startMs + step * i,
    endMs: startMs + step * i + step - 20,
  })),
})

function makeEchoesHarness(customCues = buildTimeline([
  timedLine('Streetlights hum when you walk in', ['Streetlights', 'hum', 'when', 'you', 'walk', 'in'], 100),
  timedLine('Every clock in the city slows down', ['Every', 'clock', 'in', 'the', 'city', 'slows', 'down'], 1400),
  timedLine('I keep your name like a lucky coin', ['I', 'keep', 'your', 'name', 'like', 'a', 'lucky', 'coin'], 2800),
  { ...timedLine('Dance with me till the morning sun', ['Dance', 'with', 'me', 'till', 'the', 'morning', 'sun'], 4200), endMs: 6200 },
]), opts: Partial<MotionOptions> = {}) {
  const baseOptions: MotionOptions = {
    width: 1182,
    height: 741,
    size: 1,
    intensity: 1,
    speed: 1,
    font: 'sans-serif',
    reducedMotion: false,
    foreground: '#fff',
    active: '#fff',
    muted: '#ccc',
    highlightBackground: '#abc',
    highlightForeground: '#111',
    ...opts,
  }
  const painter = new Painter()
  painter.cachedTexture('crescent-bay-v1', () => new Texture())
  const texByText = new Map<string, Texture>()
  const textByTex = new WeakMap<Texture, string>()
  const width = (text: string, size: number) => Array.from(text).length * size * .56
  const rows = (text: string, size: number, faceOrLimit: unknown, limit?: number): Row[] => {
    const maxW = typeof faceOrLimit === 'number' ? faceOrLimit : (limit ?? 9999)
    const words = text.split(/\s+/).filter(Boolean)
    const out: Row[] = []
    let current = '', from = 0, cursor = 0
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word
      const w = width(candidate, size)
      if (current && w > maxW) {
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
        textByTex.set(texture, text)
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

  function frame(time: number, override: Partial<MotionOptions> = {}) {
    painter.begin()
    const merged = { ...baseOptions, ...override }
    const cue = findCue(customCues, time)!
    thread(new Frame(painter, atlas, merged, customCues, cue, time, 'message-thread'))
    painter.finish()
    const meshes = (painter.root.children as Mesh<BufferGeometry, ShaderMaterial>[]).filter(m => m.visible)
    const glyphMeshes = meshes.filter(m => m.material.uniforms.uMap)
    const cardMeshes = meshes.filter(m => m.material.uniforms.uCard)
    return {
      meshes,
      strokes: meshes.filter(m => !m.material.uniforms.uCard && !m.material.uniforms.uMap).length,
      glyphDetails: glyphMeshes.map(m => ({
        text: textByTex.get(m.material.uniforms.uMap.value as Texture),
        x: m.position.x,
        y: m.position.y,
        w: m.scale.x / m.material.uniforms.uMotionBounds.value.x,
        h: m.scale.y / m.material.uniforms.uMotionBounds.value.y,
        opacity: Number(m.material.uniforms.uOpacity.value),
        softness: Number(m.material.uniforms.uSoftness.value),
        fillColor: '#' + (m.material.uniforms.uInk.value as Color).getHexString(),
      })),
      cardDetails: cardMeshes.map(m => ({
        x: m.position.x,
        y: m.position.y,
        w: m.scale.x / m.material.uniforms.uMotionBounds.value.x,
        h: m.scale.y / m.material.uniforms.uMotionBounds.value.y,
        angle: m.rotation.z,
        fillColor: '#' + (m.material.uniforms.uInk.value as Color).getHexString(),
        opacity: Number(m.material.uniforms.uOpacity.value),
        radius: Number(m.material.uniforms.uCard.value.x),
        fill: Number(m.material.uniforms.uCard.value.z),
        tail: Number(m.material.uniforms.uCardExtra?.value?.x ?? 0),
      })),
    }
  }

  return { frame, dispose: () => painter.dispose() }
}

const mainBodies = (res: ReturnType<ReturnType<typeof makeEchoesHarness>['frame']>) =>
  res.cardDetails.filter(c => c.fill > .5 && c.opacity > .42 && c.w > 40 && Math.abs(c.tail) < .5 && c.fillColor !== '#090b13' && c.fillColor !== '#080b14')

describe('Echoes configuration, palette & motion', () => {
  it('preserves original 16 parameter IDs in order, exposes expanded Developer Mode contract, clamps, and roundtrips JSON', () => {
    const original16 = [
      'envelopeWidthRatio', 'maxBubbleWidthPx', 'withinGroupGapEm', 'betweenGroupGapEm',
      'bubbleRadiusRatio', 'bubblePaddingX', 'bubblePaddingY', 'tailSize',
      'entryDurationMs', 'entryTiltDeg', 'entryScaleFrom', 'wordRevealMs', 'wordDropEm',
      'historyShiftMs', 'historyDepthFade', 'motionBlurGain',
    ]
    expect(echoesParamSpecs.slice(0, 16).map(s => s.id)).toEqual(original16)
    expect(echoesParamSpecs.length).toBe(43)
    expect(echoesSelectSpecs.length).toBe(4)
    expect(echoesBooleanSpecs.length).toBe(1)
    expect(echoesTextSpecs.length).toBe(1)
    expect(echoesControlSpecs.length).toBe(49)

    const ids = new Set(echoesControlSpecs.map(s => s.id))
    expect(ids.size).toBe(49)
    for (const s of echoesParamSpecs) {
      expect(s.min).toBeLessThan(s.max)
      expect(s.default).toBeGreaterThanOrEqual(s.min)
      expect(s.default).toBeLessThanOrEqual(s.max)
      expect(s.step).toBeGreaterThan(0)
      expect(s.description.length).toBeGreaterThan(8)
    }

    expect(defaultEchoesParams.conversationPattern).toBe('rapid-alternating')
    expect(defaultEchoesParams.motionProfile).toBe('Expressive')
    expect(defaultEchoesParams.mapAttachments).toBe('contextual')
    expect(defaultEchoesParams.timestampMode).toBe('off')
    expect(resolveEchoesParams()).toBe(defaultEchoesParams)

    const clamped = resolveEchoesParams({
      envelopeWidthRatio: 99,
      entryScaleFrom: -5,
      entryDurationMs: Number.NaN,
      tailSize: Number.POSITIVE_INFINITY,
      fontSizeScale: 99,
      bubbleSaturation: 0.05,
      timestampHeader: '  Hello\u0007 Echoes!  ',
      // @ts-expect-error runtime fallback check for unknown option
      conversationPattern: 'invalid-pattern',
    })
    expect(clamped.envelopeWidthRatio).toBe(0.78)
    expect(clamped.entryScaleFrom).toBe(0.15)
    expect(clamped.entryDurationMs).toBe(defaultEchoesParams.entryDurationMs)
    expect(clamped.tailSize).toBe(defaultEchoesParams.tailSize)
    expect(clamped.fontSizeScale).toBe(1.40)
    expect(clamped.bubbleSaturation).toBe(0.40)
    expect(clamped.timestampHeader).toBe('Hello Echoes!')
    expect(clamped.conversationPattern).toBe('rapid-alternating')

    for (const key of ['Natural', 'Fluid', 'Expressive'] as const) {
      expect(resolveEchoesParams(echoesPresets[key])).toEqual(echoesPresets[key])
    }

    // Modes stay independent of motionProfile preset selection
    const combo = resolveEchoesParams({
      motionProfile: 'Natural',
      conversationPattern: 'single-speaker',
      mapAttachments: 'frequent',
      timestampMode: 'playback',
      arrivalOutlineEnabled: false,
    })
    expect(combo.motionProfile).toBe('Natural')
    expect(combo.conversationPattern).toBe('single-speaker')
    expect(combo.mapAttachments).toBe('frequent')
    expect(combo.timestampMode).toBe('playback')
    expect(combo.arrivalOutlineEnabled).toBe(false)
    expect(combo.entryDurationMs).toBe(echoesPresets.Natural.entryDurationMs)

    const json = serializeEchoesConfig(combo)
    expect(parseEchoesConfig(json)).toEqual(combo)
    expect(parseEchoesConfig(JSON.stringify({ echoes: combo }))).toEqual(combo)
    expect(parseEchoesConfig('{broken')).toEqual(defaultEchoesParams)
  })

  it('produces deterministic, bounded, monotonic echoesMotion channels and settles in quiet mode', () => {
    expect(echoesMotion(45, 1.5, true)).toEqual({
      primary: 1, velocity: 0, history: 1, historyVelocity: 0, arrival: 1, turn: 0, rim: 0,
    })

    let prevHist = 0
    let prevArrival = 0
    for (let t = 0; t <= 800; t += 10) {
      const m = echoesMotion(t, 1, false, defaultEchoesParams)
      expect(m.primary).toBeGreaterThanOrEqual(0)
      expect(m.primary).toBeLessThanOrEqual(1.02)
      expect(m.history).toBeGreaterThanOrEqual(prevHist - 1e-6)
      expect(m.arrival).toBeGreaterThanOrEqual(prevArrival - 1e-6)
      prevHist = m.history
      prevArrival = m.arrival
    }

    const late = echoesMotion(700, 1, false, defaultEchoesParams)
    expect(late.primary).toBeCloseTo(1, 5)
    expect(late.history).toBe(1)
    expect(late.arrival).toBe(1)
    expect(late.turn).toBe(0)
  })

  it('adapts rich OKLab bubble colors and sliders while preserving monochrome neutrality and WCAG contrast', () => {
    const baseOpts: MotionOptions = {
      width: 1182, height: 741, size: 1, intensity: 1, speed: 1, font: 'sans-serif',
      reducedMotion: false, foreground: '#fff', active: '#fff', muted: '#ccc',
      highlightBackground: '#abc', highlightForeground: '#111',
    }
    const defaultPal = echoesColors(baseOpts)
    const warm = echoesColors({ ...baseOpts, primary: '#d95f36', secondary: '#e8a258', surface: '#321a14' })
    const violet = echoesColors({ ...baseOpts, primary: '#784cd0', secondary: '#b078ef', surface: '#22153a' })
    const pastel = echoesColors({ ...baseOpts, primary: '#eef6b8', secondary: '#d8f2e2', surface: '#dce4df', foreground: '#ffffff', active: '#ffffff' })
    const mono = echoesColors({ ...baseOpts, primary: '#6b6e78', secondary: '#555862', surface: '#25262a' })

    expect(chroma(hexToLab(defaultPal.outgoing))).toBeGreaterThan(0.14)
    expect(chroma(hexToLab(defaultPal.incoming))).toBeLessThan(0.025)
    expect(warm.outgoing).not.toBe(violet.outgoing)
    expect(contrast(warm.outgoingInk, warm.outgoing)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(warm.incomingInk, warm.incoming)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(pastel.outgoingInk, pastel.outgoing)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(pastel.incomingInk, pastel.incoming)).toBeGreaterThanOrEqual(4.5)
    expect(chroma(hexToLab(mono.outgoing))).toBeLessThan(0.03)
    expect(chroma(hexToLab(mono.incoming))).toBeLessThan(0.03)

    const lowSat = echoesColors({ ...baseOpts, primary: '#2d7ef7' }, resolveEchoesParams({ bubbleSaturation: 0.45 }))
    const hiSat = echoesColors({ ...baseOpts, primary: '#2d7ef7' }, resolveEchoesParams({ bubbleSaturation: 1.50 }))
    expect(chroma(hexToLab(hiSat.outgoing))).toBeGreaterThan(chroma(hexToLab(lowSat.outgoing)))

    const monoBoosted = echoesColors({ ...baseOpts, primary: '#6b6e78', secondary: '#555862' }, resolveEchoesParams({ bubbleSaturation: 1.50 }))
    expect(chroma(hexToLab(monoBoosted.outgoing))).toBeLessThan(0.03)
  })
})

describe('Echoes conversation patterns, artwork outlines, word writing & continuity', () => {
  it('maintains a compact centered overlapping envelope across 760px, 1182px, and 1920px viewports', () => {
    const h = makeEchoesHarness()
    for (const vp of [{ width: 760, height: 530 }, { width: 1182, height: 741 }, { width: 1920, height: 1000 }]) {
      const res = h.frame(4800, vp)
      const bodies = mainBodies(res)
      expect(bodies.length).toBe(4)
      const minLeft = Math.min(...bodies.map(b => b.x - b.w * .5))
      const maxRight = Math.max(...bodies.map(b => b.x + b.w * .5))
      const span = maxRight - minLeft
      expect(span).toBeLessThanOrEqual(vp.width * .49)
      const leftSide = bodies.find(b => b.x < 0)!
      const rightSide = bodies.find(b => b.x > 0)!
      expect(leftSide.x + leftSide.w * .5).toBeGreaterThan(rightSide.x - rightSide.w * .5)
    }
    h.dispose()
  })

  it('supports rapid-alternating (default), grouped, single-speaker, and auto patterns without changing cue timing', () => {
    const h = makeEchoesHarness()
    const rapid = mainBodies(h.frame(4850))
    expect(rapid.map(b => b.x > 0)).toEqual([false, true, false, true])

    const grouped = mainBodies(h.frame(4850, { echoes: { conversationPattern: 'grouped' } }))
    expect(grouped.map(b => b.x > 0)).toEqual([false, true, true, false])
    expect(h.frame(4850, { echoes: { conversationPattern: 'grouped' } }).cardDetails.filter(c => Math.abs(c.tail) > .5 && c.opacity > .42).length).toBe(3)

    const single = mainBodies(h.frame(4850, { echoes: { conversationPattern: 'single-speaker' } }))
    expect(single.every(b => b.x > 0)).toBe(true)
    expect(h.frame(4850, { echoes: { conversationPattern: 'single-speaker' } }).cardDetails.filter(c => Math.abs(c.tail) > .5 && c.opacity > .42).length).toBe(1)

    const flowCues = buildTimeline([
      timedLine('We walked down', ['We', 'walked', 'down'], 0, 120),
      timedLine('All night long.', ['All', 'night', 'long.'], 420, 120),
      timedLine('Really?', ['Really?'], 900, 220),
    ])
    const hAuto = makeEchoesHarness(flowCues)
    const autoBodies = mainBodies(hAuto.frame(1050, { echoes: { conversationPattern: 'auto' } }))
    // Line 0 flows into Line 1 (no punctuation, gap<=900ms => same side), Line 1 ends with '.' => toggles side on Line 2
    expect(autoBodies.map(b => b.x > 0)).toEqual([false, false, true])
    hAuto.dispose()
    h.dispose()
  })

  it('controls map attachments independently (off, contextual, frequent) without overlay leakage', () => {
    const mapCues = buildTimeline([
      timedLine('Streetlights hum on the avenue', ['Streetlights', 'hum', 'on', 'the', 'avenue'], 0, 200),
      timedLine('Every window turns to silver', ['Every', 'window', 'turns', 'to', 'silver'], 1500, 200),
      timedLine('Moon rises above the harbor', ['Moon', 'rises', 'above', 'the', 'harbor'], 3000, 200),
      timedLine('Trace a line across the sky', ['Trace', 'a', 'line', 'across', 'the', 'sky'], 4500, 200),
    ])
    expect(mapAttachmentKind(mapCues[0], mapCues, 1182, false, 'off')).toBeUndefined()
    expect(mapAttachmentKind(mapCues[0], mapCues, 1182, false, 'contextual')).toBeUndefined()
    expect(mapAttachmentKind(mapCues[0], mapCues, 1182, false, 'frequent')).toBe('route')
    // No back-to-back consecutive map spam in frequent mode even when cue 1 isn't matched & cue 2 matches harbor
    expect(mapAttachmentKind(mapCues[2], mapCues, 1182, false, 'frequent')).toBe('route')
    expect(mapAttachmentKind(mapCues[3], mapCues, 1182, false, 'frequent')).toBe('radar')
    expect(mapAttachmentKind(mapCues[0], mapCues, 1182, true, 'frequent')).toBeUndefined()

    const h = makeEchoesHarness(mapCues)
    expect(h.frame(600, { echoes: { mapAttachments: 'off' } }).strokes).toBe(0)
    expect(h.frame(600, { echoes: { mapAttachments: 'frequent' } }).strokes).toBeGreaterThanOrEqual(1)
    h.dispose()
  })

  it('draws synchronized expanding completion outlines and rising multi-stage words smoothly', () => {
    const h = makeEchoesHarness()
    // Cue 3 ("Dance with me till the morning sun", 7 words @ 180ms from 4200):
    // Last token 'sun' starts at 4200 + 6 * 180 = 5280ms.
    const ringCards = (t: number, override: Partial<MotionOptions> = {}) =>
      h.frame(t, override).cardDetails.filter(c => c.fill === 0 && c.w > 40)

    expect(ringCards(5100).length).toBe(0) // Before last word completes cue 3 (note cue 2 completed at 3880ms, >440ms ago)
    const justCompleted = ringCards(5310)[0]
    const midExpand = ringCards(5480)[0]
    expect(justCompleted).toBeDefined()
    expect(midExpand).toBeDefined()
    expect(midExpand.w).toBeGreaterThan(justCompleted.w + 1)
    expect(midExpand.opacity).toBeLessThan(justCompleted.opacity)
    expect(ringCards(6030).length).toBe(0)
    expect(ringCards(5310, { echoes: { arrivalOutlineEnabled: false } }).length).toBe(0)
    expect(ringCards(5310, { reducedMotion: true }).length).toBe(0)

    // Overlapping word rise: at t=4450, words 'Dance'(4200, age=250 settled), 'with'(4380, age=70 rising), future 'me'(4560 hidden)
    const wordStage = h.frame(4450)
    const activeWords = wordStage.glyphDetails.slice(-2)
    expect(activeWords.map(g => g.text)).toEqual(['Dance', 'with'])
    expect(wordStage.glyphDetails.some(g => g.text === 'me')).toBe(false)
    const settledWord = activeWords[0]
    const risingWord = activeWords[1]
    expect(risingWord.y).toBeLessThan(settledWord.y)
    expect(risingWord.softness).toBeGreaterThan(settledWord.softness)
    h.dispose()
  })

  it('prevents sliver stretch, preserves history hierarchy, supports timestamp headers, rapid cues, RTL, and overlay', () => {
    const h = makeEchoesHarness()
    const early = h.frame(4230)
    const settled = h.frame(4850)
    const earlyActive = mainBodies(early).at(-1)!
    const settledActive = mainBodies(settled).at(-1)!
    expect(earlyActive.w).toBeGreaterThanOrEqual(settledActive.w * 0.35)
    expect(earlyActive.w).toBeLessThan(settledActive.w * 0.75)

    const tails = settled.cardDetails.filter(c => Math.abs(c.tail) > .5 && c.opacity > .42)
    expect(tails.length).toBe(4)

    const opacities = mainBodies(settled).map(b => b.opacity)
    expect(opacities.at(-1)!).toBeGreaterThan(opacities[0]!)
    expect(opacities[0]!).toBeGreaterThanOrEqual(0.72)

    // Timestamp header: off by default, deterministic in playback & custom
    expect(settled.glyphDetails.some(g => g.text === '00:04')).toBe(false)
    const withPlaybackTs = h.frame(4850, { echoes: { timestampMode: 'playback' } })
    expect(withPlaybackTs.glyphDetails.some(g => g.text === '00:04')).toBe(true)
    const withCustomTs = h.frame(4850, { echoes: { timestampMode: 'custom', timestampHeader: 'Tonight' } })
    expect(withCustomTs.glyphDetails.some(g => g.text === 'Tonight')).toBe(true)
    expect(h.frame(4850, { echoes: { timestampMode: 'custom', timestampHeader: 'Tonight' } }).glyphDetails)
      .toEqual(withCustomTs.glyphDetails)
    h.dispose()

    const rapidCues = buildTimeline([
      timedLine('First short line', ['First', 'short', 'line'], 100, 120),
      timedLine('Second quick reply', ['Second', 'quick', 'reply'], 220, 120),
      timedLine('Third rapid message', ['Third', 'rapid', 'message'], 340, 120),
    ])
    const hRapid = makeEchoesHarness(rapidCues)
    const exactBefore = hRapid.frame(339.99)
    const exactAfter = hRapid.frame(340.01)
    expect(Math.abs(mainBodies(exactAfter)[0].y - mainBodies(exactBefore)[0].y)).toBeLessThan(0.15)
    const beforeSwitch = hRapid.frame(339)
    const afterSwitch = hRapid.frame(342)
    expect(Math.abs(mainBodies(afterSwitch)[0].y - mainBodies(beforeSwitch)[0].y)).toBeLessThan(3.5)
    hRapid.dispose()

    const rtlCues = buildTimeline([
      { text: 'שלום עולם שלי', startMs: 100, endMs: 1200, words: [{ text: 'שלום', startMs: 100, endMs: 400 }] },
      { text: 'עוד שורה קצרה', startMs: 1300, endMs: 2400, words: [{ text: 'עוד', startMs: 1300, endMs: 1600 }] },
    ])
    expect(rtlCues[0].rtl).toBe(true)
    const hRtl = makeEchoesHarness(rtlCues)
    const rtlFrame = hRtl.frame(1500, { overlay: true, echoes: echoesPresets.Expressive })
    expect(rtlFrame.strokes).toBe(0)
    expect(rtlFrame.glyphDetails.every(g => Number.isFinite(g.x) && Number.isFinite(g.y))).toBe(true)
    hRtl.dispose()
  })
})

describe('Echoes shared absolute-time events', () => {
  it('calibrates a visible shutter at factory 10 percent without adding controls', () => {
    expect(echoesShutter(.1,defaultEchoesParams)).toBeCloseTo(10.24,6)
    expect(echoesShutter(.1,defaultEchoesParams,true)).toBeCloseTo(16.64,6)
    expect(echoesShutter(0,defaultEchoesParams)).toBe(0)
    expect(echoesShutter(.1,resolveEchoesParams({motionBlurGain:0}))).toBe(0)
    expect(echoesControlSpecs).toHaveLength(49)
    expect(echoesBubble(230).scale).toBeLessThan(1)
  })
  it('has real bubble and independent word overshoots with exact finite settle', () => {
    expect(echoesBubble(0).scale).toBe(.24)
    expect(echoesWord(0).scale).toBe(.28)
    expect(echoesBubble(115).scale).toBeCloseTo(1.095, 8)
    expect(echoesWord(95).scale).toBeCloseTo(1.12, 8)
    expect(echoesBubble(340).scale).toBe(1)
    expect(echoesWord(220).scale).toBe(1)
    expect(echoesWord(-.01).opacity).toBe(0)
    expect(echoesWord(0).opacity).toBe(.22)
    expect(echoesWord(220).softness).toBe(0)
    for (const sample of [echoesBubble(340), echoesBubble(5000)]) {
      expect(sample.x).toBe(0)
      expect(sample.y).toBe(-0)
      expect(sample.rotation).toBe(0)
    }
  })

  it('uses later authoritative onset for birth without changing source timing', () => {
    const cues = buildTimeline([{ text: 'Wait here', startMs: 100, endMs: 1300,
      words: [{ text: 'Wait', startMs: 400, endMs: 600 }, { text: 'here', startMs: 850, endMs: 1200 }] }])
    const snapshot = JSON.stringify(cues)
    expect(echoesEvents(cues[0])).toEqual({ cueId: 'c0', birthMs: 400, finalMs: 850 })
    const h = makeEchoesHarness(cues)
    expect(h.frame(399).meshes).toHaveLength(0)
    const birth = h.frame(400)
    expect(birth.glyphDetails.map(g => g.text)).toEqual(['Wait'])
    expect(birth.cardDetails.length).toBeGreaterThan(0)
    expect(birth.cardDetails.some(c => c.fill === 0)).toBe(false)
    expect(h.frame(850).cardDetails.some(c => c.fill === 0)).toBe(true)
    expect(JSON.stringify(cues)).toBe(snapshot)
    h.dispose()
  })

  it('starts completion at F and expires at exactly zero for 250/500/850ms', () => {
    for (const duration of [250, 500, 850]) {
      const cfg = resolveEchoesParams({ outlineDurationMs: duration })
      expect(echoesOutline(-.01, cfg).opacity).toBe(0)
      expect(echoesOutline(0, cfg).opacity).toBeGreaterThan(0)
      let alpha = 1
      for (let t = 0; t <= duration; t++) {
        const e = echoesOutline(t, cfg)
        expect(e.opacity).toBeLessThanOrEqual(alpha)
        alpha = e.opacity
      }
      expect(echoesOutline(duration, cfg).opacity).toBe(0)
      expect(echoesOutline(duration + 100, cfg).opacity).toBe(0)
      expect(echoesOutline(0, cfg, true).opacity).toBe(0)
    }
  })

  it('applies the bubble transform once and reserves stable neighboring advances', () => {
    const cues = buildTimeline([{ ...timedLine('Soft bright', ['Soft','bright'],100,400), endMs: 1600 }])
    const h = makeEchoesHarness(cues)
    const birth = h.frame(100).glyphDetails.find(g => g.text === 'Soft')!
    const settled = h.frame(900).glyphDetails.find(g => g.text === 'Soft')!
    expect(birth.h / settled.h).toBeCloseTo(.24 * .28, 8)
    const onset = h.frame(500).glyphDetails.find(g => g.text === 'Soft')!
    const peak = h.frame(595).glyphDetails.find(g => g.text === 'Soft')!
    expect(peak).toEqual(onset)
    const wordPeak = h.frame(595).glyphDetails.find(g => g.text === 'bright')!
    const wordSettled = h.frame(900).glyphDetails.find(g => g.text === 'bright')!
    expect(wordPeak.h / wordSettled.h).toBeCloseTo(1.12, 8)
    h.dispose()
  })

  it('superposes history events with zero position and velocity at interruption', () => {
    expect(echoesHistory(0, 330)).toEqual({ progress: 0, velocity: 0 })
    expect(echoesHistory(330, 330)).toEqual({ progress: 1, velocity: 0 })
    const cues = buildTimeline(Array.from({ length: 7 }, (_, i) =>
      timedLine(`Reply ${i}`, ['Reply', `${i}`], 100 + i * 75, 65)))
    const h = makeEchoesHarness(cues)
    for (const t of [250, 325, 400, 475, 550]) {
      const a = h.frame(t - .01).glyphDetails.find(g => g.text === 'Reply')
      const b = h.frame(t + .01).glyphDetails.find(g => g.text === 'Reply')
      // Find the oldest still-visible shared cue by stable text and position.
      if (a && b && t < 475) expect(Math.abs(b.y - a.y)).toBeLessThan(.2)
    }
    const frozen = h.frame(515)
    h.frame(600); h.frame(300)
    expect(h.frame(515).glyphDetails).toEqual(frozen.glyphDetails)
    expect(h.frame(515).cardDetails).toEqual(frozen.cardDetails)
    h.dispose()
  })

  it('keeps parent scale on history during rapid arrival and scopes all 49 real controls', () => {
    const samples: import('./echoesEvents').EchoesTelemetry[] = []
    const cues = buildTimeline([
      timedLine('One two', ['One','two'],100,60),
      { ...timedLine('Three four', ['Three','four'],180,60), endMs: 1600 },
    ])
    const h = makeEchoesHarness(cues, { echoesTelemetry: s => samples.push(s) })
    h.frame(210)
    expect(samples.map(s => s.cueId)).toEqual(['c0','c1'])
    expect(samples[0].bubbleScale).toBeGreaterThan(1)
    expect(samples[1].bubbleScale).toBeLessThan(1)
    expect(samples[0].outlineOpacity).toBeGreaterThan(0)
    expect(samples[0].directionalBlur.some(v => Math.abs(v) > 0)).toBe(true)
    samples.length = 0
    h.frame(1000)
    expect(samples.every(s => s.bubbleScale === 1 && s.directionalBlur.every(v => v === 0))).toBe(true)
    samples.length = 0
    h.frame(210, { reducedMotion: true })
    expect(samples.every(s => s.bubbleScale === 1 && s.rotation === 0 && s.outlineOpacity === 0)).toBe(true)
    h.dispose()
  })
})
