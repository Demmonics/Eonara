import { clamp } from './timeline'

/** Original critically damped event envelope. Time is cue-relative, never integrated
 * frame-to-frame: a seek produces the same pose, velocity and blur.
 * Peak speed at 1/omega (~28 ms); <1% residual by ~190 ms.
 */
export function cardImpulse(ageMs: number, speed = 1, quiet = false) {
  if (quiet) return { progress: 1, velocity: 0, turn: 0, rim: 0 }
  const t = Math.max(0, ageMs) * speed
  const omega = .0353
  const decay = Math.exp(-omega * t)
  const progress = t >= 320 ? 1 : clamp(1 - (1 + omega * t) * decay)
  return {
    progress,
    velocity: t >= 320 ? 0 : omega * omega * t * decay * speed,
    // Slower rotational return than the primary lift, bounded tiny counter-turn.
    turn: t >= 420 ? 0 : Math.exp(-t / 84) * Math.cos(t / 95),
    rim: t >= 400 ? 0 : (1 - clamp(t / 400)) ** 2,
  }
}
