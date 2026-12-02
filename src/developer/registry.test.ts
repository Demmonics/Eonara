import { describe,expect,it } from 'vitest'
import { motionParameters,parametersFor,validateValues,applyParameters,currentParameters } from './registry'
import { styles,type MotionOptions } from '../motion/types'
const base:MotionOptions={width:1280,height:800,font:'Inter Variable',size:1,intensity:1,speed:1,
  foreground:'#fff',active:'#fff',muted:'#999',highlightBackground:'#aaa',highlightForeground:'#111',reducedMotion:false}
describe('typed per-animation motion registry',()=>{
  it('covers nineteen stable styles without synthetic unsupported controls',()=>{
    expect(styles).toHaveLength(19)
    expect(new Set(motionParameters.map(p=>p.id)).size).toBe(motionParameters.length)
    for(const s of styles)expect(parametersFor(s.id).length).toBeGreaterThanOrEqual(2)
    expect(parametersFor('codestyle').some(p=>p.id==='entry.stagger')).toBe(true)
    expect(parametersFor('fisheye').some(p=>p.id.startsWith('entry.'))).toBe(false)
    expect(parametersFor('codestyle').some(p=>p.group==='Illustrations')).toBe(false)
    expect(parametersFor('codestyle-visual').some(p=>p.id==='option.silhouetteSize')).toBe(false)
  })
  it('validates types, bounds, supported styles and choices',()=>{
    expect(validateValues('codestyle',{'entry.initialScale':0})).toEqual({'entry.initialScale':.65})
    for(const value of [null,NaN,Infinity,'0.8'])expect(()=>validateValues('codestyle',{'entry.initialScale':value})).toThrow()
    expect(()=>validateValues('fisheye',{'entry.initialScale':.8})).toThrow()
    expect(()=>validateValues('codestyle',{'entry.easing':'eval(alert(1))'})).toThrow()
    expect(()=>validateValues('__proto__',{})).toThrow()
    expect(()=>validateValues('codestyle',JSON.parse('{"__proto__":{}}'))).toThrow()
  })
  it('has a zero-adapter path and never mutates base options or nested objects',()=>{
    expect(applyParameters('codestyle',base,{})).toBe(base)
    const input={...base,syntaxEntry:{initialScale:.78}}
    const modified=applyParameters('codestyle',input,{'entry.initialScale':.9,'layout.x':20})
    expect(modified.syntaxEntry?.initialScale).toBe(.9)
    expect(input.syntaxEntry.initialScale).toBe(.78)
    expect(base.syntaxLayout).toBeUndefined()
    expect(applyParameters('fisheye',base,{'entry.initialScale':.8})).toEqual(base)
  })
  it('declares real default/current metadata and independent camera/entry adapters',()=>{
    const current=currentParameters('codestyle',base,{'entry.duration':250})
    expect(current.find(p=>p.id==='entry.duration')).toMatchObject({defaultValue:220,currentValue:250,min:80,max:350,step:1,unit:'ms'})
    const camera=applyParameters('codestyle',base,{'syntax.forwardTravel':1})
    expect(camera.syntaxMotion?.forwardTravel).toBe(1)
    expect(camera.syntaxEntry).toBeUndefined()
    const entry=applyParameters('codestyle',base,{'entry.initialScale':.8})
    expect(entry.syntaxMotion).toBeUndefined()
  })
})
