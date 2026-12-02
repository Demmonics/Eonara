import { Frame, resolveLineIconSpecs, type IconSpec } from './frame'
import type { LensField } from './heroGeometry'
import { clamp, settle, smooth, type Cue } from './timeline'

export const AMBIENT_HOLD_MS = 12_000
export const AMBIENT_GAP_RESET_MS = 2_600
export const AMBIENT_CROSSFADE_MS = 350

export interface AmbientSilhouetteOptions {
  x?: number
  y?: number
  z?: number
  angle?: number
  baseSize?: number
  clip?: readonly [number, number]
  lens?: LensField
  lensMode?: 'radial' | 'cylinder' | 'dome'
  blur?: readonly [number, number]
  opacityMul?: number
  maxIconsPerCue?: number
}

interface CueMotifEvent {
  spec: IconSpec
  sign: string
  revealMs: number
}

const cueMotifCache = new WeakMap<Cue, Map<number, readonly CueMotifEvent[]>>()

function cueMotifs(cue: Cue, maxIconsPerCue: number): readonly CueMotifEvent[] {
  let byDensity = cueMotifCache.get(cue)
  if (!byDensity) cueMotifCache.set(cue, byDensity = new Map())
  const existing = byDensity.get(maxIconsPerCue)
  if (existing) return existing

  const tokens = cue.tokens
  const specs = resolveLineIconSpecs(tokens.map(t => t.text), maxIconsPerCue)
  const out: CueMotifEvent[] = []
  for (let i = 0; i < tokens.length; i++) {
    const spec = specs[i]
    if (!spec) continue
    out.push({ spec, sign: tokens[i].text, revealMs: tokens[i].startMs })
  }
  byDensity.set(maxIconsPerCue, out)
  return out
}

interface ActiveMotifRun {
  spec: IconSpec
  sign: string
  enterMs: number
  latestMs: number
}

export function resolveAmbientMotifs(
  cues: readonly Cue[],
  cueIndex: number,
  timeMs: number,
  maxIconsPerCue = 2,
): { current?: ActiveMotifRun; previous?: ActiveMotifRun } {
  const windowCues: Cue[] = []
  for (let i = cueIndex; i >= 0; i--) {
    const c = cues[i]
    if (!c) break
    if (c.startMs > timeMs) continue
    if (timeMs - c.endMs > AMBIENT_HOLD_MS) break
    if (windowCues.length > 0) {
      const next = windowCues[0]
      if (next.startMs - c.endMs > AMBIENT_GAP_RESET_MS) break
    }
    windowCues.unshift(c)
  }
  if (!windowCues.length) return {}

  const runs: ActiveMotifRun[] = []
  for (const c of windowCues) {
    for (const ev of cueMotifs(c, maxIconsPerCue)) {
      if (ev.revealMs > timeMs) continue
      if (timeMs - ev.revealMs > AMBIENT_HOLD_MS) continue
      const tail = runs[runs.length - 1]
      if (tail && tail.spec.id === ev.spec.id) {
        tail.latestMs = ev.revealMs
        tail.sign = ev.sign
      } else {
        runs.push({ spec: ev.spec, sign: ev.sign, enterMs: ev.revealMs, latestMs: ev.revealMs })
      }
    }
  }
  if (!runs.length) return {}
  return {
    current: runs[runs.length - 1],
    previous: runs.length >= 2 ? runs[runs.length - 2] : undefined,
  }
}

/**
 * Paint a persistent, calm monochrome background silhouette behind active lyrics.
 * Retained smoothly across ordinary non-illustrated words (<= 12s), crossfaded (~350ms)
 * on motif changes, reset cleanly across >2.6s track/section gaps, and disabled on overlay/lowDetail.
 */
export function renderAmbientSilhouette(f: Frame, opts: AmbientSilhouetteOptions = {}): boolean {
  if (!f.ambientSilhouettes || f.overlay || f.low || f.silhouetteOpacity <= 0) return false

  const maxIconsPerCue = clamp(Math.round(opts.maxIconsPerCue ?? 2), 1, 3)
  const { current, previous } = resolveAmbientMotifs(f.cues, f.cue.index, f.time, maxIconsPerCue)
  if (!current) return false

  const baseUnitSize = opts.baseSize ?? Math.min(f.em(58), f.h * .102)
  const breathe = f.quiet ? 1 : 1 + .032 * Math.sin(f.time * .0014)
  const sizeCap = Math.min(f.w, f.h) * .72
  const size = Math.min(sizeCap, baseUnitSize * 3.25 * f.silhouetteSize * breathe)
  if (size < 8) return false

  const px = opts.x ?? 0
  const py = (opts.y ?? f.y) + (f.quiet ? 0 : Math.sin(f.time * .0009) * 3.5 * f.unit)
  const crossfadeDur = AMBIENT_CROSSFADE_MS / f.speed
  const ageMs = Math.max(0, f.time - current.enterMs)
  const holdAge = Math.max(0, f.time - current.latestMs)
  const holdFade = f.quiet ? 1 : 1 - smooth((holdAge - (AMBIENT_HOLD_MS - 900)) / 900)
  const baseAlpha = .145 * f.silhouetteOpacity * (opts.opacityMul ?? 1) * holdFade

  const paintSpec = (spec: IconSpec, sign: string, weight: number) => {
    const alpha = clamp(baseAlpha * weight, 0, .35)
    if (alpha <= .005) return false
    return f.icon(
      sign,
      px,
      py,
      size,
      f.foreground,
      1,
      alpha,
      {
        clip: opts.clip,
        z: opts.z,
        angle: opts.angle,
        lens: opts.lens,
        lensMode: opts.lensMode,
        blur: opts.blur,
        colored: false,
      },
      { spec, ambient: true },
    )
  }

  let painted = false
  if (previous && !f.quiet && ageMs < crossfadeDur) {
    const crossU = smooth(ageMs / crossfadeDur)
    painted = paintSpec(previous.spec, previous.sign, 1 - crossU) || painted
    painted = paintSpec(current.spec, current.sign, crossU) || painted
  } else {
    const enterWeight = previous || f.quiet ? 1 : settle(clamp((ageMs + 60) / (260 / f.speed)))
    painted = paintSpec(current.spec, current.sign, enterWeight)
  }
  return painted
}
