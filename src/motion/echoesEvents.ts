import { clamp, mix, smooth, type Cue } from './timeline'
import { defaultEchoesParams, type EchoesParams } from './echoesConfig'

export interface EchoesTelemetry {
  cueId: string
  timeMs: number
  birthMs: number
  finalMs: number
  bubbleScale: number
  rotation: number
  displacement: readonly [number, number]
  historyVelocity: number
  incomingVelocity: readonly [number, number]
  directionalBlur: readonly [number, number]
  outlineScale: readonly [number, number]
  outlineOpacity: number
  wordPresentation: 'tokens' | 'shaped-line'
  words: readonly { id: string; onsetMs: number; scale: number; yEm: number; opacity: number; softness: number }[]
}

/** Presentation events only. Source intervals and provenance are never changed. */
export function echoesEvents(cue: Cue) {
  // Untimed lines remain one shaped line entry, not a fabricated singing cascade.
  const birthMs = cue.timed && cue.tokens.length
    ? Math.max(cue.startMs, Math.min(...cue.tokens.map(t => t.startMs))) : cue.startMs
  const finalMs = cue.timed && cue.tokens.length
    ? Math.max(birthMs, ...cue.tokens.map(t => t.startMs)) : birthMs
  return { cueId: cue.id, birthMs, finalMs }
}

/** Finite C1 attack/overshoot/settle: exact endpoints, no frame accumulation. */
export function echoesElastic(age: number, from: number, peak: number, attack: number, duration: number, damping = 1.4) {
  if (age <= 0) return from
  if (age >= duration) return 1
  const a = Math.min(attack, duration * .72)
  if (age < a) return mix(from, peak, smooth(1 - (1 - age / a) ** 1.4))
  const v = 1 - (1 - (age - a) / (duration - a)) ** Math.max(.6, damping)
  return 1 + (peak-1) * (1-smooth(v)) * Math.cos(Math.PI*1.6*v)
}

/** Global factory blur is .10, not 1. Echoes' authored shutter is calibrated to
 * that setting; zero still disables it. Units are media milliseconds.
 */
export function echoesShutter(globalBlur: number, cfg: EchoesParams, history = false) {
  return 16 * clamp(globalBlur*10,0,3) * cfg.motionBlurGain
    * cfg.blurVelocitySensitivity * (history ? cfg.historyBlurGain : cfg.incomingBlurGain)
}

export function echoesBubble(age: number, cfg: EchoesParams = defaultEchoesParams, quiet = false) {
  const u = quiet ? 1 : clamp(age / cfg.entryDurationMs)
  const residual = 1 - smooth(u)
  return {
    scale: quiet ? 1 : echoesElastic(age, cfg.entryScaleFrom, cfg.entryPeakScale, cfg.entryGrowthMs, cfg.entryDurationMs, cfg.entryDamping),
    rotation: residual * cfg.entryTiltDeg * Math.PI / 180,
    x: residual * cfg.entryOffsetX,
    y: -residual * cfg.entryOffsetY,
    opacity: age < 0 ? 0 : quiet ? 1 : mix(.32, 1, smooth(clamp(u * 3))),
  }
}

export function echoesWord(age: number, cfg: EchoesParams = defaultEchoesParams, quiet = false) {
  const u = quiet ? 1 : clamp(age / cfg.wordRevealMs)
  const attack = Math.min(95, cfg.wordRevealMs * .5)
  const progress = smooth(1 - (1 - u) ** cfg.wordEasing)
  return {
    scale: quiet ? 1 : echoesElastic(age, cfg.wordScaleFrom, cfg.wordPeakScale, attack, cfg.wordRevealMs),
    yEm: -(1 - progress) * cfg.wordDropEm,
    opacity: age < 0 ? 0 : mix(cfg.wordInitialOpacity, 1, smooth(clamp(u * 2))),
    softness: quiet ? 0 : (1 - progress) ** cfg.wordSharpening * cfg.wordSoftness,
  }
}

export function echoesOutline(age: number, cfg: EchoesParams = defaultEchoesParams, quiet = false) {
  const u = clamp(age / cfg.outlineDurationMs)
  return {
    expansion: cfg.outlineExpansionPx * (1 - (1 - u) ** 3),
    opacity: quiet || !cfg.arrivalOutlineEnabled || age < 0 || u >= 1 ? 0
      : cfg.outlineOpacity * cfg.outlineIntensity * (1 - u) ** cfg.outlineFadePower,
  }
}

/** Smooth displacement contributions superpose without resetting old velocity. */
export function echoesHistory(age: number, duration: number, quiet = false) {
  if (age < 0) return { progress: 0, velocity: 0 }
  const u = quiet ? 1 : clamp(age / duration)
  // C1 at both boundaries; a new event adds zero position AND zero velocity.
  const v = 1 - (1 - u) ** 3
  return { progress: smooth(v), velocity: u >= 1 ? 0 : 18 * v * (1 - v) * (1 - u) ** 2 / duration }
}
