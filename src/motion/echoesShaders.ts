/** Echoes-only shader variants. Legacy source remains byte-for-byte unchanged;
 * explicit anchors fail loudly in tests/build review if its contract changes.
 */
function replace(source: string, from: string, to: string) {
  if (!source.includes(from)) throw new Error(`Missing Echoes shader anchor: ${from}`)
  return source.replace(from,to)
}

const field = `
  uniform vec4 uVelocityGradient;
  vec2 shutterVelocity(vec2 uv) {
    return uVelUv + uVelocityGradient.xy*(uv.x-.5) + uVelocityGradient.zw*(uv.y-.5);
  }`

export function echoesShutterVertex(source: string) {
  let shader=replace(source,'varying vec2 vUv;','uniform vec4 uMotionBounds;\n  varying vec2 vUv;')
  shader=replace(shader,'vUv = uv;','vUv = (uv-.5)*uMotionBounds.xy+.5;')
  return shader
}

function affine(source: string) {
  let shader=replace(source,'varying vec2 vUv;',`${field}\n  varying vec2 vUv;`)
  shader=shader.replaceAll('length(uVelUv)','length(shutterVelocity(vUv))')
  shader=shader.replaceAll('uVelUv * t','shutterVelocity(vUv) * t')
  return shader
}

export function echoesGlyphShader(source: string) {
  let shader=affine(source)
  shader=replace(shader,'vec4 shapedWritingSample(vec2 uv) {',
    'vec4 shapedWritingSample(vec2 uv) {\n    if (uv.x<0. || uv.x>1. || uv.y<0. || uv.y>1.) return vec4(0.);')
  shader=replace(shader,'i < 11','i < 15')
  shader=replace(shader,'/ 10. - .5','/ 14. - .5')
  shader=replace(shader,'clamp(vUv + shutterVelocity(vUv) * t, vec2(0.), vec2(1.))',
    'vUv + shutterVelocity(vUv) * t')
  shader=replace(shader,'accum += shapedWritingSample(suv) * w;',
    'vec4 sampled=shapedWritingSample(suv); sampled.rgb*=sampled.a; accum+=sampled*w;')
  shader=replace(shader,'ink = mix(ink, accum / max(wSum, .001), clamp(velLen * 16., 0., 1.));',
    'accum.rgb *= wSum/max(accum.a,.00001); ink = accum/max(wSum,.001);')
  shader=replace(shader,'vec4 blur = mix(ring, mip, .45);',
    'vec4 blur = mix(ring, mip, .45);\n      if(vUv.x<0. || vUv.x>1. || vUv.y<0. || vUv.y>1.) blur.a=0.;')
  return shader
}

export function echoesCardShader(source: string) {
  let shader=affine(source)
  shader=replace(shader,'i < 7','i < 15')
  shader=replace(shader,'/ 6. - .5','/ 14. - .5')
  return shader
}
