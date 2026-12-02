import { clamp, smooth } from './timeline'

/** Independent absolute-time response channels, not a stateful physics simulation. */
export function interfaceMotion(ageMs: number, speed = 1, quiet = false) {
  if (quiet) return { primary: 1, velocity: 0, history: 1, historyVelocity: 0, width: 1, turn: 0, rim: 0 }
  const t = Math.max(0, ageMs) * speed, zeta = .74, omega = .026
  const root = Math.sqrt(1-zeta*zeta), wd = omega*root, decay = Math.exp(-zeta*omega*t)
  const primary = t >= 520 ? 1 : 1-decay*(Math.cos(wd*t)+zeta/root*Math.sin(wd*t))
  const velocity = t >= 520 ? 0 : omega/root*decay*Math.sin(wd*t)*speed
  const h = clamp(t/460)
  return {
    primary, velocity,
    history: 1-(1-h)**3,
    historyVelocity: h>=1?0:3*(1-h)**2/460*speed,
    width: 1-(1-clamp(t/225))**4,
    turn: t>=420?0:Math.exp(-t/83)*Math.cos(t/62),
    rim: (1-smooth(t/440))**2,
  }
}
