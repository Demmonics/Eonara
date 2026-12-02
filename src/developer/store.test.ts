import { describe,expect,it } from 'vitest'
import { MotionPresetStore,parsePreset,developerStorageKey } from './store'
const storage=()=>{
  const map=new Map<string,string>()
  return {getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v)},map}
}
describe('separate local per-animation motion presets',()=>{
  it('persists isolated overrides, not settings or factory definitions',()=>{
    const local=storage(),s=new MotionPresetStore(local)
    s.set('codestyle',{'entry.duration':250})
    s.set('codestyle-visual',{'entry.initialScale':.9})
    const next=new MotionPresetStore(local)
    expect(next.values('codestyle')).toEqual({'entry.duration':250})
    expect(next.values('codestyle-visual')).toEqual({'entry.initialScale':.9})
    expect(next.values('fisheye')).toEqual({})
    expect([...local.map.keys()]).toEqual([developerStorageKey])
  })
  it('saves, duplicates, renames and deletes only custom presets; reset preserves them',()=>{
    const s=new MotionPresetStore(storage())
    s.set('codestyle',{'entry.duration':200})
    const a=s.save('codestyle','Writing'),b=s.save('codestyle','Writing copy',a.values)
    expect(a.id).not.toBe(b.id)
    s.rename(a.id,'Retuned');expect(a.name).toBe('Retuned')
    s.reset('codestyle');expect(s.values('codestyle')).toEqual({})
    expect(s.data.presets).toHaveLength(2)
    s.delete(a.id);expect(s.data.presets).toEqual([b])
    expect(()=>s.delete('factory')).toThrow()
  })
  it('round-trips validated portable JSON with bounded values and version/size/style rejection',()=>{
    const s=new MotionPresetStore(storage())
    const text=s.export('codestyle','Writing',{'entry.duration':5000})
    expect(parsePreset(text).values).toEqual({'entry.duration':350})
    const p=s.import(text,'codestyle')
    expect(p.name).toBe('Writing');expect(s.values('codestyle')).toEqual({'entry.duration':350})
    expect(()=>s.import(text,'fisheye')).toThrow()
    expect(()=>parsePreset(text.replace('"version": 1','"version": 2'))).toThrow()
    expect(()=>parsePreset(' '.repeat(128001))).toThrow()
    expect(()=>parsePreset('{')).toThrow()
    expect(()=>s.save('codestyle','\u0000')).toThrow()
  })
  it('does not overwrite corrupt local data on load; storage failure is visible',()=>{
    const local=storage();local.setItem(developerStorageKey,'broken')
    const s=new MotionPresetStore(local)
    expect(s.warning).toBeTruthy()
    expect(local.getItem(developerStorageKey)).toBe('broken')
    const failing=new MotionPresetStore({getItem:()=>null,setItem:()=>{throw new Error('quota')}})
    failing.set('codestyle',{'entry.duration':200})
    expect(failing.values('codestyle')).toEqual({'entry.duration':200})
    expect(failing.warning).toContain('could not be saved')
  })
})
