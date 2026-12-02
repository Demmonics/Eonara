import { styles, type StyleId, type MotionOptions } from '../motion/types'
import { syntaxConfigurations, syntaxParameterLimits, type SyntaxMotion } from '../motion/syntaxMotion'
import { entryLimits, entryEasings, syntaxEntryPresets, type SyntaxEntry } from '../motion/syntaxEntry'
import { parallaxParamSpecs,parallaxPresets,parallaxPresetLabels } from '../motion/parallaxConfig'
import { echoesControlSpecs,echoesPresets,resolveEchoesParams,type EchoesControlGroup } from '../motion/echoesConfig'

export type ParameterValue=number|string|boolean
export type ParameterValues=Record<string,ParameterValue>
export const motionParameterGroups=['Conversation','Camera','Layout','Typography','Bubbles','Animation',
  'Word entry','Arrival outline','History','Optical effects','Illustrations','Header'] as const
export interface MotionParameter {
  id:string
  label:string
  description:string
  group:typeof motionParameterGroups[number]
  kind:'number'|'choice'|'boolean'|'text'
  defaultValue:ParameterValue
  min?:number;max?:number;step?:number;unit:string
  choices?:readonly string[]
  choiceLabels?:Readonly<Record<string,string>>
  maxLength?:number
  styles:readonly StyleId[]
  validate(value:unknown):ParameterValue
  read(options:MotionOptions):ParameterValue
  apply(options:MotionOptions,value:ParameterValue):void
}
export interface CurrentParameter extends MotionParameter { currentValue:ParameterValue }
const all=styles.map(s=>s.id)
export const syntaxStyles=['codestyle','codestyle-visual'] as const
const optical=['ship','ship-visual','visual','fisheye','fisheye-visual','codestyle','codestyle-visual'] as const
const illustrated=['visual','fisheye-visual','ship-visual','codestyle-visual'] as const
type Def=Omit<MotionParameter,'validate'>
function define(p:Def):MotionParameter {
  return {...p,validate(value) {
    if(p.kind==='number'){
      if(typeof value!=='number'||!Number.isFinite(value))throw new Error(`${p.label}: expected a finite number.`)
      return Math.min(p.max!,Math.max(p.min!,value))
    }
    if(p.kind==='boolean'){
      if(typeof value!=='boolean')throw new Error(`${p.label}: expected true or false.`)
      return value
    }
    if(p.kind==='text'){
      if(typeof value!=='string'||value.length>(p.maxLength??32)||/[\u0000-\u001f\u007f]/u.test(value))
        throw new Error(`${p.label}: expected at most ${p.maxLength??32} characters without control characters.`)
      return value.trim()||p.defaultValue
    }
    if(typeof value!=='string'||!p.choices?.includes(value))throw new Error(`${p.label}: unsupported choice.`)
    return value
  }}
}
function numeric(id:string,label:string,group:MotionParameter['group'],value:number,min:number,max:number,step:number,unit:string,
  supported:readonly StyleId[],read:MotionParameter['read'],apply:MotionParameter['apply'],description=label):MotionParameter {
  return define({id,label,group,defaultValue:value,min,max,step,unit,styles:supported,kind:'number',read,apply,description})
}
function option(key:'size'|'intensity'|'weight'|'motionBlur'|'opticalCurvature'|'motionImpact'|'accentIntensity'|
  'illustrationSize'|'illustrationOpacity'|'illustrationDensity'|'silhouetteOpacity'|'silhouetteSize',
  label:string,group:MotionParameter['group'],value:number,min:number,max:number,step:number,supported:readonly StyleId[]){
  return numeric(`option.${key}`,label,group,value,min,max,step,'',supported,
    o=>o[key]??value,(o,v)=>{o[key]=v as number})
}
const cameraLabels:Partial<Record<keyof SyntaxMotion,string>>={
  forwardTravel:'Forward travel',lateral:'Lateral travel',pitch:'Writing pitch range',yaw:'Writing yaw range',roll:'Writing roll range',
  perspective:'Perspective strength',historyDepth:'History depth separation',entryMs:'Camera focus response',
  directionalBlur:'Directional blur',historyDefocus:'History defocus',turnoverMs:'Line turnover',damping:'Camera damping',tracking:'Focus tracking',
}
const camera=Object.entries(syntaxParameterLimits).filter(([key])=>key!=='entryScale'&&key!=='entrySoftness').map(([name,[min,max]])=>{
  const key=name as keyof SyntaxMotion
  return numeric(`syntax.${key}`,cameraLabels[key]!,key==='historyDefocus'||key==='directionalBlur'?'Optical effects':'Camera',
    syntaxConfigurations.C[key],min,max,max>10?1:.001,key.endsWith('Ms')?'ms':key==='pitch'||key==='yaw'||key==='roll'?'rad':'',
    syntaxStyles,o=>o.syntaxMotion?.[key]??syntaxConfigurations.C[key],
    (o,v)=>{o.syntaxMotion={...o.syntaxMotion,[key]:v}},'Approved Syntax camera parameter; character entry is independent.')
})
const entryLabels:Record<Exclude<keyof SyntaxEntry,'easing'>,string>={
  initialScale:'Initial character scale',finalScale:'Final character scale',duration:'Entry duration',opacity:'Initial opacity',
  blur:'Entry blur',offsetX:'Horizontal displacement',offsetY:'Vertical displacement',overshoot:'Entry overshoot',
  damping:'Character damping',stagger:'Character stagger',
}
const entry=Object.entries(entryLimits).map(([name,[min,max]])=>{
  const key=name as keyof typeof entryLimits
  return numeric(`entry.${key}`,entryLabels[key],key==='blur'?'Optical effects':'Animation',syntaxEntryPresets.Expressive[key],
    min,max,max>10?1:.001,key==='duration'||key==='stagger'?'ms':key==='blur'?'px':key.startsWith('offset')?'em':'',
    syntaxStyles,o=>o.syntaxEntry?.[key]??syntaxEntryPresets.Expressive[key],
    (o,v)=>{o.syntaxEntry={...o.syntaxEntry,[key]:v}},'Visual entry only; source word timestamps are never edited.')
})
type Layout=NonNullable<MotionOptions['syntaxLayout']>
function layoutNumber(key:keyof Layout,label:string,group:MotionParameter['group'],value:number,min:number,max:number,step:number,unit:string){
  return numeric(`layout.${key}`,label,group,value,min,max,step,unit,syntaxStyles,
    o=>o.syntaxLayout?.[key]??value,(o,v)=>{o.syntaxLayout={...o.syntaxLayout,[key]:v}})
}
const parallax=parallaxParamSpecs.map(([key,label,min,max,step])=>numeric(`parallax.${key}`,label,
  key==='typographyWeight'?'Typography':key==='cameraTilt'||key==='lateralDisplacement'?'Camera':'Optical effects',
  parallaxPresets.cinematic[key],min,max,step,'',['fisheye'],o=>o.parallaxOverrides?.[key]??parallaxPresets.cinematic[key],
  (o,v)=>{o.parallaxOverrides={...o.parallaxOverrides,[key]:v}},'Recovered Parallax optical control; never applied to Parallax Illustrated.'))
const echoGroups:Record<EchoesControlGroup,MotionParameter['group']>={
  modes:'Conversation',layout:'Layout',bubble:'Bubbles',color:'Optical effects',outline:'Arrival outline',
  entry:'Animation',words:'Word entry',history:'History',header:'Header',
}
const echoes=echoesControlSpecs.map(spec=>define({
  id:`echoes.${spec.id}`,label:spec.label,description:spec.description,group:echoGroups[spec.group],
  kind:spec.kind==='select'?'choice':spec.kind,defaultValue:spec.default,styles:['message-thread'],unit:'unit' in spec?spec.unit:'',
  ...('min' in spec?{min:spec.min,max:spec.max,step:spec.step}:{}),
  ...(spec.kind==='select'?{choices:spec.options.map(o=>o.value),choiceLabels:Object.fromEntries(spec.options.map(o=>[o.value,o.label]))}:{}),
  ...(spec.kind==='text'?{maxLength:spec.maxLength}:{}),
  read:o=>resolveEchoesParams(o.echoes)[spec.id],
  apply:(o,v)=>{o.echoes={...o.echoes,[spec.id]:v}},
}))
export interface AnimationPreset {id:string;label:string;values:ParameterValues}
export function animationPresetsFor(style:string):AnimationPreset[]{
  if(style!=='fisheye')return []
  return Object.entries(parallaxPresets).map(([id,p])=>({
    id,label:parallaxPresetLabels[id as keyof typeof parallaxPresetLabels],
    values:Object.fromEntries(parallaxParamSpecs.map(([key])=>[`parallax.${key}`,p[key]])),
  }))
}
/** Profile selection is transactional, like the recovered Echoes Lab:
 * numeric profile values change together while independent conversation modes stay put.
 * JSON imports retain their explicit numeric values instead.
 */
export function editParameter(style:string,values:ParameterValues,id:string,value:ParameterValue):ParameterValues{
  const next={...values,[id]:value}
  if(style==='message-thread'&&id==='echoes.motionProfile'){
    const profile=echoesPresets[value as keyof typeof echoesPresets]
    if(!profile)throw new Error('Unsupported Echoes motion profile.')
    for(const spec of echoesControlSpecs)if(spec.kind==='number')next[`echoes.${spec.id}`]=profile[spec.id]
  }
  return validateValues(style,next)
}
export const motionParameters:readonly MotionParameter[]=[
  ...camera,...entry,...parallax,...echoes,
  define({id:'entry.easing',label:'Entry easing',description:'Finite single-settle curves; no repeating bounce.',
    group:'Animation',kind:'choice',defaultValue:'spring',unit:'',choices:entryEasings,styles:syntaxStyles,
    read:o=>o.syntaxEntry?.easing??'spring',apply:(o,v)=>{o.syntaxEntry={...o.syntaxEntry,easing:v as SyntaxEntry['easing']}}}),
  ...(['x','y','z'] as const).map(k=>layoutNumber(k,`Position ${k.toUpperCase()}`,'Camera',0,-200,200,1,'px')),
  ...(['pitch','yaw','roll'] as const).map(k=>layoutNumber(k,`Static ${k}`,'Camera',0,-.2,.2,.001,'rad')),
  layoutNumber('fov','Field of view','Camera',36,24,60,.1,'°'),
  layoutNumber('lineSpacing','Line spacing','Typography',1.44,1.1,2.2,.01,'em'),
  layoutNumber('historyOpacity','History opacity per tier','Typography',.52,.1,.9,.01,''),
  layoutNumber('fontWeight','Font weight','Typography',550,300,800,10,''),
  define({id:'layout.fontFamily',label:'Font family',description:'Monospace is the untouched factory face. Overrides reshape complete runs.',
    group:'Typography',kind:'choice',defaultValue:'"Cascadia Mono", Consolas, monospace',unit:'',
    choices:['"Cascadia Mono", Consolas, monospace','Consolas','Inter Variable','Segoe UI Variable','Georgia'],
    styles:syntaxStyles,read:o=>o.syntaxLayout?.fontFamily??'"Cascadia Mono", Consolas, monospace',
    apply:(o,v)=>{o.syntaxLayout={...o.syntaxLayout,fontFamily:v as string}}}),
  define({id:'layout.alignment',label:'Alignment',description:'Whole-row registration, with the same cursor and illustration coordinate system.',
    group:'Typography',kind:'choice',defaultValue:'center',unit:'',choices:['left','center','right'],styles:syntaxStyles,
    read:o=>o.syntaxLayout?.alignment??'center',apply:(o,v)=>{o.syntaxLayout={...o.syntaxLayout,alignment:v as Layout['alignment']}}}),
  option('size','Typography scale','Typography',1,.5,2,.01,all),
  option('intensity','Transition intensity','Animation',1,0,2,.01,all),
  option('motionBlur','Motion blur','Optical effects',.1,0,1,.01,optical),
  option('opticalCurvature','Curvature','Optical effects',1,0,1.5,.01,['fisheye','fisheye-visual',...syntaxStyles,'ink','book-writing','handwriting-pen','orbit-360']),
  option('motionImpact','Motion impact','Animation',1,0,1.5,.01,['ship','ship-visual','visual','fisheye','fisheye-visual','ink','book-writing','handwriting-pen','orbit-360']),
  option('accentIntensity','Highlight geometry','Optical effects',1,0,1.5,.01,[...optical,'ink','book-writing','handwriting-pen','orbit-360']),
  option('illustrationSize','Illustration scale','Illustrations',1,.5,1.5,.01,illustrated),
  option('illustrationOpacity','Illustration opacity','Illustrations',1,0,1,.01,illustrated),
  option('illustrationDensity','Illustration density','Illustrations',1,0,1.5,.01,illustrated),
  define({id:'option.illustrationPlacement',label:'Illustration position',description:'Existing shared illustration placement control.',
    group:'Illustrations',kind:'choice',defaultValue:'auto',unit:'',choices:['auto','left','right','both'],styles:illustrated,
    read:o=>o.illustrationPlacement??'auto',apply:(o,v)=>{o.illustrationPlacement=v as MotionOptions['illustrationPlacement']}}),
  option('silhouetteOpacity','Ambient silhouette opacity','Illustrations',1,0,2,.01,['visual','fisheye-visual','ship-visual']),
  option('silhouetteSize','Ambient silhouette scale','Illustrations',1,.5,1.75,.01,['visual','fisheye-visual','ship-visual']),
]
export function parametersFor(style:string):readonly MotionParameter[]{
  return motionParameters.filter(p=>p.styles.includes(style as StyleId))
}
export function validateValues(style:string,input:unknown):ParameterValues {
  if(!styles.some(s=>s.id===style))throw new Error('Unknown animation.')
  if(!input||typeof input!=='object'||Array.isArray(input))throw new Error('Parameters must be an object.')
  const defs=new Map(parametersFor(style).map(p=>[p.id,p]))
  const values:ParameterValues={}
  for(const [id,value] of Object.entries(input)){
    const p=defs.get(id)
    if(!p)throw new Error(`Unsupported parameter: ${id}`)
    values[id]=p.validate(value)
  }
  return values
}
/** Default-off adapter: no field is synthesized unless an override exists. */
export function applyParameters(style:string,base:MotionOptions,values:ParameterValues):MotionOptions {
  if(!Object.keys(values).length)return base
  const result={...base}
  for(const p of parametersFor(style))if(Object.hasOwn(values,p.id))p.apply(result,p.validate(values[p.id]))
  return result
}
export function currentParameters(style:string,base:MotionOptions,values:ParameterValues):CurrentParameter[]{
  const effective=applyParameters(style,base,values)
  return parametersFor(style).map(p=>({...p,currentValue:p.read(effective)}))
}
