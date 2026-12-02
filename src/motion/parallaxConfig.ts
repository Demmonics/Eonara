import { defaultParallaxLensParams } from './heroGeometry'
import type { ParallaxOverrides } from './types'

/** Recovered playground identifiers/ranges; shared by that tool and the inspector. */
export const parallaxParamSpecs:readonly [keyof ParallaxOverrides,string,number,number,number][]=[
  ['horizontalCurvature','Horizontal curvature',0,1.2,.02],
  ['verticalCurvature','Vertical curvature',0,1.2,.02],
  ['focalExpansion','Focal expansion',0,.85,.02],
  ['peripheralCompression','Peripheral compression',0,.7,.02],
  ['slotSpacing','Vertical slot spacing',.75,1.35,.02],
  ['cameraTilt','Camera tilt',0,2,.05],
  ['lateralDisplacement','Lateral displacement',0,2.5,.05],
  ['typographyWeight','Typography weight',340,660,5],
  ['highlightCurvature','Highlight plate curvature',0,1.35,.02],
  ['highlightCornerRadius','Highlight corner radius',.02,.28,.005],
  ['transitionImpact','Transition impact',0,1.8,.05],
]
type PresetId='restrained'|'cinematic'|'asymmetric'
export const parallaxPresetLabels:Readonly<Record<PresetId,string>>={
  restrained:'Restrained',cinematic:'Strong cinematic',asymmetric:'Asymmetric',
}
export const parallaxPresets:Readonly<Record<PresetId,Required<ParallaxOverrides>&{preset:PresetId}>>={
  restrained:{preset:'restrained',horizontalCurvature:.36,verticalCurvature:.24,focalExpansion:.18,
    peripheralCompression:.14,slotSpacing:1,cameraTilt:.65,lateralDisplacement:.65,
    typographyWeight:445,highlightCurvature:1,highlightCornerRadius:.13,transitionImpact:.85},
  cinematic:{preset:'cinematic',horizontalCurvature:defaultParallaxLensParams.hCurve,
    verticalCurvature:defaultParallaxLensParams.vCurve,focalExpansion:defaultParallaxLensParams.focalExp,
    peripheralCompression:defaultParallaxLensParams.periphComp,slotSpacing:1,cameraTilt:1,lateralDisplacement:1,
    typographyWeight:465,highlightCurvature:1,highlightCornerRadius:.145,transitionImpact:1},
  asymmetric:{preset:'asymmetric',horizontalCurvature:.72,verticalCurvature:.50,focalExpansion:.42,
    peripheralCompression:.30,slotSpacing:1.04,cameraTilt:1.45,lateralDisplacement:1.65,
    typographyWeight:480,highlightCurvature:1,highlightCornerRadius:.175,transitionImpact:1.2},
}
