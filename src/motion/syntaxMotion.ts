import { clamp, mix, safePieces, smoother, type Token } from './timeline'

/** Development-only override lives in MotionOptions, never serialized Settings. */
export interface SyntaxMotion {
  forwardTravel: number
  lateral: number
  pitch: number
  yaw: number
  roll: number
  perspective: number
  historyDepth: number
  entryScale: number
  entryMs: number
  entrySoftness: number
  directionalBlur: number
  historyDefocus: number
  turnoverMs: number
  damping: number
  tracking: number
}

export const syntaxConfigurations: Readonly<Record<'A' | 'B' | 'C', Readonly<SyntaxMotion>>> = {
  A: { forwardTravel:.22, lateral:.35, pitch:.018, yaw:.025, roll:.007, perspective:.7,
    historyDepth:2.3, entryScale:.97, entryMs:90, entrySoftness:.6, directionalBlur:.65,
    historyDefocus:.85, turnoverMs:290, damping:5.5, tracking:.12 },
  B: { forwardTravel:.5, lateral:.65, pitch:.032, yaw:.05, roll:.012, perspective:1,
    historyDepth:3.3, entryScale:.95, entryMs:110, entrySoftness:.9, directionalBlur:1,
    historyDefocus:1, turnoverMs:350, damping:5.2, tracking:.22 },
  C: { forwardTravel:.85, lateral:1, pitch:.055, yaw:.085, roll:.023, perspective:1.2,
    historyDepth:4.8, entryScale:.93, entryMs:125, entrySoftness:1.3, directionalBlur:1.3,
    historyDefocus:1.2, turnoverMs:420, damping:4.5, tracking:.32 },
}
export const syntaxParameterLimits: Readonly<Record<keyof SyntaxMotion, readonly [number, number]>> = {
  forwardTravel:[0,1.2], lateral:[0,1.5], pitch:[0,.1], yaw:[0,.15], roll:[0,.05],
  perspective:[0,1.5], historyDepth:[0,6], entryScale:[.9,1], entryMs:[60,160],
  entrySoftness:[0,1.5], directionalBlur:[0,1.8], historyDefocus:[0,1.5],
  turnoverMs:[100,600], damping:[2,8], tracking:[0,.4],
}
export function syntaxParameters(overrides?: Partial<SyntaxMotion>): SyntaxMotion {
  const result = { ...syntaxConfigurations.C }
  for (const key of Object.keys(result) as (keyof SyntaxMotion)[]) {
    const value = overrides?.[key]
    if (typeof value === 'number' && Number.isFinite(value)) result[key] = clamp(value, ...syntaxParameterLimits[key])
  }
  return result
}

/** Finite critically damped event response, C1 at both ends; no integrated state. */
export function syntaxEase(ageMs: number, durationMs: number, damping = 5.2): number {
  const u = clamp(ageMs / Math.max(1, durationMs))
  const k = clamp(damping, 2, 8)
  const raw = (1 - (1 + k*u)*Math.exp(-k*u)) / (1 - (1+k)*Math.exp(-k))
  return mix(raw, 1, smoother((u-.65)/.35))
}

export interface SyntaxEvent { at: number; onset: number; until: number; from: number; to: number; left: number; right: number }
export interface SyntaxWriting {
  events: readonly SyntaxEvent[]
  start: number
  width: number
  /** Complex scripts stay fully shaped: no independent grapheme transformations. */
  complex: boolean
}

/** Same onset envelope as the approved writer; only spatial entry is new. */
export function syntaxEvents(text: string, rowFrom: number, tokens: readonly Token[], speed: number,
  width: (text: string) => number): SyntaxWriting {
  const events: SyntaxEvent[] = []
  const rowTo = rowFrom + text.length
  let previousEnd = rowFrom
  const add = (from: number, to: number, at: number, onset = at, until = at) => {
    const a = clamp(from-rowFrom,0,text.length), b = clamp(to-rowFrom,0,text.length)
    if (b <= a) return
    events.push({ at, onset, until, from:a, to:b, left:width(text.slice(0,a)), right:width(text.slice(0,b)) })
  }
  for (const token of tokens) {
    if (token.to <= rowFrom || token.from >= rowTo) continue
    if (token.from > previousEnd) add(previousEnd, token.from, token.startMs)
    const pieces = safePieces(token.text)
    const duration = Math.min(Math.max(80,token.endMs-token.startMs), Math.max(90,pieces.length*42)/speed)
    let offset = token.from
    for (let i=0;i<pieces.length;i++) {
      const next = offset + pieces[i].length
      // Invert the inherited cubic settle reveal. Character zero belongs to onset.
      const at = token.startMs + duration * (1-Math.cbrt(1-i/Math.max(1,pieces.length)))
      add(offset,next,at,token.startMs,Math.max(token.startMs,token.endMs-1))
      offset = next
    }
    previousEnd = Math.max(previousEnd,token.to)
    if (token === tokens.at(-1) && previousEnd < rowTo) add(previousEnd,rowTo,token.startMs+duration,token.startMs)
  }
  events.sort((a,b)=>a.at-b.at||a.from-b.from)
  return { events, start:events[0]?.at ?? tokens[0]?.startMs ?? 0, width:width(text),
    complex: /[^\x20-\x7e]/u.test(text) || /ff|fi|fl/u.test(text) }
}

export function sampleSyntaxWriting(plan: SyntaxWriting, time: number, duration: number, damping: number, quiet = false) {
  let width = 0, tracked = 0, end = 0
  for (const e of plan.events) {
    const at = quiet ? e.onset : e.at
    if (time < at) continue
    width = Math.max(width,e.right)
    end = Math.max(end,e.to)
    tracked += (e.right-e.left) * (quiet ? 1 : syntaxEase(time-at,duration,damping))
  }
  return { width, end, tracked:clamp(tracked,0,plan.width) }
}

export interface SyntaxPoseRow { start: number; registration: number; writing: SyntaxWriting; spanMs?: number }
export interface SyntaxPose {
  position: readonly [number,number,number]
  rotation: readonly [number,number,number]
  lag: number
  depth: number
  focus: number
}

/** Inverse camera transform around bounded local row coordinates.
 * Rebase row and eye together; completed text never acquires a new world pose.
 */
export function syntaxPose(rows: readonly SyntaxPoseRow[], active: number, time: number, size: number,
  lineH: number, eyeZ: number, config: SyntaxMotion, motion: number, curvature: number): SyntaxPose {
  if(motion===0)return {position:[0,0,0],rotation:[0,0,0],lag:0,depth:0,focus:0}
  const quiet = motion === 0
  const gain = quiet ? 0 : Math.min(motion,1.15)
  const depth = Math.min(lineH*config.historyDepth*config.perspective*curvature,eyeZ*.19)*gain
  const values=rows.map(row=>{
    const w=sampleSyntaxWriting(row.writing,time,config.entryMs*1.8,config.damping)
    return {focus:w.tracked/Math.max(1,row.writing.width),
      x:clamp((w.tracked-row.writing.width*.5)*config.tracking,-size*1.25,size*1.25)}
  })
  let lag = 0, registration = rows[0]?.registration ?? 0
  let focus=values[0].focus,flowX=values[0].x
  for (let i=1;i<=active;i++) {
    // Its authored span is already known. Never retrospectively shorten a
    // predecessor's response when a new cue arrives; interruptions remain C1.
    const duration = Math.min(config.turnoverMs,Math.max(75,(rows[i].spanMs ?? Infinity)*.75))
    const u = quiet ? 1 : syntaxEase(time-rows[i].start,duration,config.damping)
    lag -= 1-u
    registration += (rows[i].registration-rows[i-1].registration)*u
    focus+=(values[i].focus-values[i-1].focus)*u
    flowX+=(values[i].x-values[i-1].x)*u
  }
  const x = -(registration*config.lateral + flowX)*gain
  // Rebase compensation is geometric, not an artistic intensity amplitude.
  // Scaling lag would teleport existing rows at every non-100% setting.
  const y = lag*lineH + (focus-.5)*lineH*.16*gain
  const z = -lag*depth + (focus-.5)*Math.min(size*config.forwardTravel*3*config.perspective*curvature,eyeZ*.07)*gain
  const rx = (-.042 + (focus-.5)*config.pitch)*gain*curvature
  const ry = (.21 + (focus-.5)*config.yaw + registration/Math.max(1,size)*config.yaw*.3)*gain*curvature
  const rz = (-.028 + registration/Math.max(1,size)*config.roll)*gain*curvature
  // XYZ Euler rotation, exactly matching Group.rotation.set in the renderer.
  const ax=x*Math.cos(rz)-y*Math.sin(rz), ay=x*Math.sin(rz)+y*Math.cos(rz)
  const bx=ax*Math.cos(ry)+z*Math.sin(ry), bz=-ax*Math.sin(ry)+z*Math.cos(ry)
  return { position:[bx,ay*Math.cos(rx)-bz*Math.sin(rx),ay*Math.sin(rx)+bz*Math.cos(rx)],
    rotation:[rx,ry,rz], lag,depth,focus }
}

/** Projected camera-relative displacement for the existing directional kernel. */
export function syntaxProject(point: readonly [number,number,number], pose: SyntaxPose, eyeZ: number) {
  const [x,y,z]=point, [rx,ry,rz]=pose.rotation
  const a=x*Math.cos(rz)-y*Math.sin(rz), b=x*Math.sin(rz)+y*Math.cos(rz)
  const c=a*Math.cos(ry)+z*Math.sin(ry), d=-a*Math.sin(ry)+z*Math.cos(ry)
  const wy=b*Math.cos(rx)-d*Math.sin(rx)+pose.position[1]
  const wz=b*Math.sin(rx)+d*Math.cos(rx)+pose.position[2]
  const perspective=eyeZ/Math.max(eyeZ*.25,eyeZ-wz)
  return [(c+pose.position[0])*perspective,wy*perspective] as const
}
