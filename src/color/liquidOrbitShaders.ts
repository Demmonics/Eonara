import { backgroundFragment } from './backgroundShaders';

// Reuse the established grading / optical grain functions without editing the
// legacy shader, including its seven mode branches. Unused functions compile out.
const helpers = backgroundFragment.slice(0, backgroundFragment.indexOf('  void main()'));
const finish = backgroundFragment.slice(backgroundFragment.indexOf('    float radial =')).replace(
  '    linear = clamp(linear, 0.0, 1.0);',
  `    // Orbit-only smooth shoulder: retain dark/mid artwork, asymptote at .18
    // linear luminance (white lyric contrast >= 4.56:1 with grain disabled).
    float orbitLum = dot(linear, lumWeights);
    if (orbitLum > .12) {
      float excess = orbitLum - .12;
      linear *= (.12 + .06 * excess / (.06 + excess)) / orbitLum;
    }
    linear = clamp(linear, 0.0, 1.0);`);
export const liquidOrbitFragment = /* glsl */ `${helpers}
  uniform sampler2D uOrbitOld, uOrbitNew;
  uniform float uOrbitMix, uOrbitAngle, uOrbitClock;
  uniform vec4 uOrbitGeometry; // scale, centerX, centerY, orbital
  uniform vec4 uOrbitFlow; // strength, frequency, radius, exposure

  vec2 mirrorArt(vec2 q) {
    return 1.0 - abs(mod(q, 2.0) - 1.0);
  }
  vec4 orbitSample(sampler2D image, vec2 q) {
    // Cached low-resolution blur already contains linear premultiplied RGBA.
    return texture2D(image, mirrorArt(q));
  }
  void main() {
    float ratio = uSize.x / uSize.y;
    vec2 p = (vUv * 2.0 - 1.0) * vec2(clamp(ratio, 0.67, 1.7), 1.0);
    float t = uOrbitClock;
    vec2 q = (vUv - uOrbitGeometry.yz) * uSize / length(uSize);
    float ca = cos(uOrbitAngle), sa = sin(uOrbitAngle);
    // Inverse UV rotation: a positive angle moves the displayed artwork clockwise.
    q = mat2(ca, sa, -sa, ca) * q / uOrbitGeometry.x;
    q += uOrbitGeometry.w * vec2(sin(t * .17), cos(t * .13) - 1.0);
    vec2 domain = q * uOrbitFlow.y;
    // Two nested, low-frequency continuous domains displace actual artwork,
    // not a palette mesh. The same mapping is used for both crossfade inputs.
    vec2 flow = vec2(valueNoise(domain + vec2(t * .10, 4.2)),
                     valueNoise(domain + vec2(7.4, -t * .08)));
    q += uOrbitFlow.x * vec2(
      sin(domain.y * 2.1 + flow.y * 2.2 + t * .16),
      cos(domain.x * 1.8 + flow.x * 2.0 - t * .13));
    q += .5;
    vec4 art;
    if (uOrbitMix > .9999) art = orbitSample(uOrbitNew, q);
    else if (uOrbitMix < .0001) art = orbitSample(uOrbitOld, q);
    else art = mix(orbitSample(uOrbitOld, q), orbitSample(uOrbitNew, q), uOrbitMix);
    vec3 color = mix(atmosphere(p, uTime), art.rgb / max(.0001, art.a) * exp2(uOrbitFlow.w), art.a);
    // Soft central lyric scrim, not a blanket black wash.
    color *= 1.0 - .16 * exp(-dot(p * vec2(.8, 1.3), p * vec2(.8, 1.3)));
${finish}`;
