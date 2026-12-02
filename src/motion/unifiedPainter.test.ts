import { Mesh, ShaderMaterial, Texture } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { Frame } from './frame'
import { MAX_ICON_TEXTURES, Painter } from './painter'
import type { Run, TextAtlas } from './text'
import { buildTimeline, recoil } from './timeline'

const meshes = (p: Painter) => p.root.children as Mesh[]
const uniforms = (m: Mesh) => (m.material as ShaderMaterial).uniforms

describe('unified painter integration', () => {
  it('pads an opt-in shutter without clipping the tail and resets pooled uniforms', () => {
    const p = new Painter()
    const pose={x:0,y:0,scale:1,angle:0}
    p.compose(0,0,pose,{...pose,y:-1},{...pose,y:1},16,()=>{
      p.card(0,0,120,50,'#fff')
      p.card(60,-20,19,17,'#fff',{tail:1})
    })
    const echoMaterial=meshes(p)[0].material as ShaderMaterial
    const disposeEcho=vi.spyOn(echoMaterial,'dispose')
    expect(echoMaterial.fragmentShader).toContain('i < 15')
    for (const m of meshes(p)) {
      const u=uniforms(m), coreH=m.scale.y/u.uMotionBounds.value.y
      expect(u.uMotionBounds.value.z).toBe(1)
      expect(m.scale.y).toBeGreaterThan(coreH+15)
      expect(u.uVelUv.value.y*coreH).toBeCloseTo(16,6)
      expect(u.uVelUv.value.x).toBe(0)
    }
    p.begin()
    p.card(0,0,120,50,'#fff')
    const m=meshes(p)[0],u=uniforms(m)
    expect(u.uMotionBounds.value.toArray()).toEqual([1,1,0,0])
    expect(u.uVelocityGradient.value.toArray()).toEqual([0,0,0,0])
    expect(m.scale.y).toBe(53)
    expect((m.material as ShaderMaterial).fragmentShader).toContain('i < 7')
    expect(m.material).not.toBe(echoMaterial)
    expect(uniforms(m)).toBe(echoMaterial.uniforms)
    p.dispose()
    expect(disposeEcho).toHaveBeenCalledTimes(1)
  })

  it('uses radial growth and tangential rotation instead of a diagonal proxy', () => {
    const p=new Painter(),pose={x:0,y:0,scale:1,angle:0}
    p.compose(0,0,pose,{...pose,scale:.99,angle:-.001},{...pose,scale:1.01,angle:.001},16,
      ()=>p.card(0,0,120,50,'#fff'))
    const u=uniforms(meshes(p)[0])
    expect(u.uVelUv.value.length()).toBe(0)
    expect(u.uVelocityGradient.value.x).toBeGreaterThan(0)
    expect(u.uVelocityGradient.value.w).toBeGreaterThan(0)
    expect(u.uVelocityGradient.value.y).toBeGreaterThan(0)
    expect(u.uVelocityGradient.value.z).toBeLessThan(0)
    p.dispose()
  })

  it('does not compose stale pooled cards with a new glyph at the same render order', () => {
    const p=new Painter(),texture=new Texture(),pose={x:0,y:0,scale:1,angle:0}
    p.begin();p.card(0,0,100,50,'#fff',{blur:[0,20]});p.finish()
    p.begin()
    const shutter=p.compose(0,0,pose,pose,pose,16,()=>
      p.glyph({width:80,height:30,texture} as Run,0,0,'#fff'))
    p.finish()
    expect(shutter).toEqual([0,0])
    expect(meshes(p).filter(m=>m.visible)).toHaveLength(1)
    p.dispose();texture.dispose()
  })
  it('retains vec3 glint, crescent and rounded SDF inside the seven-tap blur', () => {
    const p = new Painter()
    p.card(0, 0, 100, 60, '#fff', { glint: true, blur: [0, 12] })
    const m = meshes(p)[0], u = uniforms(m)
    const shader = (m.material as ShaderMaterial).fragmentShader
    expect(u.uCardExtra.value.toArray()).toEqual([0, 0, 1])
    expect(shader).toContain('uniform vec3 uCardExtra')
    expect(shader).toContain('abs((uv-.5)*2.)')
    expect(shader).toContain('dCut')
    expect(shader).toContain('i < 7')
    expect(u.uVelUv.value.y).toBeGreaterThan(0)
    p.begin()
    p.card(0, 0, 100, 60, '#fff', { tail: -1 })
    expect(uniforms(m).uCardExtra.value.toArray()).toEqual([-1, 0, 0])
    expect(uniforms(m).uVelUv.value.length()).toBe(0)
    p.dispose()
  })

  it('shares dome geometry and uniforms across glyph/card/icon and releases owned resources once', () => {
    const p = new Painter(), texture = new Texture()
    const paint = { lens: [420, 190, .88, 0, 32] as const, lensMode: 'dome' as const, blur: [3, 9] as const }
    p.glyph({ width: 80, height: 50, texture } as Run, 0, 0, '#fff', paint)
    p.card(0, 0, 80, 50, '#fff', paint)
    p.icon('star', () => {}, 0, 0, 50, '#fff', paint)
    const [g, c, i] = meshes(p)
    expect(g.geometry).toBe(c.geometry)
    expect(c.geometry).toBe(i.geometry)
    expect(g.geometry.getAttribute('position').count).toBe(49 * 17)
    for (const m of [g, c, i]) {
      expect(uniforms(m).uLens.value.toArray()).toEqual([420, 190, .88, 2])
      expect(uniforms(m).uVelUv.value.length()).toBeGreaterThan(0)
    }
    const iconTexture = uniforms(i).uIconMap.value as Texture
    const disposeIcon = vi.spyOn(iconTexture, 'dispose')
    const disposeMesh = vi.spyOn(g.geometry, 'dispose')
    const disposeAtlas = vi.spyOn(texture, 'dispose')
    p.begin()
    p.finish()
    expect(i.visible).toBe(false)
    expect(uniforms(i).uIconMap.value).toBeNull()
    p.dispose()
    expect(disposeIcon).toHaveBeenCalledTimes(1)
    expect(disposeMesh).toHaveBeenCalledTimes(1)
    expect(disposeAtlas).not.toHaveBeenCalled()
    texture.dispose()
  })

  it('disables blur for reduced motion, zero intensity, low detail and zero shutter', () => {
    const p = new Painter()
    const cues = buildTimeline([{ text: 'original words', startMs: 100, endMs: 900 }])
    for (const option of [{ reducedMotion: true }, { intensity: 0 }, { lowDetail: true }, { motionBlur: 0 }]) {
      const f = new Frame(p, {} as TextAtlas, {
        width: 1182, height: 741, size: 1, intensity: 1, speed: 1,
        reducedMotion: false, motionBlur: .8, ...option,
        foreground: '#fff', active: '#fff', muted: '#aaa',
        highlightBackground: '#fff', highlightForeground: '#111', font: 'Inter Variable',
      }, cues, cues[0], 300)
      expect(f.blurGain()).toBe(0)
    }
    p.dispose()
  })

  it('gates the recovered 64×24 optical mesh to Parallax and disposes it once', () => {
    const p=new Painter(), texture=new Texture()
    const paint={lens:[420,190,.9,0,32] as const,lensMode:'parallax' as const}
    p.glyph({width:80,height:50,texture} as Run,0,0,'#fff',paint)
    p.card(0,0,80,50,'#fff',paint)
    p.icon('star',()=>{},0,0,50,'#fff',paint)
    const [g,c,i]=meshes(p)
    expect(g.geometry).toBe(c.geometry)
    expect(c.geometry).toBe(i.geometry)
    expect(g.geometry.getAttribute('position').count).toBe(65*25)
    const dispose=vi.spyOn(g.geometry,'dispose')
    p.dispose()
    expect(dispose).toHaveBeenCalledTimes(1)
    texture.dispose()
  })

  it('documents the actual subcritical recoil blend rather than claiming overshoot', () => {
    for (const w of [.26, .28, .36]) {
      for (let k = 0; k <= 1000; k++) expect(recoil(k / 1000, w)).toBeLessThanOrEqual(1)
    }
  })

  it('bounds GPU icon textures to MAX_ICON_TEXTURES (128) via LRU eviction and passes uColored', () => {
    const p = new Painter()
    const created: Texture[] = []
    for (let k = 0; k < MAX_ICON_TEXTURES + 14; k++) {
      const tex = new Texture()
      created.push(tex)
      p.cachedTexture(`icon:v3:concept_${k}:c`, () => tex)
    }
    const cachedMap = (p as unknown as { textures: Map<string, Texture> }).textures
    const iconKeys = [...cachedMap.keys()].filter(k => k.startsWith('icon:'))
    expect(iconKeys).toHaveLength(MAX_ICON_TEXTURES)
    expect(cachedMap.has('icon:v3:concept_0:c')).toBe(false)
    expect(cachedMap.has(`icon:v3:concept_${MAX_ICON_TEXTURES + 13}:c`)).toBe(true)

    // Hitting an older entry promotes it to MRU so subsequent eviction drops concept_15 instead
    const hitTex = p.cachedTexture('icon:v3:concept_14:c', () => new Texture())
    expect(hitTex).toBe(created[14])
    const evictSpy = vi.spyOn(created[15], 'dispose')
    p.cachedTexture('icon:v3:concept_extra:c', () => new Texture())
    expect(evictSpy).toHaveBeenCalledTimes(1)
    expect(cachedMap.has('icon:v3:concept_14:c')).toBe(true)

    p.begin()
    p.icon('star', () => {}, 0, 0, 48, '#fff', { colored: true })
    p.icon('window', () => {}, 20, 0, 48, '#fff', { colored: false })
    p.finish()
    const iconMeshes = meshes(p).filter(m => m.visible && (m.material as ShaderMaterial).uniforms.uIconMap)
    expect(iconMeshes).toHaveLength(2)
    expect(uniforms(iconMeshes[0]).uColored.value).toBe(1)
    expect(uniforms(iconMeshes[1]).uColored.value).toBe(0)
    p.dispose()
  })
})
