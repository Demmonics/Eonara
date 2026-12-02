import { describe, expect, it } from 'vitest'
import { buildTimeline } from './timeline'
import { syntaxConfigurations, syntaxEase, syntaxEvents, syntaxParameters,
  syntaxPose, syntaxProject, sampleSyntaxWriting } from './syntaxMotion'

const cue=buildTimeline([{text:'sun moon',startMs:100,endMs:1700,words:[
  {text:'sun',startMs:100,endMs:700},{text:'moon',startMs:900,endMs:1700}]}])[0]
const plan=syntaxEvents(cue.text,0,cue.tokens,1,s=>s.length*20)

describe('Syntax cinematic absolute-time math',()=>{
  it('bounds three configurations and sanitizes development-only inputs',()=>{
    expect(Object.keys(syntaxConfigurations)).toEqual(['A','B','C'])
    expect(syntaxParameters({entryScale:0,roll:99,tracking:NaN})).toMatchObject({entryScale:.9,roll:.05,tracking:.32})
  })
  it('has monotonic finite C1 event responses without overshoot',()=>{
    expect(syntaxEase(-1,350)).toBe(0)
    expect(syntaxEase(350,350)).toBe(1)
    let previous=0
    for(let t=0;t<=350;t++){
      const v=syntaxEase(t,350)
      expect(v).toBeGreaterThanOrEqual(previous-1e-10)
      expect(v).toBeLessThanOrEqual(1)
      previous=v
    }
    expect(syntaxEase(.001,350)/.001).toBeLessThan(1e-5)
    expect((1-syntaxEase(349.999,350))/.001).toBeLessThan(1e-5)
  })
  it('never reveals future words and preserves source timing through gaps',()=>{
    expect(sampleSyntaxWriting(plan,99,110,5).end).toBe(0)
    expect(sampleSyntaxWriting(plan,100,110,5).end).toBe(1)
    expect(sampleSyntaxWriting(plan,800,110,5).end).toBe(3)
    expect(sampleSyntaxWriting(plan,900,110,5).end).toBe(5)
    expect(cue.tokens.map(t=>[t.startMs,t.endMs])).toEqual([[100,700],[900,1700]])
  })
  it('tracks writing continuously between discrete glyph events',()=>{
    const a=sampleSyntaxWriting(plan,110,198,5.2),b=sampleSyntaxWriting(plan,115,198,5.2)
    expect(a.width).toBe(b.width)
    expect(b.tracked).toBeGreaterThan(a.tracked)
    const row={start:100,registration:10,writing:plan,spanMs:1600}
    const p=(t:number)=>syntaxPose([row],0,t,34,49,1100,syntaxConfigurations.B,1,1)
    expect(p(110).position).not.toEqual(p(115).position)
    expect(p(110)).toEqual(p(110))
  })
  it('keeps old rows registered across a new writing plane and focus reset',()=>{
    const row={start:100,registration:10,writing:plan,spanMs:1600}
    const next={...row,start:1900,registration:-12,writing:{...plan,
      events:plan.events.map(e=>({...e,at:e.at+1800,onset:e.onset+1800}))}}
    for(const intensity of [.25,1,1.15,2]){
      const old=syntaxPose([row],0,1900,34,49,1100,syntaxConfigurations.B,intensity,1)
      const arrived=syntaxPose([row,next],1,1900,34,49,1100,syntaxConfigurations.B,intensity,1)
      const a=syntaxProject([10,0,0],old,1100)
      const b=syntaxProject([10,49,-arrived.depth],arrived,1100)
      expect(b[0]).toBeCloseTo(a[0],8)
      expect(b[1]).toBeCloseTo(a[1],8)
    }
  })
  it('uses real depth separation and projects older rows smaller',()=>{
    const rows=[{start:100,registration:0,writing:plan},{start:1900,registration:0,writing:plan}]
    const p=syntaxPose(rows,1,2400,34,49,1100,syntaxConfigurations.B,1,1)
    expect(p.depth).toBeGreaterThan(100)
    const span=(z:number)=>syntaxProject([100,0,z],p,1100)[0]-syntaxProject([-100,0,z],p,1100)[0]
    expect(span(-p.depth)).toBeLessThan(span(0))
  })
  it('removes camera travel and rotation completely under reduced motion',()=>{
    const p=syntaxPose([{start:100,registration:10,writing:plan}],0,150,34,49,1100,syntaxConfigurations.C,0,0)
    expect(p.position).toEqual([0,0,0]);expect(p.rotation).toEqual([0,0,0]);expect(p.depth).toBe(0)
  })
  it('marks complex script/ligature rows for intact prefix shaping',()=>{
    for(const text of ['नमस्ते','مرحبا','星空','office']){
      const c=buildTimeline([{text,startMs:0,endMs:1000}])[0]
      expect(syntaxEvents(text,0,c.tokens,1,s=>s.length*20).complex).toBe(true)
    }
  })
})
