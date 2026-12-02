export interface LyricWord {
  readonly startMs: number
  readonly endMs: number
  readonly text: string
  readonly timingOrigin?: 'source-word' | 'estimated' | 'generated-asr'
}

export interface LyricLine extends LyricWord {
  readonly words?: readonly LyricWord[]
}

import type { IllustrationMode } from '../illustrations/registry'
import type { EchoesParams } from './echoesConfig'
export type { IllustrationMode } from '../illustrations/registry'
export type { EchoesParams } from './echoesConfig'

/** Dev/experimental optical tuning overrides for Parallax (fisheye) Playground. */
export interface ParallaxOverrides {
  readonly horizontalCurvature?: number
  readonly verticalCurvature?: number
  readonly focalExpansion?: number
  readonly peripheralCompression?: number
  readonly slotSpacing?: number
  readonly cameraTilt?: number
  readonly lateralDisplacement?: number
  readonly typographyWeight?: number
  readonly highlightCurvature?: number
  readonly highlightCornerRadius?: number
  readonly transitionImpact?: number
}

export interface MotionOptions {
  /** Development Motion Lab override; not a persisted production setting. Syntax only. */
  syntaxMotion?: Partial<import('./syntaxMotion').SyntaxMotion>
  syntaxEntry?: Partial<import('./syntaxEntry').SyntaxEntry>
  /** Inspection only: reconstruct camera at this absolute time, never the media clock. */
  syntaxFreezeMs?: number
  syntaxLayout?: {
    x?: number; y?: number; z?: number
    pitch?: number; yaw?: number; roll?: number; fov?: number
    lineSpacing?: number; historyOpacity?: number
    alignment?: 'left'|'center'|'right'; fontFamily?: string; fontWeight?: number
  }
  width: number
  height: number
  foreground: string
  active: string
  muted: string
  highlightBackground: string
  highlightForeground: string
  /** Optional semantic palette roles for styles that harmonize dark/primary surfaces (e.g. Echoes). */
  primary?: string
  secondary?: string
  surface?: string
  /** Optional developer tuning parameters scoped to Echoes (message-thread). */
  echoes?: Partial<EchoesParams>
  /** Read-only local fixture instrumentation; never saved in preferences. */
  echoesTelemetry?: (sample: import('./echoesEvents').EchoesTelemetry) => void
  font: string
  /** Optional Visual-family typeface override (empty = inherit global font). */
  visualFont?: string
  /** Optional Visual-family weight override (0/undefined = inherit global weight). */
  visualWeight?: number
  /** 1 is default (100 is also accepted for percentage-based controls). */
  size: number
  intensity: number
  speed: number
  reducedMotion: boolean
  /** True on the desktop overlay: drops nonessential scene decoration. */
  overlay?: boolean
  /** Global weight dial. 600 is neutral; scene-specific role weights remain distinct. */
  weight?: number
  /** Absolute normal weight for a controlled scene/font comparison. */
  fontWeight?: number
  pixelRatio?: number
  lowDetail?: boolean
  contrast?: number
  motionBlur?: number
  constellationMode?: 'automatic' | 'astronomical' | 'procedural'
  constellation?: string
  branchFamily?: string
  webSpider?: boolean
  mapWorld?: string
  mapVariation?: number
  mapWorldLocked?: boolean
  mapSemantic?: boolean
  notificationVariant?: string
  paymentVariant?: string
  /** 1 is default (100 is also accepted). Scales Fisheye curvature & 3D perspective tilt; forced 0 in reducedMotion. */
  opticalCurvature?: number
  /** 1 is default (100 is also accepted). Scales overshoot/recoil/tilt amplitudes without shifting cue timestamps. */
  motionImpact?: number
  /** 1 is default (100 is also accepted). Scales backed card border/sheen/glow and caret glow. */
  accentIntensity?: number
  illustrationMode?: IllustrationMode
  illustrationDensity?: number
  illustrationSize?: number
  illustrationOpacity?: number
  illustrationPlacement?: import('../illustrations/registry').IllustrationPlacement
  ambientIllustrationMode?: IllustrationMode
  /** Persistent calm monochrome background motifs behind Visual-family styles (default true). */
  ambientSilhouettes?: boolean
  /** 1 is default (100 accepted for percentage sliders). */
  silhouetteOpacity?: number
  /** 1 is default (100 accepted for percentage sliders). */
  silhouetteSize?: number
  /** Dev-only Playground optical/typography overrides for Parallax (fisheye). */
  parallaxOverrides?: ParallaxOverrides
}

export const styles = [
  { id: 'ship', name: 'Odyssey', category: 'Typography', description: 'Words surge through a cinematic corridor of depth and motion.' },
  { id: 'fisheye', name: 'Parallax', category: 'Typography', description: 'Lyrics unfold through a shifting optical perspective.' },
  { id: 'visual', name: 'Reverie', category: 'Typography', description: 'An intimate composition of typography and meaningful imagery.' },
  { id: 'fisheye-visual', name: 'Parallax Illustrated', category: 'Typography', description: 'Semantic illustrations emerge within a sculpted optical landscape.' },
  { id: 'ship-visual', name: 'Odyssey Illustrated', category: 'Typography', description: 'Expressive illustrations accompany powerful kinetic typography.' },
  { id: 'codestyle', name: 'Syntax', category: 'Typography', description: 'Lyrics emerge through the expressive rhythm of code.' },
  { id: 'codestyle-visual', name: 'Syntax Illustrated', category: 'Typography', description: 'Computational typography meets visual storytelling.' },
  { id: 'ink', name: 'Inkwell', category: 'Typography', description: 'Typography emerges through the organic diffusion of ink.' },
  { id: 'book-writing', name: 'Chronicle', category: 'Typography', description: 'Lyrics unfold across the turning pages of a living book.' },
  { id: 'handwriting-pen', name: 'Quill', category: 'Typography', description: 'Words are written through expressive calligraphic motion.' },
  { id: 'branches', name: 'Arbor', category: 'Spatial', description: 'Words grow through organically connected branches.' },
  { id: 'web', name: 'Arachne', category: 'Spatial', description: 'Lyrics are woven into an intricate living network of silk.' },
  { id: 'traumatizing-spider', name: 'Arachnophobia', category: 'Spatial', description: 'A haunting encounter with an unsettling eight-legged weaver.' },
  { id: 'constellation', name: 'Astralis', category: 'Spatial', description: 'Words illuminate stars and reveal celestial formations.' },
  { id: 'orbit-360', name: 'Celestial Orbit', category: 'Spatial', description: 'Typography surrounds the viewer in an immersive orbital composition.' },
  { id: 'message-thread', name: 'Echoes', category: 'Interface', description: 'Lyrics unfold through a sequence of conversations.' },
  { id: 'payments', name: 'Ledger', category: 'Interface', description: 'Words take shape through an elegantly structured transaction interface.' },
  { id: 'map-journey', name: 'Atlas', category: 'Spatial', description: 'A cinematic journey through evolving worlds.' },
  { id: 'notifications', name: 'Pulse', category: 'Interface', description: 'Lyrics arrive through layered, expressive notification compositions.' },
] as const

export type StyleId = typeof styles[number]['id']

export type FontRole = 'kinetic' | 'system' | 'mono'
export type WrapPolicy = 'word-wall' | 'column' | 'row' | 'compact'
export type ContrastRole = 'accent-plate' | 'high-contrast' | 'editorial' | 'card'

export interface SceneTypography {
  readonly fontRole: FontRole
  readonly normalWeight: number
  readonly displayWeight: number
  readonly historyWeight: number
  readonly lineHeightRatio: number
  readonly maxInkWidth: number
  readonly wrapPolicy: WrapPolicy
  readonly opticalMarginEm: number
  readonly contrastRole: ContrastRole
}

const kineticDefault: SceneTypography = {
  fontRole: 'kinetic',
  normalWeight: 560,
  displayWeight: 670,
  historyWeight: 480,
  lineHeightRatio: 1.15,
  maxInkWidth: .86,
  wrapPolicy: 'word-wall',
  opticalMarginEm: .04,
  contrastRole: 'accent-plate',
}

export const sceneTypography: Record<StyleId, SceneTypography> = {
  'traumatizing-spider': { ...kineticDefault, normalWeight: 530, displayWeight: 640, historyWeight: 460, lineHeightRatio: 1.28, maxInkWidth: .84, wrapPolicy: 'row', opticalMarginEm: .02, contrastRole: 'card' },
  ship: { ...kineticDefault, normalWeight: 510, displayWeight: 590, historyWeight: 470, lineHeightRatio: 1.14, maxInkWidth: .84, wrapPolicy: 'word-wall', opticalMarginEm: .05, contrastRole: 'accent-plate' },
  'ship-visual': { ...kineticDefault, normalWeight: 510, displayWeight: 590, historyWeight: 470, lineHeightRatio: 1.14, maxInkWidth: .84, wrapPolicy: 'word-wall', opticalMarginEm: .05, contrastRole: 'accent-plate' },
  fisheye: { ...kineticDefault, normalWeight: 465, displayWeight: 525, historyWeight: 410, lineHeightRatio: 1.24, maxInkWidth: .75, wrapPolicy: 'column', opticalMarginEm: .03, contrastRole: 'high-contrast' },
  visual: { ...kineticDefault, normalWeight: 530, displayWeight: 640, historyWeight: 460, lineHeightRatio: 1.18, maxInkWidth: .76, wrapPolicy: 'column', opticalMarginEm: .04, contrastRole: 'editorial' },
  'fisheye-visual': { ...kineticDefault, normalWeight: 500, displayWeight: 560, historyWeight: 460, lineHeightRatio: 1.24, maxInkWidth: .76, wrapPolicy: 'column', opticalMarginEm: .03, contrastRole: 'high-contrast' },
  codestyle: { fontRole: 'mono', normalWeight: 520, displayWeight: 560, historyWeight: 450, lineHeightRatio: 1.36, maxInkWidth: .78, wrapPolicy: 'row', opticalMarginEm: 0, contrastRole: 'high-contrast' },
  'codestyle-visual': { fontRole: 'mono', normalWeight: 520, displayWeight: 560, historyWeight: 450, lineHeightRatio: 1.36, maxInkWidth: .78, wrapPolicy: 'row', opticalMarginEm: 0, contrastRole: 'high-contrast' },
  ink: { ...kineticDefault, normalWeight: 520, displayWeight: 680, historyWeight: 440, lineHeightRatio: 1.24, maxInkWidth: .78, wrapPolicy: 'column', opticalMarginEm: .04, contrastRole: 'editorial' },
  'book-writing': { ...kineticDefault, normalWeight: 510, displayWeight: 640, historyWeight: 420, lineHeightRatio: 1.36, maxInkWidth: .76, wrapPolicy: 'column', opticalMarginEm: .02, contrastRole: 'editorial' },
  'handwriting-pen': { ...kineticDefault, normalWeight: 500, displayWeight: 640, historyWeight: 420, lineHeightRatio: 1.32, maxInkWidth: .78, wrapPolicy: 'column', opticalMarginEm: .03, contrastRole: 'editorial' },
  branches: { ...kineticDefault, normalWeight: 540, displayWeight: 650, historyWeight: 460, lineHeightRatio: 1.15, maxInkWidth: .90, wrapPolicy: 'compact', opticalMarginEm: .02, contrastRole: 'editorial' },
  web: { ...kineticDefault, normalWeight: 540, displayWeight: 660, historyWeight: 460, lineHeightRatio: 1.15, maxInkWidth: .86, wrapPolicy: 'compact', opticalMarginEm: .02, contrastRole: 'card' },
  constellation: { ...kineticDefault, normalWeight: 520, displayWeight: 640, historyWeight: 450, lineHeightRatio: 1.15, maxInkWidth: .88, wrapPolicy: 'compact', opticalMarginEm: .02, contrastRole: 'editorial' },
  'orbit-360': { ...kineticDefault, normalWeight: 520, displayWeight: 640, historyWeight: 450, lineHeightRatio: 1.24, maxInkWidth: .82, wrapPolicy: 'column', opticalMarginEm: .03, contrastRole: 'high-contrast' },
  'message-thread': { fontRole: 'system', normalWeight: 420, displayWeight: 510, historyWeight: 400, lineHeightRatio: 1.22, maxInkWidth: .70, wrapPolicy: 'row', opticalMarginEm: 0, contrastRole: 'card' },
  payments: { fontRole: 'system', normalWeight: 520, displayWeight: 610, historyWeight: 470, lineHeightRatio: 1.20, maxInkWidth: .88, wrapPolicy: 'row', opticalMarginEm: 0, contrastRole: 'card' },
  'map-journey': { ...kineticDefault, normalWeight: 540, displayWeight: 640, historyWeight: 470, lineHeightRatio: 1.14, maxInkWidth: .84, wrapPolicy: 'row', opticalMarginEm: .02, contrastRole: 'card' },
  notifications: { fontRole: 'system', normalWeight: 520, displayWeight: 620, historyWeight: 460, lineHeightRatio: 1.14, maxInkWidth: .88, wrapPolicy: 'row', opticalMarginEm: 0, contrastRole: 'card' },
}

export function normalizeStyleId(styleId: string): StyleId {
  if (styleId === 'thread') return 'message-thread'
  if (styleId === 'map') return 'map-journey'
  return (styleId in sceneTypography ? styleId : 'ship') as StyleId
}
