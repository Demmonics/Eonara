import { validateValues, type ParameterValues } from './registry'
import { styles } from '../motion/types'

export const developerStorageKey='eonara.developer.motion.v1'
export interface MotionPreset { id:string;name:string;styleId:string;values:ParameterValues }
export interface DeveloperDocument { version:1;overrides:Record<string,ParameterValues>;presets:MotionPreset[] }
export interface PresetPackage { format:'eonara-motion';version:1;styleId:string;name:string;values:ParameterValues }
export interface LocalStore { getItem(key:string):string|null;setItem(key:string,value:string):void }
const empty=():DeveloperDocument=>({version:1,overrides:{},presets:[]})
const knownStyle=(s:unknown):s is string=>typeof s==='string'&&styles.some(v=>v.id===s)
function nameOf(value:unknown):string {
  if(typeof value!=='string'||!value.trim()||value.length>60||/[\u0000-\u001f]/u.test(value))
    throw new Error('Use a preset name of 1–60 characters without control characters.')
  return value.trim()
}
function object(value:unknown):value is Record<string,unknown> {return !!value&&typeof value==='object'&&!Array.isArray(value)}
export function parsePreset(text:string,styleId?:string):PresetPackage {
  if(text.length>128_000)throw new Error('Preset JSON must be under 128 KB.')
  const data:unknown=JSON.parse(text)
  if(!object(data)||data.format!=='eonara-motion'||data.version!==1||!knownStyle(data.styleId))
    throw new Error('Not a supported Eonara motion preset (version 1).')
  if(styleId&&data.styleId!==styleId)throw new Error('Select the matching animation before importing this preset.')
  return {format:'eonara-motion',version:1,styleId:data.styleId,name:nameOf(data.name),
    values:validateValues(data.styleId,data.values)}
}
export class MotionPresetStore {
  data=empty()
  warning=''
  constructor(private storage:LocalStore) {
    try {
      const raw=storage.getItem(developerStorageKey)
      if(!raw)return
      if(raw.length>1_000_000)throw new Error('Motion storage is too large.')
      const d:unknown=JSON.parse(raw)
      if(!object(d)||d.version!==1)
        throw new Error('Unsupported motion storage.')
      let pruned=!object(d.overrides)||!Array.isArray(d.presets)
      const recoverValues=(style:string,input:unknown):ParameterValues=>{
        if(!object(input)){pruned=true;return {}}
        const values:ParameterValues={}
        for(const [key,value] of Object.entries(input)){
          try{Object.assign(values,validateValues(style,{[key]:value}))}catch{pruned=true}
        }
        return values
      }
      const next=empty()
      for(const [style,values] of Object.entries(object(d.overrides)?d.overrides:{})){
        if(knownStyle(style))next.overrides[style]=recoverValues(style,values)
        else pruned=true
      }
      const ids=new Set<string>()
      const savedPresets=Array.isArray(d.presets)?d.presets:[]
      if(savedPresets.length>128)pruned=true
      for(const p of savedPresets.slice(0,128)){
        if(!object(p)||!knownStyle(p.styleId)||typeof p.id!=='string'||p.id.length>80||ids.has(p.id))
          {pruned=true;continue}
        ids.add(p.id)
        try{next.presets.push({id:p.id,styleId:p.styleId,name:nameOf(p.name),values:recoverValues(p.styleId,p.values)})}
        catch{pruned=true}
      }
      this.data=next
      if(pruned)this.warning='Unsupported saved fields were skipped; valid tuning was recovered. Original storage was not overwritten.'
    } catch {this.warning='Saved motion data could not be read. Factory motion is active; the saved data was not overwritten.'}
  }
  private persist() {
    try {this.storage.setItem(developerStorageKey,JSON.stringify(this.data));this.warning=''}
    catch {this.warning='Motion changes work in this window but could not be saved locally.'}
  }
  values(style:string):ParameterValues {return {...this.data.overrides[style]}}
  set(style:string,values:ParameterValues) {
    this.data.overrides={...this.data.overrides,[style]:validateValues(style,values)}
    this.persist()
  }
  reset(style:string){this.set(style,{})}
  save(styleId:string,name:string,values=this.values(styleId)):MotionPreset {
    if(this.data.presets.length>=128)throw new Error('The 128 custom preset limit has been reached.')
    const p={id:crypto.randomUUID(),styleId,name:nameOf(name),values:validateValues(styleId,values)}
    this.data.presets.push(p);this.persist();return p
  }
  rename(id:string,name:string) {
    const p=this.data.presets.find(p=>p.id===id)
    if(!p)throw new Error('Select a custom preset to rename.')
    p.name=nameOf(name);this.persist()
  }
  delete(id:string){
    if(!this.data.presets.some(p=>p.id===id))throw new Error('Only custom presets can be deleted.')
    this.data.presets=this.data.presets.filter(p=>p.id!==id);this.persist()
  }
  export(styleId:string,name:string,values=this.values(styleId)):string {
    return JSON.stringify({format:'eonara-motion',version:1,styleId,name:nameOf(name),
      values:validateValues(styleId,values)} satisfies PresetPackage,null,2)
  }
  import(text:string,styleId:string){
    const p=parsePreset(text,styleId)
    const saved=this.save(styleId,p.name,p.values)
    this.set(styleId,p.values)
    return saved
  }
}
