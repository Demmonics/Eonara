import { describe, expect, it } from 'vitest'
import { webTopology, webTopologies } from './webTopology'
import { buildTimeline } from './timeline'
import { Frame } from './frame'
import { Painter } from './painter'
import type { TextAtlas } from './text'
import { Texture } from 'three'
import { traumatizingSpider } from './traumatizingSpider'
import { sceneTypography, styles, type MotionOptions } from './types'

describe('intentional web identities', () => {
  it('registers a real separate gallery style and typography contract', () => {
    expect(styles.find(s => s.id === 'traumatizing-spider')?.name).toBe('Arachnophobia')
    expect(sceneTypography['traumatizing-spider']).toBeDefined()
    expect(styles.find(s => s.id === 'web')?.name).toBe('Arachne')
  })
  it('generates five genuinely distinct bounded topologies and reproducible seeds', () => {
    const signatures = new Set()
    for (const kind of webTopologies) {
      const plan = webTopology(42, [0, 0], 300, 180, true, false, kind)
      expect(plan).toEqual(webTopology(42, [0, 0], 300, 180, true, false, kind))
      for (const [x, y] of [...plan.rays, ...plan.rings.flat()]) {
        expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true)
        expect(Math.abs(x)).toBeLessThanOrEqual(301)
        expect(Math.abs(y)).toBeLessThanOrEqual(190)
      }
      expect(plan.rings.length).toBeLessThan(120)
      signatures.add(JSON.stringify(plan.rings))
    }
    expect(signatures.size).toBe(5)
    expect(new Set(Array.from({length:100}, (_, seed) => webTopology(seed, [0,0], 300,180).kind)).size).toBe(5)
  })
  it('reconstructs creepy motion and reduced-motion geometry without frame integration', () => {
    const texture = new Texture()
    const width = (text: string, size: number) => [...text].length * size * .5
    const atlas = {
      width,
      get: (text: string, size: number) => ({text, width:width(text,size)+10, advance:width(text,size), height:size+8, padding:5, texture,
        ink:{x:0,y:0,width:width(text,size),height:size*.72}}),
      rows: (text: string, size: number) => [{text,width:width(text,size),from:0,to:text.length}],
    } as unknown as TextAtlas
    const cues=buildTimeline([{text:'A haunted original lyric',startMs:100,endMs:4000,words:[
      {text:'A',startMs:100,endMs:500},{text:'haunted',startMs:500,endMs:1400},
      {text:'original',startMs:1400,endMs:2600},{text:'lyric',startMs:2600,endMs:4000}]}])
    const p=new Painter()
    const options: MotionOptions={width:1182,height:741,size:1,intensity:1,speed:1,reducedMotion:false,
      font:'Inter Variable',foreground:'#fff',active:'#fff',muted:'#aaa',highlightBackground:'#fca',highlightForeground:'#123'}
    const render=(time:number, quiet=false) => {
      p.begin()
      traumatizingSpider(new Frame(p,atlas,{...options,reducedMotion:quiet},cues,cues[0],time,'traumatizing-spider'))
      p.finish()
      return p.root.children.filter(m=>m.visible).map(m=>({position:m.position.toArray(),scale:m.scale.toArray()}))
    }
    const direct=render(1650)
    render(3200);render(150)
    expect(render(1650)).toEqual(direct)
    expect(render(1650)).toEqual(render(1650)) // paused absolute media time
    expect(render(1650,true)).toEqual(render(1700,true))
    expect(direct.length).toBeGreaterThan(30)
    p.dispose()
  })
})
