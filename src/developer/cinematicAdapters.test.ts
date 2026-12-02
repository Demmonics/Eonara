import { describe,expect,it } from 'vitest'
import { parametersFor,applyParameters,currentParameters,validateValues,animationPresetsFor,editParameter } from './registry'
import { parsePreset } from './store'
import { echoesControlSpecs,resolveEchoesParams } from '../motion/echoesConfig'
import { parallaxParamSpecs,parallaxPresets } from '../motion/parallaxConfig'
import { contrast } from '../color/oklab'
import { echoesColors } from '../motion/echoesConfig'
import type { MotionOptions } from '../motion/types'

const base:MotionOptions={width:1280,height:800,font:'Inter Variable',size:1,intensity:1,speed:1,
  foreground:'#fff',active:'#fff',muted:'#999',highlightBackground:'#aaa',highlightForeground:'#111',reducedMotion:false}
describe('recovered cinematic adapters',()=>{
  it('uses all eleven original Parallax identifiers/ranges and only its three original presets',()=>{
    const params=parametersFor('fisheye').filter(p=>p.id.startsWith('parallax.'))
    expect(params).toHaveLength(11)
    for(const [key,,min,max,step] of parallaxParamSpecs)
      expect(params.find(p=>p.id===`parallax.${key}`)).toMatchObject({min,max,step})
    expect(animationPresetsFor('fisheye').map(p=>p.id)).toEqual(['restrained','cinematic','asymmetric'])
    expect(animationPresetsFor('fisheye-visual')).toEqual([])
    expect(parametersFor('fisheye-visual').some(p=>p.id.startsWith('parallax.'))).toBe(false)
    const preset=animationPresetsFor('fisheye')[2]
    expect(applyParameters('fisheye',base,preset.values).parallaxOverrides?.horizontalCurvature)
      .toBe(parallaxPresets.asymmetric.horizontalCurvature)
    expect(()=>validateValues('fisheye-visual',preset.values)).toThrow()
  })
  it('derives all forty-nine Echoes controls, preserving old IDs, enums, boolean and bounded text',()=>{
    const controls=parametersFor('message-thread').filter(p=>p.id.startsWith('echoes.'))
    expect(controls).toHaveLength(49)
    expect(controls.map(p=>p.id)).toEqual(echoesControlSpecs.map(p=>`echoes.${p.id}`))
    expect(controls.filter(p=>p.kind==='number')).toHaveLength(43)
    expect(controls.filter(p=>p.kind==='choice')).toHaveLength(4)
    expect(controls.filter(p=>p.kind==='boolean')).toHaveLength(1)
    expect(controls.filter(p=>p.kind==='text')).toHaveLength(1)
    const values=validateValues('message-thread',{'echoes.arrivalOutlineEnabled':false,'echoes.timestampHeader':'Review'})
    expect(applyParameters('message-thread',base,values).echoes).toMatchObject({arrivalOutlineEnabled:false,timestampHeader:'Review'})
    expect(()=>validateValues('message-thread',{'echoes.timestampHeader':'x'.repeat(33)})).toThrow()
    expect(()=>validateValues('message-thread',{'echoes.timestampHeader':'bad\ntext'})).toThrow()
    expect(()=>validateValues('message-thread',{'echoes.arrivalOutlineEnabled':'false'})).toThrow()
  })
  it('retains real production defaults and resolves dependent profile values without mode coupling',()=>{
    expect(resolveEchoesParams()).toMatchObject({conversationPattern:'rapid-alternating',mapAttachments:'contextual',
      motionProfile:'Expressive',bubbleSaturation:1.24,bubbleBrightness:1,bubbleOpacity:.98,incomingDarkness:1.06})
    const values=editParameter('message-thread',{'echoes.conversationPattern':'grouped','echoes.mapAttachments':'off',
      'echoes.arrivalOutlineEnabled':false,'echoes.timestampMode':'custom','echoes.timestampHeader':'Header',
      'echoes.entryScaleFrom':.7},'echoes.motionProfile','Natural')
    const result=resolveEchoesParams(applyParameters('message-thread',base,values).echoes)
    expect(result).toMatchObject({motionProfile:'Natural',entryScaleFrom:.9,conversationPattern:'grouped',
      mapAttachments:'off',arrivalOutlineEnabled:false,timestampMode:'custom',timestampHeader:'Header'})
    expect(currentParameters('message-thread',base,{'echoes.motionProfile':'Natural'})
      .find(p=>p.id==='echoes.entryScaleFrom')?.currentValue).toBe(.9)
    expect(base.echoes).toBeUndefined()
  })
  it('keeps existing version-one presets valid and rejects cross-family IDs safely',()=>{
    const old=JSON.stringify({format:'eonara-motion',version:1,styleId:'codestyle',name:'Existing Syntax',
      values:{'entry.initialScale':.8,'syntax.forwardTravel':.9,'layout.fontWeight':550}})
    expect(parsePreset(old).values['entry.initialScale']).toBe(.8)
    expect(()=>validateValues('codestyle',{'echoes.conversationPattern':'grouped'})).toThrow()
    expect(()=>validateValues('message-thread',{'parallax.horizontalCurvature':.5})).toThrow()
    expect(validateValues('message-thread',{'echoes.wordRevealMs':999})).toEqual({'echoes.wordRevealMs':360})
  })
  it('maintains contrast after recovered grading, including the two-tinted-ink dead zone',()=>{
    for(const primary of ['#bbaacc','#e7c8af','#6688aa','#888888'])for(const brightness of [.7,1,1.35]){
      const palette=echoesColors({...base,primary,secondary:primary},
        resolveEchoesParams({bubbleBrightness:brightness}))
      expect(contrast(palette.outgoingInk,palette.outgoing)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(palette.incomingInk,palette.incoming)).toBeGreaterThanOrEqual(4.5)
    }
  })
})
