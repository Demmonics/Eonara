import { clamp, impulse, mix, overshootImpulse } from './timeline'

/** Fractional history age. Each reveal adds one smooth contribution, so an
 * interrupted rapid cue cannot teleport already-landed words. Time is media ms. */
export function wallAge(
  reveals: readonly number[], index: number, timeMs: number, speed: number, quiet: boolean,
): number {
  let age = 0
  for (let j = index + 1; j < reveals.length && reveals[j] <= timeMs; j++) {
    const u = clamp((timeMs - reveals[j]) / (195 / speed))
    age += quiet ? 1 : u * u * (3 - 2 * u)
  }
  return age
}

/**
 * Local arrival with fast optical attack, genuine underdamped spring overshoot (+3.49%),
 * and transient ~6.5° impact tilt settling cleanly onto the shared wall plane.
 * Strictly 0 displacement at u=0.
 */
export function wallLanding(timeMs: number, revealMs: number, speed: number, quiet: boolean, impact = 1) {
  const u = quiet ? 1 : clamp((timeMs - revealMs) / (215 / speed))
  const attack = impulse(u)
  const rawOver = overshootImpulse(u, .73)
  const overshot = rawOver > 1 ? 1 + (rawOver - 1) * impact : mix(attack, rawOver, clamp(impact, 0, 1))
  const remaining = 1 - attack
  // Transient impulse tilt peaks around ~0.114 rad (~6.5 deg) shortly after impact and settles cleanly.
  const impactTilt = u <= 0 || u >= 1 ? 0 : -Math.sin(u * Math.PI) * Math.exp(-2.4 * u) * .215 * impact
  return {
    lift: -.30 * remaining + .042 * Math.sin(u * Math.PI) * (1 - u) * impact,
    depth: -1.35 * remaining,
    angle: impactTilt - .042 * remaining,
    scale: .84 + .16 * overshot,
  }
}

/** Zero-at-onset C0 continuous spring impulse envelope [0 -> ~0.37 -> 0] over ~180 ms. */
export function wallBump(timeMs: number, triggerMs: number, speed: number, quiet: boolean, impact = 1): number {
  if (quiet || impact <= 0) return 0
  const u = clamp((timeMs - triggerMs) / (180 / speed))
  if (u <= 0 || u >= 1) return 0
  return Math.sin(u * Math.PI) * Math.exp(-2.6 * u) * impact
}

export function wallHistoryOpacity(age: number) {
  const stops = [1, .95, .84, .72, .52, .34, .12, 0]
  const a = clamp(age, 0, stops.length - 1)
  const i = Math.floor(a)
  const f = a - i
  return stops[i] + (stops[Math.min(i + 1, stops.length - 1)] - stops[i]) * f
}
