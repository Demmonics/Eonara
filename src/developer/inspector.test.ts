import { describe, expect, it, vi } from 'vitest'
import { DeveloperInspector } from './inspector'
import { MotionPresetStore } from './store'

describe('BUG-003 explicit preset selection',()=>{
  it('clears stale selection and refuses destructive actions on unsaved tuning',async()=>{
    const store=new MotionPresetStore({getItem:()=>null,setItem:()=>{}})
    const saved=store.save('ship','Keep me',{})
    const inspector=Object.create(DeveloperInspector.prototype)
    Object.assign(inspector,{store,style:'ship',selected:saved.id,changed:vi.fn(),
      status:vi.fn(),presets:vi.fn(),el:()=>({value:''})})
    inspector.onInput({target:{dataset:{dev:'presets'},value:''}})
    expect(inspector.selected).toBe('')
    for(const action of ['delete','rename','duplicate'])await inspector.action(action)
    expect(store.data.presets).toEqual([saved])
  })
  it('rejects stale IDs from another animation even if the select holds them',async()=>{
    const store=new MotionPresetStore({getItem:()=>null,setItem:()=>{}})
    const saved=store.save('codestyle','Keep me',{})
    const inspector=Object.create(DeveloperInspector.prototype)
    Object.assign(inspector,{store,style:'ship',selected:saved.id,changed:vi.fn(),
      status:vi.fn(),presets:vi.fn(),el:()=>({value:saved.id})})
    await inspector.action('delete')
    expect(store.data.presets).toEqual([saved])
  })
})
