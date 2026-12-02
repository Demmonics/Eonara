import { Mesh, ShaderMaterial, Texture } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { Frame } from './frame'
import { Painter } from './painter'
import { ledger, notifications } from './interfaceStyles'
import { paymentVariants, notificationVariants, resolveVariant } from './sceneVariants'
import { buildTimeline } from './timeline'
import type { TextAtlas } from './text'
import type { MotionOptions } from './types'
import { astronomicalPlan } from './astronomicalScene'

const options:MotionOptions={width:1182,height:741,size:1,intensity:1,speed:1,reducedMotion:false,
  font:'Inter Variable',foreground:'#fff',active:'#fff',muted:'#aaa',highlightBackground:'#fca',highlightForeground:'#123'}
const cues=buildTimeline([
  {text:'Original bright river',startMs:100,endMs:1400,words:[
    {text:'Original',startMs:100,endMs:500},{text:'bright',startMs:500,endMs:900},{text:'river',startMs:900,endMs:1400}]},
  {text:'Another quiet clearing',startMs:1600,endMs:2800},
])
const texture=new Texture()
const width=(text:string,size:number)=>Array.from(text).length*size*.53
const atlas={
  width,
  get:(text:string,size:number)=>({text,width:width(text,size)+10,advance:width(text,size),height:size+8,padding:5,texture,
    ink:{x:0,y:0,width:width(text,size),height:size*.72}}),
  rows:(text:string,size:number)=>[{text,width:width(text,size),from:0,to:text.length}],
} as unknown as TextAtlas

describe('expanded presentation integration',()=>{
  it('renders all registered variants without a DOM and preserves seek reconstruction',()=>{
    const signatures={notifications:new Set<string>(),payments:new Set<string>()}
    const p=new Painter()
    const sample=(family:'notifications'|'payments',id:string,t:number)=>{
      p.begin()
      const f=new Frame(p,atlas,{...options,notificationVariant:id,paymentVariant:id},cues,cues[0],t,family)
      if(family==='notifications')notifications(f);else ledger(f)
      p.finish()
      return (p.root.children as Mesh[]).filter(m=>m.visible).map(m=>{
        const u=(m.material as ShaderMaterial).uniforms
        return {position:m.position.toArray(),scale:m.scale.toArray(),alpha:u.uOpacity.value,glyph:!!u.uMap,card:!!u.uCard}
      })
    }
    for(const [family,variants] of [['notifications',notificationVariants],['payments',paymentVariants]] as const) {
      for(const v of variants) {
        const direct=sample(family,v.id,650)
        expect(direct.some(m=>m.glyph)).toBe(true)
        expect(direct.every(m=>m.position.every(Number.isFinite))).toBe(true)
        sample(family,v.id,1300);sample(family,v.id,150)
        expect(sample(family,v.id,650)).toEqual(direct)
        signatures[family].add(JSON.stringify(direct.filter(m=>m.card)))
      }
    }
    expect(signatures.notifications.size).toBe(7)
    expect(signatures.payments.size).toBe(6)
    expect(resolveVariant('notifications','unknown')).toBe('glass-stack')
    p.dispose()
  })
  it('bounds world texture residency and releases evicted/cache resources exactly once',()=>{
    const p=new Painter(), a=new Texture(), b=new Texture(), c=new Texture(), icon=new Texture()
    const disposeA=vi.spyOn(a,'dispose'),disposeB=vi.spyOn(b,'dispose'),disposeC=vi.spyOn(c,'dispose'),disposeIcon=vi.spyOn(icon,'dispose')
    p.cachedTexture('icon:weaver',()=>icon)
    p.cachedTexture('world:a',()=>a,2);p.cachedTexture('world:b',()=>b,2);p.cachedTexture('world:c',()=>c,2)
    expect(disposeA).toHaveBeenCalledTimes(1)
    expect(disposeIcon).not.toHaveBeenCalled()
    p.dispose()
    expect(disposeA).toHaveBeenCalledTimes(1)
    expect(disposeB).toHaveBeenCalledTimes(1)
    expect(disposeC).toHaveBeenCalledTimes(1)
    expect(disposeIcon).toHaveBeenCalledTimes(1)
  })
  it('reuses a genuine formation throughout a multi-phrase section and across cold seeks',()=>{
    const p=new Painter()
    const a=astronomicalPlan(new Frame(p,atlas,{...options,constellation:'orion'},cues,cues[0],650,'constellation'))
    const b=astronomicalPlan(new Frame(p,atlas,{...options,constellation:'orion'},cues,cues[1],2000,'constellation'))
    expect(a.stars).toBe(b.stars)
    expect(a.stars).toEqual(b.stars)
    expect(b.reached.length).toBeGreaterThan(a.reached.length)
    expect(b.visible.every(n=>n.token.startMs<=2000)).toBe(true)
    p.dispose()
  })
})
