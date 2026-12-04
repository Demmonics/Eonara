import './inspector.css'
import { currentParameters,applyParameters,parametersFor,syntaxStyles,motionParameterGroups,
  animationPresetsFor,editParameter,type ParameterValues } from './registry'
import { MotionPresetStore } from './store'
import { syntaxConfigurations } from '../motion/syntaxMotion'
import { syntaxEntryPresets } from '../motion/syntaxEntry'
import { styles,type LyricLine,type MotionOptions } from '../motion/types'

const esc=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!))
/** One inspector, no renderer/RAF/media actions of its own. The host samples it. */
export class DeveloperInspector {
  readonly host=document.createElement('aside')
  readonly store:MotionPresetStore
  private style=''
  private base?:MotionOptions
  private mode:'follow'|'demo'|'inspect'='follow'
  private time=0
  private duration=25000
  private anchor=0
  private anchorTime=0
  private rate=1
  private playing=false
  private factory=false
  private frozen?:number
  private selected=''
  private controlsKey=''
  private originalTransform:string
  private originalOrigin:string
  constructor(private stage:HTMLElement,private changed:()=>void,private disable:()=>void) {
    let storage:Storage|undefined
    try {storage=localStorage}catch{/* unavailable */}
    this.store=new MotionPresetStore(storage??{getItem:()=>null,setItem:()=>{throw new Error('Storage unavailable')}})
    this.host.className='motion-inspector'
    this.host.setAttribute('aria-label','Motion Inspector')
    this.host.innerHTML=`<header><div><small>Developer Mode</small><h2>Motion Inspector</h2></div><button data-dev="disable">Disable</button></header>
      <p class="dev-style"></p>
      <p class="dev-note">Preview only. The real media clock is read-only. Stored tuning is ignored when Developer Mode is off.</p>
      <details class="dev-preview"><summary>Preview &amp; timeline</summary>
      <div class="dev-row"><label>Preview source<select data-dev="source"><option value="follow">Live / follow source</option><option value="demo">Demo · independent clock</option><option value="inspect">Fixed source inspection</option></select></label></div>
      <div class="dev-transport"><button data-dev="play">Pause preview</button><button data-dev="back">−1 frame</button><button data-dev="next">+1 frame</button><button data-dev="reset-time">Reset preview</button>
      <label>Playback rate<select data-dev="rate"><option value="1">1×</option><option value=".5">½×</option><option value=".25">¼×</option></select></label>
      <label>Timestamp (ms)<input data-dev="time" type="number" min="0" step="1" value="0"></label></div>
      <input data-dev="timeline" aria-label="Inspection timeline" type="range" min="0" max="25000" value="0">
      <div class="dev-row"><label class="dev-freeze">Freeze Syntax camera<input data-dev="freeze" type="checkbox"></label>
      <label>Zoom<select data-dev="zoom"><option value="1">1×</option><option value="1.5">1.5×</option><option value="2">2×</option></select></label></div>
      <label>Comparison<select data-dev="comparison"><option value="custom">Current tuning</option><option value="factory">Factory / before tuning</option></select></label>
      </details>
      <div class="dev-syntax"><label>Camera configuration<select data-dev="camera"><option>C</option><option>A</option><option>B</option><option disabled>Custom</option></select></label>
      <label>Character entry<select data-dev="entry"><option>Expressive</option><option>Fluid</option><option>Soft</option><option disabled>Custom</option></select></label></div>
      <label class="dev-family" hidden>Optical preset<select data-dev="family"></select></label>
      <div class="dev-parameters"></div>
      <details><summary>Values changed from factory</summary><pre class="dev-diff"></pre></details>
      <section class="dev-presets"><h3>Animation presets</h3>
        <label>Custom presets<select data-dev="presets"><option value="">Current unsaved tuning</option></select></label>
        <label>Preset name<input data-dev="name" type="text" maxlength="60" value="My motion"></label>
        <div class="dev-buttons"><button data-dev="save">Save new preset</button><button data-dev="duplicate">Duplicate</button><button data-dev="rename">Rename</button><button data-dev="delete">Delete custom</button><button data-dev="restore">Restore factory</button></div>
        <div class="dev-buttons"><button data-dev="copy">Copy values</button><button data-dev="export">Export JSON</button><button data-dev="import">Import JSON</button></div>
        <input data-dev="file" type="file" accept=".json,application/json" hidden>
        <details><summary>Parameter JSON</summary><textarea data-dev="json" aria-label="Current motion preset JSON" readonly></textarea></details>
      </section><p class="dev-status" role="status"></p>`
    const canvas=stage.querySelector('canvas')!
    this.originalTransform=canvas?.style.transform??''
    this.originalOrigin=canvas?.style.transformOrigin??''
    document.getElementById('app')!.append(this.host)
    this.host.addEventListener('input',e=>this.onInput(e))
    this.host.addEventListener('change',e=>{
      const input=e.target as HTMLInputElement
      if(input.dataset.dev==='file')void this.importFile(input.files?.[0]).finally(()=>{input.value=''})
    })
    this.host.addEventListener('click',e=>{
      const button=(e.target as Element).closest<HTMLButtonElement>('button[data-dev]')
      if(button)void this.action(button.dataset.dev!).catch(ex=>this.status(String(ex)))
    })
    // Keep the host application's left/right/space shortcuts out of the editor.
    this.host.addEventListener('keydown',e=>e.stopPropagation())
    this.status(this.store.warning||'Factory motion is active until a parameter is changed.')
  }
  private el<T extends HTMLElement=HTMLElement>(name:string){return this.host.querySelector<T>(`[data-dev="${name}"]`)!}
  private status(s:string){this.host.querySelector('.dev-status')!.textContent=s}
  private values(){return this.store.values(this.style)}
  private current():ParameterValues {
    return Object.fromEntries(currentParameters(this.style,this.base!,this.values()).map(p=>[p.id,p.currentValue]))
  }
  private set(values:ParameterValues) {
    this.store.set(this.style,values);this.factory=false
    this.el<HTMLSelectElement>('comparison').value='custom'
    this.selected='';this.presets();this.refresh();this.changed()
    this.status(this.store.warning||'Tuning saved for this animation only.')
  }
  private refresh() {
    if(!this.base)return
    const values=this.current()
    for(const [name,configs,prefix] of [
      ['camera',syntaxConfigurations,'syntax.'],['entry',syntaxEntryPresets,'entry.'],
    ] as const){
      const match=Object.entries(configs).find(([,config])=>Object.entries(config).every(([key,value])=>
        !(prefix+key in values)||values[prefix+key]===value))
      this.el<HTMLSelectElement>(name).value=match?.[0]??'Custom'
    }
    for(const input of this.host.querySelectorAll<HTMLInputElement|HTMLSelectElement>('[data-param]')){
      const v=values[input.dataset.param!]
      if(input instanceof HTMLInputElement&&input.type==='checkbox')input.checked=Boolean(v)
      else if(document.activeElement!==input)input.value=String(v)
    }
    for(const output of this.host.querySelectorAll<HTMLOutputElement>('[data-value]'))output.value=String(values[output.dataset.value!])
    const damping=this.host.querySelector<HTMLElement>('[data-param="entry.damping"]')?.closest<HTMLElement>('.dev-parameter')
    if(damping)damping.hidden=values['entry.easing']!=='spring'
    const presets=animationPresetsFor(this.style)
    if(presets.length)this.el<HTMLSelectElement>('family').value=presets.find(p=>Object.entries(p.values).every(([k,v])=>values[k]===v))?.id??''
    const changes=Object.fromEntries(parametersFor(this.style).filter(p=>values[p.id]!==p.read(this.base!))
      .map(p=>[p.id,{factory:p.read(this.base!),current:values[p.id]}]))
    this.host.querySelector('.dev-diff')!.textContent=JSON.stringify(changes,null,2)
    this.el<HTMLTextAreaElement>('json').value=this.store.export(this.style,this.el<HTMLInputElement>('name').value||'My motion',values)
  }
  private build() {
    const definitions=parametersFor(this.style)
    this.host.querySelector('.dev-style')!.textContent=styles.find(s=>s.id===this.style)?.name??this.style
    const syntax=(syntaxStyles as readonly string[]).includes(this.style)
    this.host.querySelector<HTMLElement>('.dev-freeze')!.hidden=!syntax
    this.host.querySelector<HTMLElement>('.dev-syntax')!.hidden=!syntax
    const presets=animationPresetsFor(this.style)
    this.host.querySelector<HTMLElement>('.dev-family')!.hidden=!presets.length
    this.el<HTMLSelectElement>('family').replaceChildren(new Option('Custom',''),...presets.map(p=>new Option(p.label,p.id)))
    this.host.querySelector('.dev-parameters')!.innerHTML=
      motionParameterGroups.map(group=>{
        const items=definitions.filter(p=>p.group===group)
        return items.length?`<details ${group==='Animation'||group==='Conversation'?'open':''}><summary>${group}</summary>${items.map(p=>
          `<div class="dev-parameter" title="${esc(p.description)}"><label for="dev-${p.id}">${esc(p.label)}${p.unit?` <small>${esc(p.unit)}</small>`:''}</label>`+
          (p.kind==='choice'?`<select id="dev-${p.id}" data-param="${p.id}">${p.choices!.map(v=>`<option value="${esc(v)}">${esc(p.choiceLabels?.[v]??v)}</option>`).join('')}</select>`:
            p.kind==='boolean'?`<input id="dev-${p.id}" data-param="${p.id}" type="checkbox">`:
            p.kind==='text'?`<input id="dev-${p.id}" data-param="${p.id}" type="text" maxlength="${p.maxLength}">`:
            `<span><input id="dev-${p.id}" data-param="${p.id}" type="range" min="${p.min}" max="${p.max}" step="${p.step}"><output data-value="${p.id}"></output></span>`)+`</div>`).join('')}</details>`:''
      }).join('')
    this.presets();this.refresh()
  }
  private presets() {
    const select=this.el<HTMLSelectElement>('presets')
    select.replaceChildren(new Option('Current unsaved tuning',''),
      ...this.store.data.presets.filter(p=>p.styleId===this.style).map(p=>new Option(p.name,p.id)))
    if(!this.store.data.presets.some(p=>p.id===this.selected&&p.styleId===this.style))this.selected=''
    select.value=this.selected
  }
  private onInput(event:Event) {
    const input=event.target as HTMLInputElement|HTMLSelectElement
    const id=input.dataset.param
    if(id){
      const p=parametersFor(this.style).find(p=>p.id===id)!
      try{this.set(editParameter(this.style,this.values(),id,p.validate(p.kind==='number'?+input.value:
        p.kind==='boolean'?(input as HTMLInputElement).checked:input.value)))}
      catch(ex){this.status(String(ex))}
      return
    }
    const dev=input.dataset.dev, now=performance.now()
    if(dev==='source'){
      this.mode=input.value as typeof this.mode;this.playing=this.mode!=='inspect';this.time=this.mode==='demo'?0:this.time
      this.anchor=now;this.anchorTime=this.time
    }else if(dev==='time'||dev==='timeline'){
      this.time=Math.min(this.duration-1,Math.max(0,+input.value||0));this.playing=false
      if(this.mode==='follow')this.mode='inspect'
      this.el<HTMLSelectElement>('source').value=this.mode
    }else if(dev==='rate'){
      this.rate=+input.value
      if(this.mode==='follow')this.mode='inspect'
      this.anchor=now;this.anchorTime=this.time
      this.el<HTMLSelectElement>('source').value=this.mode
    }else if(dev==='comparison')this.factory=input.value==='factory'
    else if(dev==='freeze')this.frozen=(input as HTMLInputElement).checked?this.time:undefined
    else if(dev==='zoom'){
      const canvas=this.stage.querySelector('canvas')!
      canvas.style.transform=`scale(${input.value})`;canvas.style.transformOrigin='35% 45%'
    }else if(dev==='camera'||dev==='entry'){
      const factory=dev==='camera'?syntaxConfigurations[input.value as 'A'|'B'|'C']:syntaxEntryPresets[input.value as keyof typeof syntaxEntryPresets]
      const prefix=dev==='camera'?'syntax.':'entry.'
      const supported=new Set(parametersFor(this.style).map(p=>p.id))
      this.set({...this.values(),...Object.fromEntries(Object.entries(factory).map(([k,v])=>[prefix+k,v]).filter(([k])=>supported.has(k as string)))})
    }else if(dev==='family'){
      const p=animationPresetsFor(this.style).find(p=>p.id===input.value)
      if(p)this.set({...this.values(),...p.values})
    }else if(dev==='presets'){
      const p=this.store.data.presets.find(p=>p.id===input.value&&p.styleId===this.style)
      this.selected=p?.id??''
      if(p){this.store.set(this.style,p.values);this.selected=p.id;this.el<HTMLInputElement>('name').value=p.name;this.factory=false
        this.el<HTMLSelectElement>('comparison').value='custom';this.refresh()}
    }else if(dev==='name'){try{this.refresh()}catch{/* incomplete name is allowed while typing */}}
    this.changed()
  }
  private async importFile(file?:File) {
    if(!file)return
    try{
      if(file.size>128_000)throw new Error('Preset JSON must be under 128 KB.')
      const p=this.store.import(await file.text(),this.style)
      this.selected=p.id;this.el<HTMLInputElement>('name').value=p.name;this.factory=false
      this.el<HTMLSelectElement>('comparison').value='custom'
      this.presets();this.refresh();this.changed();this.status('Validated preset imported for this animation.')
    }catch(ex){this.status(String(ex))}
  }
  private async action(name:string) {
    const selected=this.store.data.presets.find(p=>p.id===this.selected&&p.styleId===this.style
      &&p.id===this.el<HTMLSelectElement>('presets').value)
    if(['delete','rename','duplicate'].includes(name)&&!selected){
      this.selected='';this.presets();this.status('Select a custom preset first.');return
    }
    if(name==='disable'){this.disable();return}
    if(name==='play'){
      if(this.mode==='follow'){this.mode='inspect';this.playing=false}
      else this.playing=!this.playing
      this.anchor=performance.now();this.anchorTime=this.time
      this.el<HTMLSelectElement>('source').value=this.mode
    }else if(name==='back'||name==='next'||name==='reset-time'){
      if(this.mode==='follow')this.mode='inspect'
      this.playing=false;this.time=name==='reset-time'?0:Math.max(0,Math.min(this.duration-1,this.time+(name==='back'?-1:1)*1000/60))
      this.el<HTMLSelectElement>('source').value=this.mode
    }else if(name==='restore'){this.set({});this.build();this.status('Factory values restored for this animation; custom presets preserved.')}
    else if(name==='save'||name==='duplicate'){
      const p=this.store.save(this.style,this.el<HTMLInputElement>('name').value+(name==='duplicate'?' copy':''),name==='duplicate'?selected!.values:this.current())
      this.selected=p.id;this.el<HTMLInputElement>('name').value=p.name;this.presets();this.status('Custom preset saved locally.')
    }else if(name==='rename'){
      this.store.rename(this.selected,this.el<HTMLInputElement>('name').value);this.presets();this.status('Custom preset renamed.')
    }else if(name==='delete'){this.store.delete(this.selected);this.selected='';this.presets();this.status('Custom preset deleted; current tuning retained.')}
    else if(name==='import')this.el<HTMLInputElement>('file').click()
    else if(name==='copy'||name==='export'){
      const text=this.store.export(this.style,this.el<HTMLInputElement>('name').value||'My motion',this.current())
      this.el<HTMLTextAreaElement>('json').value=text
      if(name==='copy'){try{await navigator.clipboard.writeText(text);this.status('Parameter JSON copied.')}
        catch{const area=this.el<HTMLTextAreaElement>('json');(area.closest('details') as HTMLDetailsElement).open=true;area.focus();area.select();this.status('Select and copy the parameter JSON.')}}
      else{
        const url=URL.createObjectURL(new Blob([text],{type:'application/json'})),a=document.createElement('a')
        a.href=url;a.download=`eonara-${this.style}-motion.json`;a.click();URL.revokeObjectURL(url);this.status('Motion preset exported.')
      }
    }
    if(this.store.warning)this.status(this.store.warning)
    this.changed()
  }
  sample(style:string,base:MotionOptions,now:number,source:readonly LyricLine[],sourceTime:number,sourceDuration:number,
    demo:readonly LyricLine[],demoDuration:number) {
    if(style!==this.style){
      this.style=style;this.base=base;this.selected='';this.frozen=undefined;this.el<HTMLInputElement>('freeze').checked=false
      this.controlsKey='';this.build()
    }
    this.base=base
    const key=JSON.stringify(parametersFor(style).map(p=>p.read(base)))
    if(key!==this.controlsKey){this.controlsKey=key;this.refresh()}
    this.duration=this.mode==='demo'?Math.max(1,demoDuration):
      Math.max(1000,sourceDuration||0,sourceTime+1,source.at(-1)?.endMs??0)
    if(this.mode==='inspect'&&!this.playing)this.time=Math.min(this.time,this.duration-1)
    if(this.mode==='follow')this.time=sourceTime
    else if(this.playing)this.time=(this.anchorTime+Math.max(0,now-this.anchor)*this.rate)%this.duration
    this.el<HTMLButtonElement>('play').textContent=this.mode==='follow'||this.playing?'Pause preview':'Play preview'
    const time=this.el<HTMLInputElement>('time'),timeline=this.el<HTMLInputElement>('timeline')
    if(document.activeElement!==time)time.value=String(Math.round(this.time))
    time.max=timeline.max=String(Math.max(1,this.duration-1))
    if(document.activeElement!==timeline)timeline.value=String(Math.round(this.time))
    const options=this.factory?base:applyParameters(style,base,this.values())
    return {lines:this.mode==='demo'?demo:source,time:this.time,options:this.frozen!==undefined&&syntaxStyles.includes(style as never)
      ?{...options,syntaxFreezeMs:this.frozen}:options}
  }
  get needsFrame(){return this.mode!=='follow'&&this.playing}
  get independent(){return this.mode!=='follow'}
  dispose(){
    const canvas=this.stage.querySelector('canvas')
    if(canvas){canvas.style.transform=this.originalTransform;canvas.style.transformOrigin=this.originalOrigin}
    this.host.remove()
  }
}
