import { describe, expect, it, vi } from 'vitest'
import { Texture } from 'three'
import { Frame } from './frame'
import { Painter } from './painter'
import type { TextAtlas } from './text'
import { buildTimeline } from './timeline'
import { drawNormalWeaver } from './normalWeaver'
import { layoutWebScene, web } from './spatial'
import { webTopology, webTopologies } from './webTopology'
import type { MotionOptions } from './types'

const options: MotionOptions = { width:1182,height:741,size:1,intensity:1,speed:1,reducedMotion:false,
  font:'Inter Variable',foreground:'#fff',active:'#fff',muted:'#aaa',highlightBackground:'#fca',highlightForeground:'#123' }
const cues=buildTimeline([{text:'Stay',startMs:100,endMs:3000,words:[{text:'Stay',startMs:100,endMs:3000}]}])
const texture=new Texture()
const width=(text:string,size:number)=>[...text].length*size*.5
const atlas={width,get:(text:string,size:number)=>({text,width:width(text,size)+10,advance:width(text,size),
  height:size+8,padding:5,texture,ink:{x:0,y:0,width:width(text,size),height:size*.72}}),
  rows:(text:string,size:number)=>[{text,width:width(text,size),from:0,to:text.length}]} as unknown as TextAtlas

describe('restored normal Web crest',()=>{
  it('uses original sculptural vector material, with planted feet and quiet-mode freeze',()=>{
    const p=new Painter(), paths=vi.spyOn(p,'path'), icons=vi.spyOn(p,'icon')
    const render=(time:number,quiet=false)=>{
      p.begin();paths.mockClear()
      drawNormalWeaver(new Frame(p,atlas,{...options,reducedMotion:quiet},cues,cues[0],time,'web'),[0,0],68,100)
      p.finish()
      return paths.mock.calls.filter((_,i)=>i%3===2).map(c=>c[0])
    }
    const onset=render(100),flex=render(220)
    expect(onset.length).toBe(6)
    expect(flex).not.toEqual(onset)
    for(let i=0;i<6;i++) {
      expect(flex[i][0]).toEqual(onset[i][0])
      expect(flex[i].at(-1)).toEqual(onset[i].at(-1))
    }
    expect(render(220,true)).toEqual(render(260,true))
    expect(icons).not.toHaveBeenCalled() // never reuses the segmented novelty sprite
    expect(render(220)).toEqual(flex)
    p.dispose()
  })
  it('keeps a full readable silk scaffold on the first frame of a one-word phrase',()=>{
    const p=new Painter(), paths=vi.spyOn(p,'path')
    web(new Frame(p,atlas,{...options,webSpider:false},cues,cues[0],100,'web'))
    const fullStrands=paths.mock.calls.filter(c=>(c[3]?.opacity??0)>=.14 && (c[4]??1)===1)
    expect(fullStrands.length).toBeGreaterThan(35)
    expect(fullStrands.some(c=>c[0].length===7)).toBe(true)
    p.dispose()
  })
  it('retains substantial short-phrase structure in all five families and low detail',()=>{
    const families=new Set<string>()
    for(let seed=0;seed<100;seed++) {
      families.add(webTopology(seed,[0,0],300,180).kind)
      for(const low of [false,true]) {
        const layout=layoutWebScene(cues[0].tokens,cues[0].tokens[0],100,seed,740,741,0,1,width,29,low)
        expect(layout.rays.length).toBeGreaterThanOrEqual(8)
        expect(layout.rings.length).toBeGreaterThanOrEqual(15)
        expect(layout.nodes[0].label.visible).toBe(true)
        expect(layout.rings).toEqual(layoutWebScene(cues[0].tokens,cues[0].tokens[0],1200,seed,740,741,0,1,width,29,low).rings)
      }
    }
    expect(families).toEqual(new Set(webTopologies))
  })
})
