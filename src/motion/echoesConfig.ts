import { hexToLab, labToHex, chroma, clamp as labClamp, mixLab, normalizeHex, contrast } from '../color/oklab'
import { clamp, smooth } from './timeline'
import type { MotionOptions } from './types'

export type EchoesConversationPattern = 'rapid-alternating' | 'grouped' | 'single-speaker' | 'auto'
export type EchoesMotionProfile = 'Natural' | 'Fluid' | 'Expressive'
export type EchoesMapAttachmentMode = 'off' | 'contextual' | 'frequent'
export type EchoesTimestampMode = 'off' | 'local' | 'playback' | 'custom'

export interface EchoesParams {
  // Layout & grouping (original IDs preserved)
  readonly envelopeWidthRatio: number
  readonly maxBubbleWidthPx: number
  readonly withinGroupGapEm: number
  readonly betweenGroupGapEm: number
  // Bubble geometry & styling (original IDs preserved)
  readonly bubbleRadiusRatio: number
  readonly bubblePaddingX: number
  readonly bubblePaddingY: number
  readonly tailSize: number
  // Cohesive entry & words (original IDs preserved)
  readonly entryDurationMs: number
  readonly entryTiltDeg: number
  readonly entryScaleFrom: number
  readonly wordRevealMs: number
  readonly wordDropEm: number
  // History dynamics (original IDs preserved)
  readonly historyShiftMs: number
  readonly historyDepthFade: number
  readonly motionBlurGain: number

  // Runtime conversation & presentation modes (P0, P6)
  readonly conversationPattern: EchoesConversationPattern
  readonly motionProfile: EchoesMotionProfile
  readonly mapAttachments: EchoesMapAttachmentMode
  readonly timestampMode: EchoesTimestampMode
  readonly timestampHeader: string
  readonly arrivalOutlineEnabled: boolean

  // Typography & OKLab color appearance (P1, P2)
  readonly fontSizeScale: number
  readonly bubbleSaturation: number
  readonly bubbleBrightness: number
  readonly bubbleOpacity: number
  readonly incomingDarkness: number
  readonly highlightIntensity: number

  // Expressive arrival outline (P3)
  readonly outlineIntensity: number
  readonly outlineExpansionPx: number
  readonly outlineDurationMs: number
  readonly outlineOpacity: number

  // Refined word emergence & history legibility (P4, P5)
  readonly wordScaleFrom: number
  readonly wordSoftness: number
  readonly historyMinOpacity: number
  readonly entryPeakScale: number
  readonly entryGrowthMs: number
  readonly entryDamping: number
  readonly entryOffsetX: number
  readonly entryOffsetY: number
  readonly wordPeakScale: number
  readonly wordInitialOpacity: number
  readonly wordSharpening: number
  readonly wordEasing: number
  readonly incomingBlurGain: number
  readonly historyBlurGain: number
  readonly blurVelocitySensitivity: number
  readonly outlineStrokePx: number
  readonly outlineFadePower: number
}

export type EchoesControlGroup =
  | 'modes'
  | 'layout'
  | 'bubble'
  | 'color'
  | 'outline'
  | 'entry'
  | 'words'
  | 'history'
  | 'header'

export type EchoesNumericKey = {
  [K in keyof EchoesParams]: EchoesParams[K] extends number ? K : never
}[keyof EchoesParams]

export type EchoesBooleanKey = {
  [K in keyof EchoesParams]: EchoesParams[K] extends boolean ? K : never
}[keyof EchoesParams]

export type EchoesEnumKey = 'conversationPattern' | 'motionProfile' | 'mapAttachments' | 'timestampMode'

export interface EchoesParamSpec {
  readonly id: EchoesNumericKey
  readonly kind?: 'number'
  readonly label: string
  readonly group: EchoesControlGroup
  readonly default: number
  readonly min: number
  readonly max: number
  readonly step: number
  readonly unit: string
  readonly description: string
}

export interface EchoesSelectSpec {
  readonly id: EchoesEnumKey
  readonly kind: 'select'
  readonly label: string
  readonly group: EchoesControlGroup
  readonly default: string
  readonly options: readonly { readonly value: string; readonly label: string }[]
  readonly description: string
}

export interface EchoesBooleanSpec {
  readonly id: EchoesBooleanKey
  readonly kind: 'boolean'
  readonly label: string
  readonly group: EchoesControlGroup
  readonly default: boolean
  readonly description: string
}

export interface EchoesTextSpec {
  readonly id: 'timestampHeader'
  readonly kind: 'text'
  readonly label: string
  readonly group: EchoesControlGroup
  readonly default: string
  readonly maxLength: number
  readonly description: string
}

export type EchoesControlSpec =
  | (EchoesParamSpec & { readonly kind: 'number' })
  | EchoesSelectSpec
  | EchoesBooleanSpec
  | EchoesTextSpec

const expressiveMotionDefaults = Object.freeze({
  envelopeWidthRatio: 0.46,
  maxBubbleWidthPx: 470,
  withinGroupGapEm: 0.30,
  betweenGroupGapEm: 0.82,
  bubbleRadiusRatio: 0.488,
  bubblePaddingX: 18,
  bubblePaddingY: 10.5,
  tailSize: 0.94,
  entryDurationMs: 340,
  entryTiltDeg: 7,
  entryScaleFrom: 0.24,
  wordRevealMs: 220,
  wordDropEm: 0.34,
  historyShiftMs: 330,
  historyDepthFade: 0.52,
  motionBlurGain: 0.80,
  fontSizeScale: 1.08,
  bubbleSaturation: 1.24,
  bubbleBrightness: 1.00,
  bubbleOpacity: 0.98,
  incomingDarkness: 1.06,
  highlightIntensity: 0.50,
  outlineIntensity: 0.85,
  outlineExpansionPx: 14,
  outlineDurationMs: 750,
  outlineOpacity: 0.78,
  wordScaleFrom: 0.28,
  wordSoftness: 0.32,
  historyMinOpacity: 0.74,
  entryPeakScale: 1.095,
  entryGrowthMs: 115,
  entryDamping: 1.4,
  entryOffsetX: 18,
  entryOffsetY: 22,
  wordPeakScale: 1.12,
  wordInitialOpacity: 0.22,
  wordSharpening: 1.6,
  wordEasing: 1.4,
  incomingBlurGain: 0.8,
  historyBlurGain: 1.3,
  blurVelocitySensitivity: 1,
  outlineStrokePx: 1.5,
  outlineFadePower: 1.3,
})

const modeDefaults = Object.freeze({
  conversationPattern: 'rapid-alternating' as EchoesConversationPattern,
  motionProfile: 'Expressive' as EchoesMotionProfile,
  mapAttachments: 'contextual' as EchoesMapAttachmentMode,
  timestampMode: 'off' as EchoesTimestampMode,
  timestampHeader: 'Today',
  arrivalOutlineEnabled: true,
})

export const defaultEchoesParams: EchoesParams = Object.freeze({
  ...modeDefaults,
  ...expressiveMotionDefaults,
})

export const echoesPresets: Record<EchoesMotionProfile, EchoesParams> = {
  Natural: Object.freeze({
    ...defaultEchoesParams,
    motionProfile: 'Natural',
    entryDurationMs: 280,
    entryTiltDeg: 3.0,
    entryScaleFrom: 0.90,
    entryPeakScale: 1.025,
    wordPeakScale: 1.035,
    wordRevealMs: 170,
    wordDropEm: 0.18,
    wordScaleFrom: 0.92,
    wordSoftness: 0.18,
    historyShiftMs: 350,
    historyDepthFade: 0.62,
    motionBlurGain: 0.55,
    outlineIntensity: 0.58,
    outlineExpansionPx: 7.5,
    outlineDurationMs: 380,
    outlineOpacity: 0.48,
  }),
  Fluid: Object.freeze({
    ...defaultEchoesParams,
    motionProfile: 'Fluid',
    entryDurationMs: 360,
    entryTiltDeg: 2.8,
    entryScaleFrom: 0.89,
    entryPeakScale: 1.045,
    wordPeakScale: 1.055,
    wordRevealMs: 235,
    wordDropEm: 0.22,
    wordScaleFrom: 0.88,
    wordSoftness: 0.22,
    historyShiftMs: 420,
    historyDepthFade: 0.48,
    motionBlurGain: 0.85,
    outlineIntensity: 0.72,
    outlineExpansionPx: 11,
    outlineDurationMs: 500,
    outlineOpacity: 0.56,
  }),
  Expressive: defaultEchoesParams,
}

export const echoesParamSpecs: readonly EchoesParamSpec[] = [
  // Original 16 IDs preserved in stable order
  { id: 'envelopeWidthRatio', label: 'Envelope Width', group: 'layout', default: defaultEchoesParams.envelopeWidthRatio, min: 0.28, max: 0.78, step: 0.02, unit: 'ratio', description: 'Centered conversation column width factor relative to stage' },
  { id: 'maxBubbleWidthPx', label: 'Max Bubble Width', group: 'layout', default: defaultEchoesParams.maxBubbleWidthPx, min: 240, max: 560, step: 10, unit: 'px', description: 'Maximum bubble width before text wraps onto another line' },
  { id: 'withinGroupGapEm', label: 'Same-Side Gap', group: 'layout', default: defaultEchoesParams.withinGroupGapEm, min: 0.18, max: 0.60, step: 0.02, unit: 'em', description: 'Vertical spacing between consecutive bubbles from the same speaker' },
  { id: 'betweenGroupGapEm', label: 'Turn Gap', group: 'layout', default: defaultEchoesParams.betweenGroupGapEm, min: 0.50, max: 1.40, step: 0.02, unit: 'em', description: 'Vertical spacing when the active speaker switches sides' },
  { id: 'bubbleRadiusRatio', label: 'Capsule Roundness', group: 'bubble', default: defaultEchoesParams.bubbleRadiusRatio, min: 0.22, max: 0.50, step: 0.005, unit: 'ratio', description: 'Single-row capsule corner radius relative to bubble height' },
  { id: 'bubblePaddingX', label: 'Padding X', group: 'bubble', default: defaultEchoesParams.bubblePaddingX, min: 10, max: 28, step: 0.5, unit: 'px', description: 'Horizontal inset inside each bubble' },
  { id: 'bubblePaddingY', label: 'Padding Y', group: 'bubble', default: defaultEchoesParams.bubblePaddingY, min: 6, max: 20, step: 0.5, unit: 'px', description: 'Vertical inset inside each bubble' },
  { id: 'tailSize', label: 'Tail Scale', group: 'bubble', default: defaultEchoesParams.tailSize, min: 0.45, max: 1.35, step: 0.05, unit: 'x', description: 'Scale of the bottom-most group corner tail' },
  { id: 'entryDurationMs', label: 'Entry Duration', group: 'entry', default: defaultEchoesParams.entryDurationMs, min: 140, max: 600, step: 10, unit: 'ms', description: 'Duration of bubble scale, opacity, and tilt settle' },
  { id: 'entryTiltDeg', label: 'Entry Tilt', group: 'entry', default: defaultEchoesParams.entryTiltDeg, min: 0, max: 8, step: 0.2, unit: 'deg', description: 'Initial subtle angle toward anchor side during arrival' },
  { id: 'entryScaleFrom', label: 'Entry Scale', group: 'entry', default: defaultEchoesParams.entryScaleFrom, min: 0.15, max: 1.00, step: 0.01, unit: 'x', description: 'Cohesive initial bubble scale at onset before settling to 1.0' },
  { id: 'wordRevealMs', label: 'Word Reveal', group: 'words', default: defaultEchoesParams.wordRevealMs, min: 60, max: 360, step: 5, unit: 'ms', description: 'Sequential multi-stage word rise and sharpen duration' },
  { id: 'wordDropEm', label: 'Word Drop', group: 'words', default: defaultEchoesParams.wordDropEm, min: 0, max: 0.45, step: 0.02, unit: 'em', description: 'Initial downward displacement of newly active words' },
  { id: 'historyShiftMs', label: 'History Scroll', group: 'history', default: defaultEchoesParams.historyShiftMs, min: 160, max: 650, step: 10, unit: 'ms', description: 'Connected upward travel duration for older messages' },
  { id: 'historyDepthFade', label: 'History Attenuation', group: 'history', default: defaultEchoesParams.historyDepthFade, min: 0, max: 1.5, step: 0.05, unit: 'x', description: 'Opacity falloff intensity across older message tiers' },
  { id: 'motionBlurGain', label: 'Motion Blur', group: 'history', default: defaultEchoesParams.motionBlurGain, min: 0, max: 1.5, step: 0.05, unit: 'x', description: 'Vertical directional velocity blur gain during turns' },

  // Typography & OKLab palette refinements (P1, P2)
  { id: 'fontSizeScale', label: 'Text Size Scale', group: 'layout', default: defaultEchoesParams.fontSizeScale, min: 0.80, max: 1.40, step: 0.02, unit: 'x', description: 'Viewport-aware scale multiplier for Echoes message typography' },
  { id: 'bubbleSaturation', label: 'Bubble Saturation', group: 'color', default: defaultEchoesParams.bubbleSaturation, min: 0.40, max: 1.60, step: 0.04, unit: 'x', description: 'OKLab chroma richness multiplier on chromatic palettes (neutral preserved)' },
  { id: 'bubbleBrightness', label: 'Bubble Brightness', group: 'color', default: defaultEchoesParams.bubbleBrightness, min: 0.70, max: 1.35, step: 0.02, unit: 'x', description: 'OKLab outgoing bubble lightness multiplier with WCAG contrast protection' },
  { id: 'bubbleOpacity', label: 'Bubble Opacity', group: 'color', default: defaultEchoesParams.bubbleOpacity, min: 0.60, max: 1.00, step: 0.01, unit: 'x', description: 'Fill opacity multiplier for rendered message bubbles' },
  { id: 'incomingDarkness', label: 'Incoming Darkness', group: 'color', default: defaultEchoesParams.incomingDarkness, min: 0.65, max: 1.40, step: 0.02, unit: 'x', description: 'Velvet obsidian darkness depth on incoming conversation bubbles' },
  { id: 'highlightIntensity', label: 'Highlight Intensity', group: 'color', default: defaultEchoesParams.highlightIntensity, min: 0, max: 1.20, step: 0.05, unit: 'x', description: 'Sheen and subtle top-rim highlight contrast on bubbles' },

  // Expressive arrival outline (P3)
  { id: 'outlineIntensity', label: 'Outline Intensity', group: 'outline', default: defaultEchoesParams.outlineIntensity, min: 0, max: 1.50, step: 0.05, unit: 'x', description: 'Border thickness and accent luminance on expanding completion outlines' },
  { id: 'outlineExpansionPx', label: 'Outline Expansion', group: 'outline', default: defaultEchoesParams.outlineExpansionPx, min: 2, max: 24, step: 0.5, unit: 'px', description: 'Maximum outward perimeter growth of the rounded completion ring' },
  { id: 'outlineDurationMs', label: 'Outline Duration', group: 'outline', default: defaultEchoesParams.outlineDurationMs, min: 180, max: 1000, step: 10, unit: 'ms', description: 'Synchronized media-time lifespan of the completion outline' },
  { id: 'outlineOpacity', label: 'Outline Opacity', group: 'outline', default: defaultEchoesParams.outlineOpacity, min: 0, max: 1.00, step: 0.02, unit: 'x', description: 'Peak opacity of the expanding arrival outline' },

  // Word-writing & history readability (P4, P5)
  { id: 'wordScaleFrom', label: 'Word Start Scale', group: 'words', default: defaultEchoesParams.wordScaleFrom, min: 0.20, max: 1.00, step: 0.01, unit: 'x', description: 'Initial word scale before independent growth and overshoot' },
  { id: 'wordSoftness', label: 'Word Entry Softness', group: 'words', default: defaultEchoesParams.wordSoftness, min: 0, max: 0.60, step: 0.02, unit: 'x', description: 'Initial optical edge softness that sharpens upward onto the baseline' },
  { id: 'historyMinOpacity', label: 'History Min Opacity', group: 'history', default: defaultEchoesParams.historyMinOpacity, min: 0.25, max: 0.95, step: 0.02, unit: 'x', description: 'Minimum opacity floor keeping recent conversation turns legible' },
  { id: 'entryPeakScale', label: 'Bubble Peak Scale', group: 'entry', default: defaultEchoesParams.entryPeakScale, min: 1, max: 1.18, step: .005, unit: 'x', description: 'Elastic bubble overshoot before settling' },
  { id: 'entryGrowthMs', label: 'Bubble Growth', group: 'entry', default: defaultEchoesParams.entryGrowthMs, min: 45, max: 200, step: 5, unit: 'ms', description: 'Time to peak scale, bounded by entry duration' },
  { id: 'entryDamping', label: 'Bubble Damping', group: 'entry', default: defaultEchoesParams.entryDamping, min: .5, max: 3, step: .1, unit: 'x', description: 'Damping of the return from peak to rest' },
  { id: 'entryOffsetX', label: 'Side Displacement', group: 'entry', default: defaultEchoesParams.entryOffsetX, min: 0, max: 40, step: 1, unit: 'px', description: 'Side mirrored displacement at message birth' },
  { id: 'entryOffsetY', label: 'Vertical Displacement', group: 'entry', default: defaultEchoesParams.entryOffsetY, min: 0, max: 50, step: 1, unit: 'px', description: 'Downward displacement at message birth' },
  { id: 'wordPeakScale', label: 'Word Overshoot', group: 'words', default: defaultEchoesParams.wordPeakScale, min: 1, max: 1.2, step: .005, unit: 'x', description: 'Independent peak scale with reserved word advances' },
  { id: 'wordInitialOpacity', label: 'Word Initial Opacity', group: 'words', default: defaultEchoesParams.wordInitialOpacity, min: .02, max: 1, step: .02, unit: 'x', description: 'Opacity at the exact word onset sample' },
  { id: 'wordSharpening', label: 'Word Sharpening', group: 'words', default: defaultEchoesParams.wordSharpening, min: .5, max: 4, step: .1, unit: 'x', description: 'Optical softness decay toward the baseline' },
  { id: 'wordEasing', label: 'Word Growth Easing', group: 'words', default: defaultEchoesParams.wordEasing, min: .7, max: 2.5, step: .1, unit: 'x', description: 'Shape of the smooth word attack curve' },
  { id: 'incomingBlurGain', label: 'Incoming Blur', group: 'entry', default: defaultEchoesParams.incomingBlurGain, min: 0, max: 2, step: .05, unit: 'x', description: 'Projected translation, rotation and growth blur' },
  { id: 'historyBlurGain', label: 'History Blur', group: 'history', default: defaultEchoesParams.historyBlurGain, min: 0, max: 2, step: .05, unit: 'x', description: 'Directional blur on moving historical bubbles' },
  { id: 'blurVelocitySensitivity', label: 'Velocity Sensitivity', group: 'history', default: defaultEchoesParams.blurVelocitySensitivity, min: .2, max: 3, step: .1, unit: 'x', description: 'Shutter sensitivity to projected motion velocity' },
  { id: 'outlineStrokePx', label: 'Outline Stroke', group: 'outline', default: defaultEchoesParams.outlineStrokePx, min: .4, max: 3, step: .05, unit: 'px', description: 'Completion contour stroke width before intensity' },
  { id: 'outlineFadePower', label: 'Outline Fade Easing', group: 'outline', default: defaultEchoesParams.outlineFadePower, min: .5, max: 4, step: .1, unit: 'x', description: 'Monotonic fade envelope reaching exactly zero' },
]

export const echoesSelectSpecs: readonly EchoesSelectSpec[] = [
  {
    id: 'conversationPattern',
    kind: 'select',
    label: 'Conversation Pattern',
    group: 'modes',
    default: 'rapid-alternating',
    options: [
      { value: 'rapid-alternating', label: 'Rapid Alternating' },
      { value: 'grouped', label: 'Grouped Conversation' },
      { value: 'single-speaker', label: 'Single Speaker' },
      { value: 'auto', label: 'Automatic Contextual' },
    ],
    description: 'Controls turn alternation on genuine cue streams without modifying cue timings',
  },
  {
    id: 'motionProfile',
    kind: 'select',
    label: 'Motion Profile',
    group: 'modes',
    default: 'Expressive',
    options: [
      { value: 'Expressive', label: 'Expressive' },
      { value: 'Natural', label: 'Natural' },
      { value: 'Fluid', label: 'Fluid' },
    ],
    description: 'Independent motion curve preset (Natural, Fluid, Expressive)',
  },
  {
    id: 'mapAttachments',
    kind: 'select',
    label: 'Map Attachments',
    group: 'modes',
    default: 'contextual',
    options: [
      { value: 'off', label: 'Off' },
      { value: 'contextual', label: 'Contextual' },
      { value: 'frequent', label: 'Frequent (Semantic)' },
    ],
    description: 'Controls embedded procedural map cards triggered by spatial lyric phrases',
  },
  {
    id: 'timestampMode',
    kind: 'select',
    label: 'Header Timestamp',
    group: 'header',
    default: 'off',
    options: [
      { value: 'off', label: 'Off' },
      { value: 'playback', label: 'Playback Time' },
      { value: 'local', label: 'Local Time' },
      { value: 'custom', label: 'Custom Header' },
    ],
    description: 'Optional minimal Eonara conversation header above the thread',
  },
]

export const echoesBooleanSpecs: readonly EchoesBooleanSpec[] = [
  {
    id: 'arrivalOutlineEnabled',
    kind: 'boolean',
    label: 'Arrival Outline Ring',
    group: 'outline',
    default: true,
    description: 'Draws a synchronized expanding rounded outline when a message completes',
  },
]

export const echoesTextSpecs: readonly EchoesTextSpec[] = [
  {
    id: 'timestampHeader',
    kind: 'text',
    label: 'Custom Header Text',
    group: 'header',
    default: 'Today',
    maxLength: 32,
    description: 'Text displayed above the conversation when Header Timestamp is set to Custom',
  },
]

/** Unified typed adapter schema for global Developer Mode binding (Codex integration contract). */
export const echoesControlSpecs: readonly EchoesControlSpec[] = [
  ...echoesSelectSpecs,
  ...echoesBooleanSpecs,
  ...echoesTextSpecs,
  ...echoesParamSpecs.map(s => ({ ...s, kind: 'number' as const })),
]

const validPatterns = new Set<EchoesConversationPattern>(['rapid-alternating', 'grouped', 'single-speaker', 'auto'])
const validProfiles = new Set<EchoesMotionProfile>(['Natural', 'Fluid', 'Expressive'])
const validMaps = new Set<EchoesMapAttachmentMode>(['off', 'contextual', 'frequent'])
const validTimestamps = new Set<EchoesTimestampMode>(['off', 'local', 'playback', 'custom'])
const numericSpecMap = new Map(echoesParamSpecs.map(s => [s.id, s]))

export function resolveEchoesParams(partial?: Partial<EchoesParams>): EchoesParams {
  if (!partial) return defaultEchoesParams
  const profile = partial.motionProfile && validProfiles.has(partial.motionProfile)
    ? partial.motionProfile
    : defaultEchoesParams.motionProfile
  const base = echoesPresets[profile]
  const out = { ...base } as Record<keyof EchoesParams, number | string | boolean>

  out.motionProfile = profile
  if (partial.conversationPattern && validPatterns.has(partial.conversationPattern)) {
    out.conversationPattern = partial.conversationPattern
  } else {
    out.conversationPattern = defaultEchoesParams.conversationPattern
  }
  if (partial.mapAttachments && validMaps.has(partial.mapAttachments)) {
    out.mapAttachments = partial.mapAttachments
  } else {
    out.mapAttachments = defaultEchoesParams.mapAttachments
  }
  if (partial.timestampMode && validTimestamps.has(partial.timestampMode)) {
    out.timestampMode = partial.timestampMode
  } else {
    out.timestampMode = defaultEchoesParams.timestampMode
  }
  if (typeof partial.arrivalOutlineEnabled === 'boolean') {
    out.arrivalOutlineEnabled = partial.arrivalOutlineEnabled
  } else {
    out.arrivalOutlineEnabled = defaultEchoesParams.arrivalOutlineEnabled
  }
  if (typeof partial.timestampHeader === 'string') {
    const clean = partial.timestampHeader.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 32)
    out.timestampHeader = clean || defaultEchoesParams.timestampHeader
  } else {
    out.timestampHeader = defaultEchoesParams.timestampHeader
  }

  for (const spec of echoesParamSpecs) {
    const raw = partial[spec.id]
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      out[spec.id] = clamp(raw, spec.min, spec.max)
    }
  }
  return out as unknown as EchoesParams
}

export function serializeEchoesConfig(params: Partial<EchoesParams>): string {
  return JSON.stringify(resolveEchoesParams(params), null, 2)
}

export function parseEchoesConfig(rawJson: string): EchoesParams {
  try {
    const parsed = JSON.parse(rawJson)
    const candidate = parsed && typeof parsed === 'object' && 'echoes' in parsed
      ? (parsed as { echoes?: Partial<EchoesParams> }).echoes
      : parsed
    if (!candidate || typeof candidate !== 'object') return defaultEchoesParams
    return resolveEchoesParams(candidate as Partial<EchoesParams>)
  } catch {
    return defaultEchoesParams
  }
}

export interface EchoesMotionState {
  readonly primary: number
  readonly velocity: number
  readonly history: number
  readonly historyVelocity: number
  readonly arrival: number
  readonly turn: number
  readonly rim: number
}

/**
 * Deterministic, absolute-time motion channels scoped exclusively to Echoes.
 * Leaves shared interfaceMotion() intact for Ledger and Pulse variants.
 */
export function echoesMotion(
  ageMs: number,
  speed = 1,
  quiet = false,
  params: EchoesParams = defaultEchoesParams,
): EchoesMotionState {
  if (quiet) {
    return { primary: 1, velocity: 0, history: 1, historyVelocity: 0, arrival: 1, turn: 0, rim: 0 }
  }
  const safeSpeed = clamp(Number.isFinite(speed) ? speed : 1, 0.25, 3)
  const t = Math.max(0, ageMs) * safeSpeed
  const entryDur = clamp(params.entryDurationMs, numericSpecMap.get('entryDurationMs')!.min, numericSpecMap.get('entryDurationMs')!.max)
  const histDur = clamp(params.historyShiftMs, numericSpecMap.get('historyShiftMs')!.min, numericSpecMap.get('historyShiftMs')!.max)

  // Critically-damped-leaning 2nd-order settle scaled cleanly to entryDurationMs (zeta = 0.82 => <1.2% crisp overshoot)
  const zeta = 0.82
  const omega = 4.65 / (entryDur * 0.42)
  const root = Math.sqrt(1 - zeta * zeta)
  const wd = omega * root
  const decay = Math.exp(-zeta * omega * t)
  const primary = t >= entryDur * 1.45 ? 1 : 1 - decay * (Math.cos(wd * t) + (zeta / root) * Math.sin(wd * t))
  const velocity = t >= entryDur * 1.45 ? 0 : (omega / root) * decay * Math.sin(wd * t) * safeSpeed

  // Connected history shift with analytic derivative
  const h = clamp(t / histDur)
  const history = 1 - (1 - h) ** 3
  const historyVelocity = h >= 1 ? 0 : (3 * (1 - h) ** 2 / histDur) * safeSpeed

  // Cohesive arrival envelope for bubble scale/opacity (quartic ease-out over entryDurationMs)
  const a = clamp(t / entryDur)
  const arrival = 1 - (1 - a) ** 4

  // Smooth monotonic-decaying entry tilt (negligible bounce)
  const tiltDecay = t >= entryDur * 1.35 ? 0 : Math.exp(-t / (entryDur * 0.27)) * Math.cos((t / entryDur) * 1.65)
  const rim = (1 - smooth(t / Math.max(220, entryDur * 1.25))) ** 2

  return { primary, velocity, history, historyVelocity, arrival, turn: tiltDecay, rim }
}

export interface EchoesPalette {
  readonly outgoing: string
  readonly outgoingAccent: string
  readonly outgoingOutline: string
  readonly outgoingInk: string
  readonly incoming: string
  readonly incomingAccent: string
  readonly incomingOutline: string
  readonly incomingInk: string
  readonly mapCardBg: string
  readonly mapCardAccent: string
  readonly mapCardRim: string
}

function bestInk(bgHex: string, preferred: string): string {
  const light = normalizeHex(preferred) ?? '#f7f8fc'
  const dark = '#12151f'
  const cPref = contrast(light, bgHex)
  if (cPref >= 4.5) return light
  const cWhite = contrast('#f8fafe', bgHex)
  const cDark = contrast(dark, bgHex)
  if (Math.max(cWhite,cDark) >= 4.5) return cDark > cWhite ? dark : '#f8fafe'
  // Mid-luminance polished palettes can fall between both tinted ink choices.
  // Preserve the bubble grade; use a true neutral endpoint only when needed.
  return contrast('#000000',bgHex)>contrast('#ffffff',bgHex)?'#000000':'#ffffff'
}

export function echoesColors(options: MotionOptions, cfg: EchoesParams = defaultEchoesParams): EchoesPalette {
  const primaryHex = normalizeHex(options.primary ?? '')
  const secondaryHex = normalizeHex(options.secondary ?? '')
  const surfaceHex = normalizeHex(options.surface ?? '')
  const backingHex = normalizeHex(options.highlightBackground ?? '')
  const preferredInk = normalizeHex(options.active || options.foreground) ?? '#f7f8fc'

  const satMult = clamp(cfg.bubbleSaturation, 0.4, 1.6)
  const brightMult = clamp(cfg.bubbleBrightness, 0.7, 1.35)
  const darkMult = clamp(cfg.incomingDarkness, 0.65, 1.4)
  const hiMult = clamp(cfg.highlightIntensity, 0, 1.2)

  let outgoing: string
  let outgoingAccent: string
  let outgoingOutline: string
  const sourceHex = primaryHex ?? (backingHex && backingHex !== '#f9bf96' && backingHex !== '#aabbcc' && chroma(hexToLab(backingHex)) >= 0.045 ? backingHex : undefined)

  if (sourceHex) {
    const pLab = hexToLab(sourceHex)
    const sLab = secondaryHex ? hexToLab(secondaryHex) : pLab
    const blended = mixLab(pLab, sLab, primaryHex ? 0.34 : 0.12)
    const c = chroma(blended)
    const isMono = c < 0.025
    const baseL = isMono ? 0.38 : labClamp(blended[0] * 0.34 + 0.355, 0.47, 0.565)
    const targetL = labClamp(baseL * brightMult, isMono ? 0.28 : 0.41, 0.68)
    const maxChroma = isMono ? 0.022 : labClamp(0.225 * satMult, 0.08, 0.27)
    const boost = isMono ? 1.0 : 1.18 * satMult
    const scale = c > 1e-5 ? Math.min(boost, maxChroma / c) : 0
    outgoing = labToHex([targetL, blended[1] * scale, blended[2] * scale])
    outgoingAccent = labToHex([
      labClamp(targetL + 0.11 + hiMult * 0.12, 0.56, 0.88),
      blended[1] * scale * 0.90,
      blended[2] * scale * 0.90,
    ])
    outgoingOutline = labToHex([
      labClamp(targetL + 0.22, 0.70, 0.92),
      blended[1] * scale * 0.82,
      blended[2] * scale * 0.82,
    ])
  } else {
    // Rich luminous sapphire default matching reference presence while respecting brightness/saturation sliders
    const defLab = hexToLab('#167ef5')
    const dc = chroma(defLab)
    const targetL = labClamp(0.565 * brightMult, 0.42, 0.68)
    const scale = dc > 1e-5 ? Math.min(satMult, 0.25 / dc) : 1
    outgoing = labToHex([targetL, defLab[1] * scale, defLab[2] * scale])
    outgoingAccent = labToHex([labClamp(targetL + 0.12 + hiMult * 0.10, 0.60, 0.88), defLab[1] * scale * 0.90, defLab[2] * scale * 0.90])
    outgoingOutline = labToHex([labClamp(targetL + 0.22, 0.72, 0.92), defLab[1] * scale * 0.80, defLab[2] * scale * 0.80])
  }

  let incoming: string
  let incomingAccent: string
  let incomingOutline: string
  const darkSource = surfaceHex ?? sourceHex
  const incL = labClamp(0.222 / darkMult, 0.15, 0.30)
  if (darkSource) {
    const dLab = hexToLab(darkSource)
    const dc = chroma(dLab)
    const sScale = dc > 1e-5 ? Math.min(0.14, 0.011 / dc) : 0
    incoming = labToHex([incL, dLab[1] * sScale, dLab[2] * sScale])
    incomingAccent = labToHex([labClamp(incL + 0.10 + hiMult * 0.07, 0.26, 0.46), dLab[1] * sScale * 1.15, dLab[2] * sScale * 1.15])
    incomingOutline = labToHex([labClamp(incL + 0.34, 0.48, 0.72), dLab[1] * sScale * 1.35, dLab[2] * sScale * 1.35])
  } else {
    incoming = labToHex([incL, -0.001, -0.004])
    incomingAccent = labToHex([labClamp(incL + 0.12 + hiMult * 0.06, 0.28, 0.46), -0.002, -0.008])
    incomingOutline = '#929eb4'
  }

  const mapLab = hexToLab(incoming)
  const mapCardBg = labToHex([labClamp(incL + 0.012, 0.17, 0.31), mapLab[1] * 1.15, mapLab[2] * 1.15])
  const mapCardAccent = labToHex([labClamp(incL + 0.17, 0.33, 0.52), mapLab[1] * 1.25, mapLab[2] * 1.25])
  const mapCardRim = outgoingOutline

  return {
    outgoing,
    outgoingAccent,
    outgoingOutline,
    outgoingInk: bestInk(outgoing, preferredInk),
    incoming,
    incomingAccent,
    incomingOutline,
    incomingInk: bestInk(incoming, preferredInk),
    mapCardBg,
    mapCardAccent,
    mapCardRim,
  }
}
