import { describe,expect,it } from 'vitest'
import { entryParameters,entryPhase,entryWriting,syntaxEntryPresets } from './syntaxEntry'
import { syntaxEvents } from './syntaxMotion'
import { buildTimeline } from './timeline'

describe('independent expressive Syntax writing',()=>{
  it('validates finite bounded values and whitelists easing',()=>{
    expect(entryParameters({initialScale:.1,duration:Infinity,blur:99,easing:'unsafe' as never}))
      .toMatchObject({initialScale:.65,duration:220,blur:4,easing:'spring'})
  })
  it('grows, sharpens, displaces and fades into the exact settled pose',()=>{
    const p=syntaxEntryPresets.Expressive
    expect(entryPhase(0,p)).toMatchObject({scale:.78,opacity:.42,softness:2.3,x:.09,y:-.17})
    expect(entryPhase(220,p)).toMatchObject({scale:1,opacity:1,softness:0,x:0,y:0})
    for(let t=0;t<220;t++){
      const v=entryPhase(t,p)
      expect(v.scale).toBeGreaterThanOrEqual(.78)
      expect(v.scale).toBeLessThanOrEqual(1.06)
      expect(v.opacity).toBeGreaterThanOrEqual(.42)
      expect(v.opacity).toBeLessThanOrEqual(1)
    }
  })
  it('has simultaneous deterministic phases without integrated animation state',()=>{
    const p=syntaxEntryPresets.Expressive
    const phases=[0,38,76,114].map(at=>entryPhase(140-at,p))
    expect(new Set(phases.map(v=>v.scale)).size).toBe(4)
    expect(phases[0].softness).toBeLessThan(phases[3].softness)
    expect(entryPhase(50,p)).toEqual(entryPhase(50,p))
  })
  it('never advances a future word and bounds stagger inside the owned interval',()=>{
    const c=buildTimeline([{text:'light moon',startMs:100,endMs:2000,words:[
      {text:'light',startMs:100,endMs:900},{text:'moon',startMs:1000,endMs:2000}]}])[0]
    const plan=syntaxEvents(c.text,0,c.tokens,1,s=>s.length*20)
    const updated=entryWriting(plan,{...syntaxEntryPresets.Expressive,stagger:80})
    expect(plan.events[0].at).toBe(100)
    for(const e of updated.events){
      expect(e.at).toBeGreaterThanOrEqual(e.onset)
      expect(e.at).toBeLessThanOrEqual(e.until)
      if(e.from>=6)expect(e.at).toBeGreaterThanOrEqual(1000)
    }
    expect(plan.events).not.toEqual(updated.events)
  })
  it('offers three independent factory configurations',()=>{
    expect(Object.keys(syntaxEntryPresets)).toEqual(['Soft','Fluid','Expressive'])
    for(const p of Object.values(syntaxEntryPresets))for(const easing of ['smooth','cubic','spring'] as const){
      expect(entryPhase(1000,{...p,easing}).scale).toBeCloseTo(1)
    }
  })
})
