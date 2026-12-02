import { clamp, mix, smoother } from './timeline'
import { syntaxEase, type SyntaxWriting } from './syntaxMotion'

export const entryEasings = ['smooth', 'cubic', 'spring'] as const
export type EntryEasing = typeof entryEasings[number]
export interface SyntaxEntry {
  initialScale: number
  finalScale: number
  duration: number
  opacity: number
  blur: number
  offsetX: number
  offsetY: number
  overshoot: number
  damping: number
  stagger: number
  easing: EntryEasing
}
export const syntaxEntryPresets: Readonly<Record<'Soft'|'Fluid'|'Expressive', Readonly<SyntaxEntry>>> = {
  Soft: {initialScale:.93,finalScale:1,duration:130,opacity:.75,blur:.8,
    offsetX:.02,offsetY:-.045,overshoot:0,damping:6,stagger:22,easing:'smooth'},
  Fluid: {initialScale:.85,finalScale:1,duration:180,opacity:.55,blur:1.6,
    offsetX:.055,offsetY:-.11,overshoot:.012,damping:5.5,stagger:30,easing:'cubic'},
  Expressive: {initialScale:.78,finalScale:1,duration:220,opacity:.42,blur:2.3,
    offsetX:.09,offsetY:-.17,overshoot:.025,damping:5.4,stagger:38,easing:'spring'},
}
export const entryLimits: Readonly<Record<Exclude<keyof SyntaxEntry,'easing'>,readonly [number,number]>> = {
  initialScale:[.65,1],finalScale:[.85,1.15],duration:[80,350],opacity:[.15,1],
  blur:[0,4],offsetX:[-.25,.25],offsetY:[-.3,.3],overshoot:[0,.06],damping:[2,9],stagger:[0,80],
}
export function entryParameters(p?: Partial<SyntaxEntry>): SyntaxEntry {
  const result={...syntaxEntryPresets.Expressive}
  for(const key of Object.keys(entryLimits) as (keyof typeof entryLimits)[]) {
    const v=p?.[key]
    if(typeof v==='number'&&Number.isFinite(v))result[key]=clamp(v,...entryLimits[key])
  }
  if(entryEasings.includes(p?.easing as EntryEasing))result.easing=p!.easing!
  return result
}
/** Finite entry; zero velocity at completion, bounded single overshoot, no bouncing. */
export function entryPhase(age: number, p: SyntaxEntry, speed=1) {
  const u=clamp(age/Math.max(1,p.duration/speed))
  const ease=p.easing==='smooth'?smoother(u):p.easing==='cubic'?1-Math.pow(1-u,3):syntaxEase(u,1,p.damping)
  const bump=p.overshoot*Math.pow(Math.sin(Math.PI*u),2)*smoother(u/.55)
  return {
    scale:mix(p.initialScale,p.finalScale,ease)+bump,
    opacity:mix(p.opacity,1,smoother(u)),
    softness:p.blur*Math.pow(1-ease,1.3),
    x:u===1?0:p.offsetX*(1-ease),y:u===1?0:p.offsetY*(1-ease),u,
  }
}
/** Change visual arrival spacing only inside each owned source interval.
 * The approved camera always follows the original writing plan, independently.
 */
export function entryWriting(plan: SyntaxWriting, p: SyntaxEntry, speed=1): SyntaxWriting {
  const counts=new Map<number,number>()
  return {...plan,events:plan.events.map(e=>{
    const n=counts.get(e.onset)??0
    counts.set(e.onset,n+1)
    const at=e.at===e.onset?e.at:Math.min(e.until,Math.max(e.at,e.onset+n*p.stagger/speed))
    return {...e,at}
  })}
}
export const MAX_WRITING_CELLS=24
