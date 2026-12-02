import { Euler, Matrix4, Quaternion, Vector3 } from 'three'
import type { ColorRepresentation } from 'three'
import type { Frame } from './frame'
import type { Paint, Point } from './painter'
import type { Face, Row, Run } from './text'
import { clamp, cueWindow, hash, mix, overshootImpulse, rand, settle, smooth, type Cue, type Token } from './timeline'

const MAX_YAW_STEP = 34 * Math.PI / 180
const MAX_PITCH = 18 * Math.PI / 180
const HORIZON_ARCS_R = 1.05

export interface OrbitPose {
  readonly index: number
  readonly yaw: number
  readonly pitch: number
  readonly radiusNorm: number
  readonly dir: readonly [number, number, number]
}

interface OrbitStar {
  readonly x: number
  readonly y: number
  readonly z: number
  readonly radius: number
  readonly size: number
  readonly tone: 0 | 1 | 2
  readonly phase: number
}

const STAR_COUNT = 180
const STARFIELD: readonly OrbitStar[] = (() => {
  const stars: OrbitStar[] = []
  const goldenAngle = Math.PI * (3 - Math.sqrt(5))
  for (let i = 0; i < STAR_COUNT; i++) {
    const seed = 0x5f3759df ^ (i * 2654435761)
    const y = 1 - ((i + 0.5) / STAR_COUNT) * 2
    const rPlane = Math.sqrt(Math.max(0, 1 - y * y))
    const theta = i * goldenAngle + (rand(seed, 1) - 0.5) * 0.28
    stars.push({
      x: Math.cos(theta) * rPlane,
      y,
      z: Math.sin(theta) * rPlane,
      radius: 1.06 + rand(seed, 2) * 0.48,
      size: 1.15 + rand(seed, 3) * 2.15,
      tone: (i % 7 === 0 ? 2 : i % 3 === 0 ? 1 : 0) as 0 | 1 | 2,
      phase: rand(seed, 4) * Math.PI * 2,
    })
  }
  return stars
})()

export function orbitDirection(yaw: number, pitch: number): [number, number, number] {
  const cp = Math.cos(pitch)
  return [Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp]
}

export function orbitCuePose(index: number, seedHash: number, curvature = 1): OrbitPose {
  const safeIdx = Math.max(0, Math.floor(index))
  const spread = clamp(curvature, 0, 1.35)
  let yaw = 0
  for (let i = 1; i <= safeIdx; i++) {
    const signed = rand(seedHash ^ (i * 7919), i) * 2 - 1
    const alt = i % 2 === 0 ? 0.24 : -0.24
    const step = clamp((0.72 * signed + alt) * MAX_YAW_STEP * spread, -MAX_YAW_STEP, MAX_YAW_STEP)
    yaw += step
  }
  const phase = (seedHash & 0xff) * 0.017
  const pitch = MAX_PITCH * spread * Math.sin(1.37 * safeIdx + 0.65 + phase)
  const radiusNorm = 0.88 + 0.24 * rand(seedHash ^ (safeIdx * 31 + 7), safeIdx + 17)
  return {
    index: safeIdx,
    yaw,
    pitch,
    radiusNorm,
    dir: orbitDirection(yaw, pitch),
  }
}

/**
 * Look quaternion aligning camera `-Z` toward unit `dir` with world up `(0, 1, 0)`
 * and identically zero horizontal roll (`right.y === 0`).
 */
export function orbitCameraQuaternion(dir: readonly [number, number, number]): Quaternion {
  const fwd = new Vector3(dir[0], dir[1], dir[2]).normalize()
  const worldUp = new Vector3(0, 1, 0)
  let right = new Vector3().crossVectors(fwd, worldUp)
  if (right.lengthSq() < 1e-6) right.set(1, 0, 0)
  else right.normalize()
  const up = new Vector3().crossVectors(right, fwd).normalize()
  const back = fwd.clone().negate()
  const mat = new Matrix4().makeBasis(right, up, back)
  return new Quaternion().setFromRotationMatrix(mat)
}

/** Angular depth fog fading cues strictly <= 0.12 beyond 60° off camera axis. */
export function orbitDepthFog(viewAngleRad: number, radiusNorm: number, isActive = false, activeSettle = 1): number {
  const angular = Math.exp(-((viewAngleRad / 0.66) ** 2))
  const radial = 1 - 0.55 * clamp((radiusNorm - 0.88) / 0.24, 0, 1)
  const baseFog = clamp(angular * radial, 0, 1)
  return isActive ? Math.max(baseFog, clamp(activeSettle, 0, 1) * 0.96) : baseFog
}

type DrawTask = {
  vz: number
  draw: () => void
}

function cueSeed(cues: readonly Cue[]): number {
  return hash(cues.slice(0, 6).map(c => c.text).join('|') || 'orbit-360')
}

export function orbit360(f: Frame) {
  const p = f.p
  const eyeZ = f.h / (2 * Math.tan(Math.PI / 10))
  const baseR = eyeZ
  const seed = cueSeed(f.cues)
  const curv = f.quiet ? 0 : clamp(f.curvature, 0, 1.35)

  const activePose = orbitCuePose(f.cue.index, seed, curv)
  const prevCue = f.cue.index > 0 ? f.cues[f.cue.index - 1] : undefined
  const prevPose = prevCue ? orbitCuePose(prevCue.index, seed, curv) : activePose

  const qCurr = orbitCameraQuaternion(activePose.dir)
  const qPrev = orbitCameraQuaternion(prevPose.dir)
  const dur = Math.max(180, f.cue.endMs - f.cue.startMs)
  const camWin = Math.min(650, 0.45 * dur) / f.speed
  const camU = f.quiet || curv <= 0.001 ? 1 : smooth((f.time - f.cue.startMs) / camWin)
  const qCam = new Quaternion().slerpQuaternions(qPrev, qCurr, camU)
  const invCam = qCam.clone().invert()
  const camFwd = new Vector3(0, 0, -1).applyQuaternion(qCam).normalize()

  const parallaxAmp = f.quiet || curv <= 0.001 ? 0 : clamp(f.impact, 0, 1.5) * Math.min(1, curv)
  const tSec = f.time * 0.001
  const parX = Math.sin(tSec * 0.65) * 14 * parallaxAmp
  const parY = Math.cos(tSec * 0.48) * 9 * parallaxAmp

  const tasks: DrawTask[] = []

  // Subtle great-circle azimuth ring & horizon ticks projected to screen plane
  if (!f.overlay) {
    const ringPts: Point[] = []
    const tickPairs: Point[][] = []
    const ringR = baseR * HORIZON_ARCS_R
    for (let deg = -54; deg <= 54; deg += 4) {
      const a = activePose.yaw + (deg * Math.PI) / 180
      const pt = new Vector3(Math.sin(a) * ringR, -f.h * 0.24, -Math.cos(a) * ringR).applyQuaternion(invCam)
      pt.x += parX
      pt.y += parY
      if (pt.z < -220) {
        const s = eyeZ / -pt.z
        ringPts.push([pt.x * s, pt.y * s])
        if (deg % 18 === 0) {
          const top = new Vector3(Math.sin(a) * ringR, -f.h * 0.22, -Math.cos(a) * ringR).applyQuaternion(invCam)
          top.x += parX
          top.y += parY
          if (top.z < -220) {
            const st = eyeZ / -top.z
            tickPairs.push([[pt.x * s, pt.y * s], [top.x * st, top.y * st]])
          }
        }
      }
    }
    if (ringPts.length >= 2) {
      tasks.push({
        vz: -ringR - 40,
        draw: () => {
          p.path(ringPts, f.muted, 1, { opacity: 0.22 * (0.4 + 0.6 * clamp(f.accentIntensity, 0, 1.5)) })
          for (const seg of tickPairs) p.path(seg, f.active, 1.1, { opacity: 0.30 * clamp(f.accentIntensity, 0, 1.5) })
        },
      })
    }
  }

  // 180 celestial starfield motes across concentric interior shells
  if (!f.overlay) {
    const starStep = f.low ? 2 : 1
    for (let i = 0; i < STARFIELD.length; i += starStep) {
      const star = STARFIELD[i]
      const r = baseR * star.radius
      const v = new Vector3(star.x * r, star.y * r, star.z * r).applyQuaternion(invCam)
      v.x += parX * (star.radius - 0.5)
      v.y += parY * (star.radius - 0.5)
      if (v.z >= -240) continue
      const depthFade = clamp((-v.z - 240) / (baseR * 0.9), 0.18, 1) * clamp(1.3 - (star.radius - 1.0), 0.35, 1)
      const twinkle = f.quiet ? 0.72 : 0.56 + 0.44 * Math.sin(tSec * 1.4 + star.phase)
      const opacity = clamp(depthFade * twinkle * (star.tone === 2 ? 0.62 : 0.46), 0, 0.78)
      if (opacity <= 0.02) continue
      const color: ColorRepresentation = star.tone === 2 ? f.backing : star.tone === 1 ? f.muted : f.foreground
      const sceneZ = eyeZ + v.z
      const rad = star.size * f.unit
      tasks.push({
        vz: v.z,
        draw: () => {
          p.card(v.x, v.y, rad * 2, rad * 2, color, {
            radius: rad * 2,
            fill: 1,
            z: sceneZ,
            opacity,
            glow: star.tone === 2 ? 0.65 * clamp(f.accentIntensity, 0, 1.5) : 0.25,
            accent: f.active,
          })
        },
      })
    }
  }

  // Context cues: active cue + recent history window strictly (no future cue reveal!)
  const visibleCues = cueWindow(f.cues, f.cue.index, f.time, 4, 10_000)

  for (const cue of visibleCues) {
    const isActive = cue === f.cue
    const pose = cue.index === activePose.index
      ? activePose
      : cue.index === prevPose.index
        ? prevPose
        : orbitCuePose(cue.index, seed, curv)

    const cueDir = new Vector3(pose.dir[0], pose.dir[1], pose.dir[2])
    const cosTheta = clamp(camFwd.dot(cueDir), -1, 1)
    if (cosTheta <= 0.38) continue

    const thetaView = Math.acos(cosTheta)
    const activeSettle = isActive ? (f.quiet ? 1 : settle((f.time - cue.startMs) / (260 / f.speed))) : 0
    const fog = orbitDepthFog(thetaView, pose.radiusNorm, isActive, activeSettle)
    const timeFade = isActive
      ? 1
      : clamp(1 - (f.cue.index - cue.index) * 0.22, 0.22, 0.78) * (1 - smooth((f.time - cue.endMs - 6500) / 2800))
    const cueOpacity = clamp(fog * timeFade, 0, 1)
    if (cueOpacity <= 0.015) continue

    const radius = baseR * (isActive ? mix(pose.radiusNorm, 0.96, 0.5) : pose.radiusNorm * 1.04)
    const worldCenter = cueDir.clone().multiplyScalar(radius)
    const viewCenter = worldCenter.applyQuaternion(invCam)
    viewCenter.x += parX
    viewCenter.y += parY
    if (viewCenter.z >= -200) continue

    const qCue = orbitCameraQuaternion(pose.dir)
    const qLocal = invCam.clone().multiply(qCue)
    const euler = new Euler().setFromQuaternion(qLocal, 'YXZ')
    const baseRight = new Vector3(1, 0, 0).applyQuaternion(qLocal)
    const baseUp = new Vector3(0, 1, 0).applyQuaternion(qLocal)
    const baseNormal = new Vector3(0, 0, 1).applyQuaternion(qLocal)

    const place3D = (lx: number, ly: number, lz = 0) => {
      const vx = viewCenter.x + baseRight.x * lx + baseUp.x * ly + baseNormal.x * lz
      const vy = viewCenter.y + baseRight.y * lx + baseUp.y * ly + baseNormal.y * lz
      const vz = viewCenter.z + baseRight.z * lx + baseUp.z * ly + baseNormal.z * lz
      return { vx, vy, vz, sceneZ: eyeZ + vz }
    }

    const baseSize = isActive
      ? clamp(f.em(44), 18, Math.min(f.h * 0.092, 62))
      : clamp(f.em(34), 14, Math.min(f.h * 0.068, 46))
    const face: Face = isActive ? f.heavy : f.regular
    const laneW = Math.min(f.w * (f.overlay ? 0.84 : 0.74), 920 * f.unit)
    const rows = f.page(cue, f.rows(cue, baseSize, laneW, face, 'orbit-360'), isActive ? 3 : 2)
    const rowStep = baseSize * 1.28
    const centerY = isActive ? 0 : f.em(8)
    const totalH = (rows.length - 1) * rowStep

    // Non-active cues or RTL/mixed cues use full shaped row rendering for linguistic perfection
    if (!isActive || cue.rtl || cue.mixed || !cue.timed) {
      rows.forEach((row: Row, rIdx: number) => {
        const ly = centerY + (totalH * 0.5 - rIdx * rowStep)
        const run: Run = f.run(row.text, baseSize, face, laneW)
        const pos = place3D(0, ly, isActive ? 10 * f.impact : -8)
        const nearestVz = pos.vz + Math.abs(baseRight.z) * (run.width * 0.5) + Math.abs(baseUp.z) * (run.height * 0.5)
        if (nearestVz >= -eyeZ * 0.45) return
        const paint: Paint & { accent?: ColorRepresentation; mark?: readonly [number, number]; softness?: number } = {
          z: pos.sceneZ,
          rotX: euler.x,
          rotY: euler.y,
          angle: euler.z,
          opacity: cueOpacity * (isActive ? 1 : 0.82),
          softness: isActive ? 0 : clamp(thetaView * 0.65, 0, 0.75),
        }
        tasks.push({
          vz: pos.vz,
          draw: () => {
            if (isActive) {
              f.row(cue, row, run, pos.vx, pos.vy, f.foreground, f.active, paint, face, baseSize)
            } else {
              p.glyph(run, pos.vx, pos.vy, f.foreground, paint)
            }
          },
        })
      })
      continue
    }

    // Active LTR timed cue: per-token radial elevation + overshoot + accent pill
    const activeTok = f.token
    const activeIdx = activeTok ? activeTok.tokenIndex : -1
    const spaceW = f.atlas.width(' ', baseSize, face)
    const zet = clamp(0.73 - 0.11 * clamp(f.impact - 0.5, 0, 1), 0.58, 0.82)

    rows.forEach((row: Row, rIdx: number) => {
      const ly = centerY + (totalH * 0.5 - rIdx * rowStep)
      const rowTokens: Token[] = cue.tokens.filter(t => t.from < row.to && t.to > row.from)
      if (!rowTokens.length) {
        const run = f.run(row.text, baseSize, face, laneW)
        const pos = place3D(0, ly, 0)
        const fallbackNearest = pos.vz + Math.abs(baseRight.z) * (run.width * 0.5) + Math.abs(baseUp.z) * (run.height * 0.5)
        if (fallbackNearest < -eyeZ * 0.45) {
          tasks.push({
            vz: pos.vz,
            draw: () => p.glyph(run, pos.vx, pos.vy, f.foreground, {
              z: pos.sceneZ,
              rotX: euler.x,
              rotY: euler.y,
              angle: euler.z,
              opacity: cueOpacity,
            }),
          })
        }
        return
      }
      const showPill = clamp(f.accentIntensity, 0, 1.5) >= 0.45
      const activeLocalIdx = activeTok ? rowTokens.findIndex(tok => tok === activeTok || tok.tokenIndex === activeIdx) : -1
      const widths = rowTokens.map((tok, idx) => f.atlas.width(tok.text, baseSize, idx === activeLocalIdx ? f.heavy : face))
      const wordGap = Math.max(spaceW * 1.32, 13 * f.unit)
      const pillReserve = showPill && activeLocalIdx >= 0 ? 18 * f.unit : 0
      const rowTotalW = widths.reduce((sum, w) => sum + w, 0) + wordGap * Math.max(0, rowTokens.length - 1) + pillReserve
      const fitScale = Math.min(1, laneW / Math.max(1, rowTotalW))
      const tokenSize = Math.max(12, baseSize * fitScale)
      const scaledGap = wordGap * fitScale
      const scaledTotalW = rowTotalW * fitScale
      let cursorX = -scaledTotalW * 0.5

      rowTokens.forEach((tok, idx) => {
        const isWordActive = idx === activeLocalIdx
        const padLeft = isWordActive && showPill && idx > 0 ? 9 * f.unit * fitScale : 0
        const padRight = isWordActive && showPill && idx < rowTokens.length - 1 ? 9 * f.unit * fitScale : 0
        const w = widths[idx] * fitScale
        const lx = cursorX + padLeft + w * 0.5
        cursorX += padLeft + w + padRight + scaledGap

        const spoken = f.time >= tok.endMs
        const uWord = f.quiet ? 1 : clamp((f.time - tok.startMs) / (260 / f.speed))
        const pop = isWordActive ? overshootImpulse(uWord, zet) : spoken ? 1 : 0.25
        const wordScale = isWordActive ? 1 + (0.045 * pop) * clamp(f.impact, 0, 1.5) : 1
        const lz = (isWordActive ? 22 : spoken ? 8 : -2) * pop * clamp(f.impact, 0, 1.5)
        const pos = place3D(lx, ly, lz)
        const estW = widths[idx] * fitScale * 1.15
        const estNearest = pos.vz + Math.abs(baseRight.z) * (estW * 0.5) + Math.abs(baseUp.z) * (tokenSize * 0.8)
        if (estNearest >= -eyeZ * 0.45) return

        const run = f.run(tok.text, tokenSize, isWordActive ? f.heavy : face, laneW)
        const inkColor = isWordActive && clamp(f.accentIntensity, 0, 1.5) >= 0.45 ? f.onBacking : isWordActive || spoken ? f.active : f.muted
        const wordOpacity = cueOpacity * (isWordActive ? 1 : spoken ? 0.9 : 0.62)

        tasks.push({
          vz: pos.vz,
          draw: () => {
            if (isWordActive && clamp(f.accentIntensity, 0, 1.5) >= 0.45) {
              const cardW = (run.ink.width + 16 * f.unit) * wordScale
              const cardH = (run.ink.height + 12 * f.unit) * wordScale
              const glow = 0.28 * clamp(f.accentIntensity, 0, 1.5)
              p.card(pos.vx, pos.vy, cardW, cardH, f.backing, {
                z: pos.sceneZ - 0.5,
                rotX: euler.x,
                rotY: euler.y,
                angle: euler.z,
                radius: cardH * 0.34,
                fill: 0.94,
                border: 1.15 * clamp(f.accentIntensity, 0, 1.5),
                sheen: 0.32 * clamp(f.accentIntensity, 0, 1.5),
                glow,
                accent: f.active,
                opacity: cueOpacity * settle(uWord),
              })
            }
            p.glyph(run, pos.vx, pos.vy, inkColor, {
              z: pos.sceneZ,
              rotX: euler.x,
              rotY: euler.y,
              angle: euler.z,
              scale: wordScale,
              opacity: wordOpacity,
            })
          },
        })
      })
    })
  }

  // Strictly sort far-to-near along camera -Z so depthWrite=false layers accurately
  tasks.sort((a, b) => a.vz - b.vz)
  for (const task of tasks) task.draw()
}
