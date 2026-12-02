import type { ColorRepresentation } from 'three'
import { artCandidates, artForConcept, isFullColorArt, type ArtAsset } from '../illustrations/registry'
import { artFailed, artPainter, requestArt } from '../illustrations/runtime'
import { illustrationPositions } from '../illustrations/placement'
import {
  ellipse,
  lookupIcon,
  lookupIconSpec,
  resolveLineIconSpecs,
  shouldColorConcept,
  type Icon,
  type IconSpec,
} from './icons'
import { Painter, type GlyphPaint, type Paint, type Point } from './painter'
import { TextAtlas, face, mono, systemUiFont, type Face, type Row, type Run } from './text'
import { activeToken, clamp, settle, smooth, tokenIndex, type Cue, type Token } from './timeline'
import { normalizeStyleId, sceneTypography, type MotionOptions, type SceneTypography, type StyleId } from './types'

export { ellipse, lookupIcon, lookupIconSpec, resolveLineIconSpecs }
export type { Icon, IconSpec }

export function multiplier(value: number, min: number, max: number) {
  const v = Number.isFinite(value) ? value : 1
  return clamp(v > 4 ? v / 100 : v, min, max)
}

export class Frame {
  readonly w: number
  readonly h: number
  readonly unit: number
  readonly y: number
  readonly scale: number
  readonly intensity: number
  readonly speed: number
  readonly style: StyleId
  readonly typography: SceneTypography
  readonly regular: Face
  readonly medium: Face
  readonly heavy: Face
  readonly token?: Token
  readonly ti: number
  readonly foreground: string
  readonly active: string
  readonly muted: string
  readonly backing: string
  readonly onBacking: string
  readonly dpr: number
  readonly quiet: boolean
  readonly overlay: boolean
  readonly low: boolean
  readonly motionBlur: number
  readonly curvature: number
  readonly impact: number
  readonly accentIntensity: number
  readonly ambientSilhouettes: boolean
  readonly silhouetteOpacity: number
  readonly silhouetteSize: number

  constructor(
    readonly p: Painter, readonly atlas: TextAtlas,
    readonly options: MotionOptions, readonly cues: readonly Cue[],
    readonly cue: Cue, readonly time: number,
    styleId: string = 'ship',
  ) {
    this.w = options.width
    this.h = options.height
    this.overlay = options.overlay === true
    this.low = options.lowDetail === true
    this.style = normalizeStyleId(styleId)
    this.typography = sceneTypography[this.style]
    this.unit = clamp(Math.min(this.w / 1110, this.h / 680), .38, 1.5)
    this.y = this.overlay ? 0 : this.h * .066
    this.scale = multiplier(options.size, .5, 2)
    this.intensity = multiplier(options.intensity, 0, 2)
    this.speed = multiplier(options.speed, .25, 3)

    const userWeight = options.fontWeight
    const isVisualFamily = this.style === 'visual' || this.style === 'fisheye-visual' || this.style === 'ship-visual'
    const visualWeight = isVisualFamily && typeof options.visualWeight === 'number' && options.visualWeight >= 200
      ? options.visualWeight
      : undefined
    const dial = visualWeight ?? (Number.isFinite(options.weight) ? options.weight! : 600)
    const weightOffset = dial - 600
    const visualFontOverride = isVisualFamily ? options.visualFont?.trim() : undefined
    const customFont = visualFontOverride || options.font?.trim()
    const useUserFont = !!customFont && (
      this.typography.fontRole === 'kinetic'
      || customFont.startsWith('Eonara Imported ') || customFont.startsWith('LyricMotion Imported ')
      || (customFont !== 'Inter Variable' && customFont !== 'Segoe UI Variable')
    )
    const family = useUserFont
      ? customFont!
      : this.typography.fontRole === 'mono'
        ? mono.css
        : this.typography.fontRole === 'system'
          ? systemUiFont
          : customFont || 'Inter Variable'

    const explicit = typeof userWeight === 'number' && Number.isFinite(userWeight)
    const parallaxW = this.style === 'fisheye' ? options.parallaxOverrides?.typographyWeight : undefined
    const explicitParallax = typeof parallaxW === 'number' && Number.isFinite(parallaxW) && parallaxW >= 200
    const regWeight = explicit ? userWeight - 80 : explicitParallax ? parallaxW - 55 : this.typography.historyWeight + weightOffset
    const medWeight = explicit ? userWeight : explicitParallax ? parallaxW : this.typography.normalWeight + weightOffset
    const hvyWeight = explicit ? userWeight + 80 : explicitParallax ? parallaxW + 60 : this.typography.displayWeight + weightOffset
    const trackHist = this.style === 'fisheye' ? -0.005 : 0
    const trackFocal = this.style === 'fisheye' ? -0.015 : 0
    const trackCard = this.style === 'fisheye' ? -0.008 : 0
    this.regular = face(family, clamp(regWeight, 300, 900), trackHist)
    this.medium = face(family, clamp(medWeight, 300, 900), trackFocal)
    this.heavy = face(family, clamp(hvyWeight, 350, 900), trackCard)
    this.token = activeToken(cue, time)
    this.ti = this.token?.tokenIndex ?? tokenIndex(cue, time)
    this.dpr = clamp(options.pixelRatio ?? 1.5, 1, 2.5)
    this.foreground = options.foreground || '#f5eee5'
    this.active = options.active || '#fff1dc'
    this.muted = options.muted || '#c6c5d2'
    this.backing = options.highlightBackground || '#f9bf96'
    this.onBacking = options.highlightForeground || '#221923'
    this.quiet = options.reducedMotion || this.intensity === 0
    const rawBlur = options.motionBlur ?? .10
    this.motionBlur = this.quiet || this.low ? 0 : multiplier(rawBlur, 0, 1)
    this.curvature = options.reducedMotion ? 0 : multiplier(options.opticalCurvature ?? 1, 0, 1.5)
    this.impact = this.quiet ? 0 : multiplier(options.motionImpact ?? 1, 0, 1.5)
    this.accentIntensity = multiplier(options.accentIntensity ?? 1, 0, 1.5)
    this.ambientSilhouettes = options.ambientSilhouettes !== false
    this.silhouetteOpacity = options.silhouetteOpacity === 0 ? 0 : multiplier(options.silhouetteOpacity ?? 1, 0, 2)
    this.silhouetteSize = multiplier(options.silhouetteSize ?? 1, .35, 2)
  }

  get motion() { return this.quiet ? 0 : this.intensity }
  get start() { return this.cue.startMs }
  get previous() { return this.cues[this.cue.index - 1] }
  get next() { return this.cues[this.cue.index + 1] }
  get lane() { return this.w * (this.overlay ? .86 : .72) }

  /** Responsive shutter gain mapping 0->0, default 0.10->0.487, max 1.0->1.45. */
  blurGain() {
    return this.motionBlur <= 0 ? 0 : (.38 + 1.07 * this.motionBlur) * smooth(this.motionBlur / .04)
  }

  advance(duration: number, start = this.start) {
    return this.quiet ? 1 : clamp((this.time - start) / (duration / this.speed))
  }

  em(atBaseline: number) { return atBaseline * this.unit * this.scale }

  fit(text: string, nominal: number, f: Face, width: number) {
    const raw = this.atlas.width(text, nominal, f)
    return Math.max(1, nominal * Math.min(1, width / Math.max(1, raw)))
  }

  run(text: string, nominal: number, f = this.medium, width = this.lane, outline = this.overlay) {
    return this.atlas.get(text, this.fit(text, nominal, f, width), f, this.dpr, outline)
  }

  word(text: string, x: number, y: number, nominal: number, color: ColorRepresentation,
    p: GlyphPaint = {}, f = this.medium, width = this.lane, outline = this.overlay) {
    const run = this.run(text, nominal, f, width, outline)
    this.p.glyph(run, x, y, color, p)
    return run
  }

  row(cue: Cue, row: Row, run: Run, x: number, y: number, base: ColorRepresentation, accent: ColorRepresentation, p: GlyphPaint = {}, f = this.medium, nominal = 30) {
    const mark = cue === this.cue ? this.mark(cue, row, run, f, nominal) : undefined
    const color = cue === this.cue && (cue.mixed || !cue.timed) && this.token ? accent : base
    this.p.glyph(run, x, y, color, { ...p, accent, mark })
  }

  /** The mask is applied to a full shaped run. Mixed-direction visual order is not
   * inferable from Canvas metrics; those lines emphasize as a single shaped unit. */
  mark(cue: Cue, row: Row, run: Run, f: Face, nominal: number): readonly [number, number] | undefined {
    if (!this.token || !cue.timed || cue.mixed || this.token.to <= row.from || this.token.from >= row.to) return undefined
    const a = this.atlas.width(row.text.slice(0, Math.max(0, this.token.from - row.from)), nominal, f)
    const b = this.atlas.width(row.text.slice(0, Math.min(row.text.length, this.token.to - row.from)), nominal, f)
    return run.rtl
      ? [(run.width - run.padding - b - 1) / run.width, (run.width - run.padding - a + 1) / run.width]
      : [(run.padding + a - 1) / run.width, (run.padding + b + 1) / run.width]
  }

  rows(cue: Cue, nominal: number, width: number, f = this.medium, variant = this.style) {
    return this.atlas.rows(cue.text, nominal, f, width, variant)
  }

  page(cue: Cue, rows: readonly Row[], limit: number) {
    const i = cue === this.cue ? Math.max(0, rows.findIndex(row => row.to > (this.token ?? cue.tokens[this.ti]).from)) : rows.length - 1
    const a = Math.floor(i / limit) * limit
    return rows.slice(a, a + limit)
  }

  framedLine(text: string, x: number, y: number, size: number, width: number, f = this.medium, p: GlyphPaint = {}) {
    this.word(text, x, y, size, this.active, p, f, width)
  }

  rule(x1: number, x2: number, y: number, color: ColorRepresentation, opacity = .22) {
    this.p.path([[x1, y], [x2, y]], color, 1, { opacity })
  }

  circle(x: number, y: number, r: number, color: ColorRepresentation, p: Paint = {}) {
    this.p.card(x, y, r * 2, r * 2, color, { ...p, radius: r * 2 })
  }

  icon(
    text: string,
    x: number,
    y: number,
    size: number,
    color: ColorRepresentation,
    progress = 1,
    opacity = 1,
    paint: GlyphPaint = {},
    context?: { prev?: string; next?: string; spec?: IconSpec; ambient?: boolean; anchor?: readonly [number, number] },
  ) {
    const family = ['visual', 'fisheye-visual', 'ship-visual', 'codestyle-visual'].includes(this.style)
    const spec = context?.spec ?? lookupIconSpec(text, { prev: context?.prev, next: context?.next, legacy: !family })
    if (!spec) return false
    const ambient = context?.ambient === true
    const opacityDial = family && !ambient ? multiplier(this.options.illustrationOpacity ?? 1, 0, 1) : 1
    const effOpacity = clamp(opacity) * opacityDial * (progress < 1 ? clamp(.35 + .65 * progress) : 1)
    if (effOpacity <= .005) return true
    const mode = ambient ? this.options.ambientIllustrationMode ?? 'filled' : this.options.illustrationMode ?? 'duotone'
    let colored = paint.colored ?? (spec.concept ? shouldColorConcept(spec.concept, mode) : false)
    const art = family ? artForConcept(spec.id, spec.concept?.lemmas, spec.concept?.emoji) : undefined
    let asset: ArtAsset | undefined, image: HTMLImageElement | undefined
    for (const candidate of artCandidates(art, mode === 'procedural' && !spec.hasDedicatedDrawer ? 'outline' : mode)) {
      if (artFailed(candidate.id)) continue
      asset = candidate
      image = requestArt(candidate)
      break
    }
    // Missing optional packs fall through to the next compatible local variant.
    // A new subject without an original drawing remains text-only while loading,
    // never an unrelated generic star used merely to inflate illustration counts.
    if (family && art && !image && !spec.hasDedicatedDrawer) return true
    if (image) colored = mode !== 'filled' && mode !== 'monochrome' && isFullColorArt(asset!)
    // Existing icon shader multiplies monochrome RGB by lyric ink. Normalize
    // imported black SVG strokes to white alpha masks instead of changing that
    // shared shader (which would alter unrelated procedural/native styles).
    const specialist = ['chalk', 'chalk_stick', 'wire', 'tightrope', 'cable', 'wire_tightrope_step'].includes(spec.id)
    const draw = image ? artPainter(image, mode, !colored) : family && (mode === 'procedural' || specialist) ? spec.proceduralPaint : spec.paint
    const id = image ? `${spec.id}@${asset!.id}:${mode}` : family && mode === 'procedural' ? `${spec.id}#procedural` : spec.id
    const scale = progress < 1 ? 1 - .14 * (1 - progress) : 1
    const sized = size * (family && !ambient ? multiplier(this.options.illustrationSize ?? 1, .5, 1.5) : 1)
    const place = family && !ambient ? this.options.illustrationPlacement ?? 'auto' : 'auto'
    const anchor = context?.anchor
    const positions = illustrationPositions(x, y, sized - size, anchor, place, paint.angle)
    for (const [px, py] of positions) {
      // Never move text to satisfy a decorative control; drop only off-stage art.
      if (Math.abs(px) + sized * .5 > this.w * .49) continue
      this.p.icon(id, draw, px, py, sized * scale, color, { ...paint, colored, opacity: effOpacity })
    }
    return true
  }
}

export function lift(f: Frame, duration: number, distance: number, start?: number) {
  return (1 - settle(f.advance(duration, start))) * distance * f.motion
}
