import * as THREE from 'three'
import {
  cylindricalLensGLSL,
  cylindricalLensPoint,
  defaultParallaxLensParams,
  domeLensGLSL,
  domeLensPoint,
  lensPoint,
  lensScaleGLSL,
  parallaxLensGLSL,
  parallaxLensPoint,
  type LensField,
  type ParallaxLensParams,
} from './heroGeometry'
import { clamp } from './timeline'
import type { Run } from './text'
import { MAX_WRITING_CELLS } from './syntaxEntry'
import { echoesCardShader, echoesGlyphShader, echoesShutterVertex } from './echoesShaders'

const quadVertex = `
  uniform vec4 uLens;
  uniform vec4 uLensParams;
  uniform vec2 uLensOrigin;
  varying vec2 vUv;
  varying vec2 vScreen;
  void main() {
    vUv = uv;
    vec4 world = modelMatrix * vec4(position, 1.);
    if (uLens.z > 0.) {
      if (uLens.w >= 2.5) {
        ${parallaxLensGLSL}
      } else if (uLens.w >= 1.5) {
        ${domeLensGLSL}
      } else if (uLens.w > .5) {
        ${cylindricalLensGLSL}
      } else {
        vec2 p = (world.xy - uLensOrigin) / max(uLens.xy, vec2(1.));
        world.xy = uLensOrigin + (world.xy - uLensOrigin) * (${lensScaleGLSL});
      }
    }
    vScreen = world.xy;
    gl_Position = projectionMatrix * viewMatrix * world;
  }`

const glyphFragment = `
  uniform sampler2D uMap;
  uniform sampler2D uSdfMap;
  uniform vec3 uInk;
  uniform vec3 uAccent;
  uniform vec3 uInkEdge;
  uniform vec4 uInkParams;
  uniform vec2 uMark;
  uniform vec2 uClip;
  uniform vec2 uTexel;
  uniform vec2 uVelUv;
  uniform float uOpacity;
  uniform float uReveal;
  uniform float uSoftness;
  uniform vec4 uWriting[${MAX_WRITING_CELLS}]; // source UV bounds, scale, opacity
  uniform vec4 uWritingEntry[${MAX_WRITING_CELLS}]; // UV displacement, optical softness, pivot Y
  uniform int uWritingCount;
  varying vec2 vUv;
  varying vec2 vScreen;
  float inkHash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }
  float inkNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = inkHash(i);
    float b = inkHash(i + vec2(1.0, 0.0));
    float c = inkHash(i + vec2(0.0, 1.0));
    float d = inkHash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }
  float inkFbm(vec2 p) {
    return 0.65 * inkNoise(p) + 0.35 * inkNoise(p * 2.13 + vec2(5.2, 1.3));
  }
  vec4 shapedWritingSample(vec2 uv) {
    if (uWritingCount == 0) return texture2D(uMap, uv);
    vec4 base = texture2D(uMap,uv);
    base.a *= 1.-step(uReveal,uv.x);
    for (int i=0; i<${MAX_WRITING_CELLS}; i++) {
      if (i >= uWritingCount) break;
      vec4 cell = uWriting[i];
      base.a *= 1.-step(cell.x,uv.x)*(1.-step(cell.y,uv.x));
    }
    vec4 accum = vec4(base.rgb*base.a,base.a);
    for (int i=0; i<${MAX_WRITING_CELLS}; i++) {
      if (i >= uWritingCount) break;
      vec4 cell = uWriting[i];
      vec4 entry = uWritingEntry[i];
      vec2 pivot = vec2((cell.x+cell.y)*.5,entry.w);
      vec2 q = pivot + (uv-pivot-entry.xy)/max(.6,cell.z);
      if (q.x >= cell.x && q.x < cell.y && q.y>=0. && q.y<=1.) {
        float coverage = step(cell.x,q.x)*(1.-step(cell.y,q.x));
        vec2 lo = vec2(cell.x,0.), hi = vec2(cell.y,1.);
        vec4 tex = texture2D(uMap,clamp(q,lo,hi));
        float soft = entry.z;
        if (soft > .01) {
          vec2 off = uTexel*soft;
          tex = texture2D(uMap,clamp(q,lo,hi),min(2.,soft*.35))*.4 + .15*(
            texture2D(uMap,clamp(q+vec2(off.x,0.),lo,hi),soft*.15)+
            texture2D(uMap,clamp(q-vec2(off.x,0.),lo,hi),soft*.15)+
            texture2D(uMap,clamp(q+vec2(0.,off.y),lo,hi),soft*.15)+
            texture2D(uMap,clamp(q-vec2(0.,off.y),lo,hi),soft*.15));
        }
        tex.a *= coverage*cell.w*(1.-step(uReveal,q.x));
        accum += vec4(tex.rgb*tex.a,tex.a);
      }
    }
    return vec4(accum.rgb/max(.00001,accum.a),min(1.,accum.a));
  }
  void main() {
    vec4 ink = shapedWritingSample(vUv);
    float velLen = length(uVelUv);
    if (velLen > .0008) {
      vec4 accum = vec4(0.);
      float wSum = 0.;
      for (int i = 0; i < 11; i++) {
        float t = float(i) / 10. - .5;
        float w = 1. - abs(t) * 1.15;
        vec2 suv = clamp(vUv + uVelUv * t, vec2(0.), vec2(1.));
        accum += shapedWritingSample(suv) * w;
        wSum += w;
      }
      ink = mix(ink, accum / max(wSum, .001), clamp(velLen * 16., 0., 1.));
    }
    if (uSoftness > .01) {
      float lodBias = clamp(uSoftness * 2.8, 0., 3.2);
      vec4 mip = texture2D(uMap, vUv, lodBias);
      vec2 off = uTexel * (uSoftness * 4.8);
      vec4 ring = (
        texture2D(uMap, clamp(vUv + vec2(off.x, 0.), 0., 1.), lodBias * .55) +
        texture2D(uMap, clamp(vUv - vec2(off.x, 0.), 0., 1.), lodBias * .55) +
        texture2D(uMap, clamp(vUv + vec2(0., off.y), 0., 1.), lodBias * .55) +
        texture2D(uMap, clamp(vUv - vec2(0., off.y), 0., 1.), lodBias * .55)
      ) * .13 + (
        texture2D(uMap, clamp(vUv + vec2(off.x, off.y) * .85, 0., 1.), lodBias * .7) +
        texture2D(uMap, clamp(vUv + vec2(-off.x, off.y) * .85, 0., 1.), lodBias * .7) +
        texture2D(uMap, clamp(vUv + vec2(off.x, -off.y) * .85, 0., 1.), lodBias * .7) +
        texture2D(uMap, clamp(vUv + vec2(-off.x, -off.y) * .85, 0., 1.), lodBias * .7)
      ) * .12;
      vec4 blur = mix(ring, mip, .45);
      ink = mix(ink, blur, clamp(uSoftness, 0., 1.));
    }
    float selectInk = step(uMark.x, vUv.x)*(1.-step(uMark.y, vUv.x));
    float ch = max(ink.r,max(ink.g,ink.b))-min(ink.r,min(ink.g,ink.b));
    vec3 color = mix(ink.rgb * mix(uInk, uAccent, selectInk), ink.rgb, smoothstep(.06,.24,ch));
    float alpha = uOpacity * ink.a;
    if (uInkParams.w > 0.5) {
      float age = clamp(uInkParams.x, 0.0, 1.0);
      float bleed = uInkParams.y;
      float wetRim = uInkParams.z;
      float sdNorm = texture2D(uSdfMap, vUv).r * 2.0 - 1.0;
      float nFiber = inkFbm(vScreen * 0.19 + vUv * 15.0);
      float nCap = inkNoise(vScreen * 0.055 + vec2(3.7, 9.1));
      float wetEnv = sin(min(1.0, age * 1.15) * 3.14159) * (1.0 - 0.55 * age);
      float radius = mix(-0.46, 0.015, smoothstep(0.0, 0.52, age)) + wetEnv * 0.22 * bleed;
      float wetFade = 1.0 - 0.76 * smoothstep(0.30, 1.0, age);
      float tendril = bleed * wetFade * (0.34 * (nFiber - 0.46) + 0.44 * max(0.0, nCap - 0.30));
      float dEff = sdNorm - radius - tendril;
      float feather = mix(0.14, 0.036, smoothstep(0.05, 0.85, age));
      float sdfCov = 1.0 - smoothstep(-feather, feather, dEff);
      float outerWash = exp(-max(0.0, dEff) * 7.2) * (0.55 + 0.45 * nFiber) * wetEnv * min(1.0, bleed) * 0.42;
      float rimBand = exp(-68.0 * dEff * dEff) * (0.45 + 0.55 * nFiber);
      float rim = clamp(rimBand * smoothstep(0.01, 0.18, age) * (1.0 - 0.35 * age) * wetRim, 0.0, 1.0);
      vec3 pigment = mix(uInk, uAccent, selectInk);
      vec3 basePigment = mix(pigment, ink.rgb / max(ink.a, 0.001), smoothstep(0.06, 0.24, ch) * step(0.02, ink.a));
      color = mix(basePigment, uInkEdge, clamp(rim * 0.88 + outerWash * 0.65, 0.0, 1.0));
      float settled = smoothstep(0.58, 1.0, age);
      float fiberMod = mix(1.0, 0.89 + 0.11 * nFiber, clamp(bleed * 1.4, 0.0, 1.0));
      float wetCov = max(sdfCov, outerWash);
      alpha = uOpacity * clamp(mix(wetCov, max(wetCov * 0.35, ink.a) * fiberMod, settled), 0.0, 1.0);
    }
    alpha *= smoothstep(uClip.x, uClip.x+10., vScreen.y) * (1.-smoothstep(uClip.y-10.,uClip.y,vScreen.y));
    if (uReveal < 1. && uWritingCount == 0) {
      if (uReveal >= 0.) alpha *= 1.-step(uReveal, vUv.x);
      else alpha *= step(-uReveal, vUv.x);
    }
    gl_FragColor = vec4(color, alpha);
    #include <colorspace_fragment>
  }`

const iconFragment = `
  uniform sampler2D uIconMap;
  uniform vec3 uInk;
  uniform vec2 uClip;
  uniform vec2 uTexel;
  uniform vec2 uVelUv;
  uniform float uOpacity;
  uniform float uSoftness;
  uniform float uColored;
  varying vec2 vUv;
  varying vec2 vScreen;
  void main() {
    vec4 tex = texture2D(uIconMap, vUv);
    float velLen = length(uVelUv);
    if (velLen > .0008) {
      vec4 accum = vec4(0.);
      float wSum = 0.;
      for (int i = 0; i < 11; i++) {
        float t = float(i) / 10. - .5;
        float w = 1. - abs(t) * 1.15;
        vec2 suv = clamp(vUv + uVelUv * t, vec2(0.), vec2(1.));
        accum += texture2D(uIconMap, suv) * w;
        wSum += w;
      }
      tex = mix(tex, accum / max(wSum, .001), clamp(velLen * 16., 0., 1.));
    }
    if (uSoftness > .01) {
      float lodBias = clamp(uSoftness * 2.4, 0., 2.8);
      vec4 mip = texture2D(uIconMap, vUv, lodBias);
      vec2 off = uTexel * (uSoftness * 3.8);
      vec4 ring = (
        texture2D(uIconMap, clamp(vUv + vec2(off.x, 0.), 0., 1.), lodBias * .5) +
        texture2D(uIconMap, clamp(vUv - vec2(off.x, 0.), 0., 1.), lodBias * .5) +
        texture2D(uIconMap, clamp(vUv + vec2(0., off.y), 0., 1.), lodBias * .5) +
        texture2D(uIconMap, clamp(vUv - vec2(0., off.y), 0., 1.), lodBias * .5)
      ) * .25;
      tex = mix(tex, mix(ring, mip, .5), clamp(uSoftness, 0., 1.));
    }
    float ch = max(tex.r, max(tex.g, tex.b)) - min(tex.r, min(tex.g, tex.b));
    vec3 tinted = mix(tex.rgb * uInk, tex.rgb, smoothstep(.06, .24, ch));
    vec3 color = mix(tinted, tex.rgb, uColored);
    float alpha = uOpacity * tex.a;
    alpha *= smoothstep(uClip.x, uClip.x+10., vScreen.y) * (1.-smoothstep(uClip.y-10.,uClip.y,vScreen.y));
    gl_FragColor = vec4(color, alpha);
    #include <colorspace_fragment>
  }`

const cardFragment = `
  uniform vec3 uInk;
  uniform vec3 uAccent;
  uniform vec4 uCard;
  uniform vec3 uCardExtra;
  uniform vec4 uContour;
  uniform vec2 uContourBody;
  uniform vec2 uSize;
  uniform vec2 uVelUv;
  uniform vec2 uClip;
  uniform float uOpacity;
  uniform float uGlow;
  varying vec2 vUv;
  varying vec2 vScreen;
  float evalSdf(vec2 uv, float radius) {
    if (uCardExtra.z > .5) {
      vec2 q = abs((uv-.5)*2.);
      return (sqrt(q.x)+sqrt(q.y)-1.) * min(uSize.x,uSize.y) * .35;
    }
    if (abs(uCardExtra.x) > .5) {
      vec2 q = vec2(uCardExtra.x > 0. ? uv.x : 1. - uv.x, uv.y);
      float dOuter = length(q - vec2(-.04, .92)) - 1.21;
      float dCut = length(q - vec2(.98, .82)) - .63;
      float floorY = .12 + .09 * pow(clamp(1. - q.x, 0., 1.), 1.5);
      float dFloor = floorY - q.y;
      float dRoot = .04 - q.x;
      float h1 = max(.045 - abs(dOuter + dCut), 0.) / .045;
      float cres = max(dOuter, -dCut) + h1 * h1 * .045 * .25;
      float h2 = max(.07 - abs(cres - dFloor), 0.) / .07;
      float normSdf = max(max(cres, dFloor) + h2 * h2 * .07 * .25, dRoot);
      return normSdf * min(uSize.x, uSize.y);
    }
    vec2 bodySize = uContour.x == 0. ? uSize : uContourBody;
    vec2 pos = (uv - .5) * uSize;
    vec2 p = abs(pos) - (.5 * bodySize - radius - 1.2);
    float body = length(max(p, 0.)) + min(max(p.x, p.y), 0.) - radius;
    if (abs(uContour.x) > .5) {
      vec2 tailSize = uContour.yz + 3.;
      vec2 center = vec2(uContour.x * (bodySize.x*.5 - min(radius*.38,uContour.y*.42)),
        -bodySize.y*.5 + uContour.z*.24);
      vec2 q = (pos-center)/tailSize + .5;
      q.x = uContour.x > 0. ? q.x : 1.-q.x;
      float outer = length(q-vec2(-.04,.92))-1.21;
      float cut = length(q-vec2(.98,.82))-.63;
      float floorY = .12+.09*pow(clamp(1.-q.x,0.,1.),1.5);
      float h1 = max(.045-abs(outer+cut),0.)/.045;
      float cres = max(outer,-cut)+h1*h1*.045*.25;
      float h2 = max(.07-abs(cres-(floorY-q.y)),0.)/.07;
      float tail = max(max(cres,floorY-q.y)+h2*h2*.07*.25,.04-q.x)*min(tailSize.x,tailSize.y);
      vec2 box = abs(pos-center)-tailSize*.5;
      tail = max(tail,max(box.x,box.y));
      return min(body,tail)-uContour.w;
    }
    return body;
  }
  void main() {
    float radius = min(uCard.x, .5 * min(uSize.x, uSize.y));
    float sdf = evalSdf(vUv, radius);
    float aa = clamp(fwidth(sdf), .55, 1.4) + uCardExtra.y * 5.2 * abs(vUv.y - .5) + uGlow * .55;
    float velLen = length(uVelUv);
    float shape;
    float edge;
    if (velLen > .001) {
      float accShape = 0.;
      float accEdge = 0.;
      float wSum = 0.;
      for (int i = 0; i < 7; i++) {
        float t = float(i) / 6. - .5;
        float w = 1. - abs(t) * 1.1;
        float sd = evalSdf(vUv + uVelUv * t, radius);
        float sh = 1. - smoothstep(-aa, aa, sd);
        float ed = sh - (1. - smoothstep(-uCard.y - aa, -uCard.y + aa, sd)) * sh;
        accShape += sh * w;
        accEdge += ed * w;
        wSum += w;
      }
      shape = accShape / max(wSum, .001);
      edge = accEdge / max(wSum, .001);
    } else {
      shape = 1. - smoothstep(-aa, aa, sdf);
      edge = (1. - smoothstep(-uCard.y - aa, -uCard.y + aa, sdf)) * shape;
      edge = shape - edge;
    }
    float halo = uGlow > .01 ? exp(-max(0., sdf) * 1.1) * (1. - shape) * uGlow * .48 : 0.;
    float centerGlow = uGlow > .01 ? exp(-length((vUv - .5) * vec2(1.4, .95)) * 2.2) * shape * uGlow * .36 : 0.;
    vec3 color = mix(uInk, uAccent, clamp((vUv.y * .62 + (1. - vUv.x) * .20) * uCard.w + edge * .42 + centerGlow, 0., 1.));
    float alpha = uOpacity * max(max(shape * uCard.z, edge), halo);
    alpha *= smoothstep(uClip.x, uClip.x + 10., vScreen.y) * (1. - smoothstep(uClip.y - 10., uClip.y, vScreen.y));
    gl_FragColor = vec4(color, alpha);
    #include <colorspace_fragment>
  }`

const echoesVertex = echoesShutterVertex(quadVertex)
const echoesGlyph = echoesGlyphShader(glyphFragment)
const echoesCard = echoesCardShader(cardFragment)

const bookVertex = `
  uniform vec2 uBookSize;
  uniform vec4 uBookShape;
  uniform vec4 uBookCurl;
  varying vec2 vUv;
  varying vec2 vScreen;
  varying vec3 vNormal;
  void main() {
    vUv = uv;
    vec3 pos = position;
    vec3 nLocal = vec3(0.0, 0.0, 1.0);
    float gutterH = uBookShape.x;
    float archH = uBookShape.y;
    if (uBookShape.z < 0.5) {
      float u = clamp(position.x * 2.0, -1.0, 1.0);
      float uAbs = abs(u);
      float zLocal = -gutterH * exp(-14.0 * u * u) + archH * sin(3.14159265 * uAbs);
      float sgn = u * inversesqrt(u * u + 0.00018);
      float dz_du = 28.0 * gutterH * u * exp(-14.0 * u * u) + archH * 3.14159265 * cos(3.14159265 * uAbs) * sgn;
      float dz_dx = dz_du / max(1.0, uBookSize.x * 0.5);
      pos.z = zLocal;
      nLocal = vec3(-dz_dx / max(1.0, uBookSize.x), 0.0, 1.0);
    } else {
      float pageW = max(1.0, uBookSize.x);
      float sNorm = clamp(uv.x, 0.0, 1.0);
      float s = sNorm * pageW;
      float p = clamp(uBookCurl.x, 0.0, 1.0);
      float flipDir = uBookCurl.y >= 0.0 ? 1.0 : -1.0;
      float vSigned = uv.y - 0.5;
      float sinP = sin(3.14159265 * p);
      float theta0 = p * 3.14159265 + 0.16 * sinP * vSigned;
      float bend = -0.68 * sinP;
      float phi = theta0 + bend * sNorm;
      float xPx;
      float zPx;
      if (abs(bend) < 0.001) {
        xPx = s * cos(theta0);
        zPx = s * sin(theta0);
      } else {
        float kappa = bend / pageW;
        xPx = (sin(phi) - sin(theta0)) / kappa;
        zPx = (cos(theta0) - cos(phi)) / kappa;
      }
      float restArch = archH * sin(3.14159265 * sNorm) * (1.0 - sinP);
      float spineDepth = (-gutterH * (1.0 - sNorm)) * (1.0 - sinP);
      pos.x = (flipDir * xPx) / pageW;
      pos.z = spineDepth + restArch + zPx + 3.0;
      nLocal = vec3(-flipDir * sin(phi) / pageW, 0.0, cos(phi));
    }
    vec4 world = modelMatrix * vec4(pos, 1.0);
    vScreen = world.xy;
    vNormal = normalize((modelMatrix * vec4(nLocal, 0.0)).xyz);
    gl_Position = projectionMatrix * viewMatrix * world;
  }`

const bookFragment = `
  uniform vec3 uInk;
  uniform vec3 uAccent;
  uniform vec2 uBookSize;
  uniform vec4 uBookShape;
  uniform vec4 uBookCurl;
  uniform vec2 uClip;
  uniform float uOpacity;
  varying vec2 vUv;
  varying vec2 vScreen;
  varying vec3 vNormal;
  float bHash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }
  float bNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(bHash(i), bHash(i + vec2(1.0, 0.0)), u.x),
      mix(bHash(i + vec2(0.0, 1.0)), bHash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }
  float bFbm(vec2 p) {
    return 0.54 * bNoise(p) + 0.30 * bNoise(p * 2.17 + vec2(4.1, 1.7)) + 0.16 * bNoise(p * 4.71 + vec2(9.3, 3.2));
  }
  void main() {
    vec3 N = normalize(vNormal);
    if (!gl_FrontFacing) N = -N;
    vec3 L = normalize(vec3(0.38, 0.52, 0.76));
    vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
    float ndl = max(0.0, dot(N, L));
    float spec = pow(max(0.0, dot(N, H)), 18.0) * 0.06;
    float tooth = bFbm(vUv * vec2(84.0, 56.0));
    float fineTooth = bNoise(vUv * vec2(210.0, 140.0));
    float grain = (tooth - 0.5) * 0.045 + (fineTooth - 0.5) * 0.022;
    float isOverlay = step(0.5, uBookShape.w);

    if (isOverlay > 0.5) {
      float dx = abs(vUv.x - 0.5) * 2.0;
      float dy = abs(vUv.y - 0.5) * 2.0;
      float maskX = 1.0 - smoothstep(0.76, 1.0, dx);
      float maskY = 1.0 - smoothstep(0.72, 1.0, dy);
      float vignette = maskX * maskY;
      float spineRule = exp(-abs(vUv.x - 0.5) * 90.0) * maskY * 0.28;
      vec3 baseDark = mix(vec3(0.08, 0.065, 0.06), uInk * 0.16, 0.35) + grain * 0.25;
      vec3 col = mix(baseDark, uAccent, spineRule * 0.65);
      float a = uOpacity * vignette * (uBookShape.z < 0.5 ? 0.68 : 0.78);
      a *= smoothstep(uClip.x, uClip.x + 10.0, vScreen.y) * (1.0 - smoothstep(uClip.y - 10.0, uClip.y, vScreen.y));
      gl_FragColor = vec4(col, a);
      #include <colorspace_fragment>
      return;
    }

    vec3 warmKey = vec3(0.945, 0.914, 0.855);
    vec3 coolShadow = vec3(0.790, 0.728, 0.642);
    float lightMix = clamp(0.32 + 0.68 * ndl, 0.0, 1.0);
    vec3 paperColor = mix(coolShadow, warmKey, lightMix) + grain + spec;

    if (uBookShape.z < 0.5) {
      float u = (vUv.x - 0.5) * 2.0;
      float v = (vUv.y - 0.5) * 2.0;
      float uAbs = abs(u);
      float vAbs = abs(v);

      float isCover = max(step(0.955, uAbs), step(0.942, vAbs));
      float isPageDeckle = (1.0 - isCover) * step(0.918, uAbs) * (1.0 - step(0.942, vAbs));
      float gutterAo = 1.0 - 0.36 * exp(-18.0 * uAbs);
      float creaseLine = exp(-abs(u) * 190.0);

      float inWritingBox = step(0.11, uAbs) * (1.0 - step(0.86, uAbs)) * (1.0 - step(0.74, vAbs));
      float rowPhase = fract(vUv.y * 11.0);
      float ruled = inWritingBox * (1.0 - smoothstep(0.0, 0.06, min(rowPhase, 1.0 - rowPhase))) * 0.055;
      float marginRule = (exp(-abs(uAbs - 0.14) * 240.0) + exp(-abs(vAbs - 0.74) * 180.0) * (1.0 - step(0.88, uAbs))) * 0.08;

      vec3 spreadPaper = paperColor * gutterAo;
      spreadPaper = mix(spreadPaper, vec3(0.38, 0.31, 0.25), creaseLine * 0.42 + ruled + marginRule);

      float leafStripe = sin(uAbs * 950.0) * 0.06;
      spreadPaper = mix(spreadPaper, coolShadow * (0.90 + leafStripe), isPageDeckle);

      vec3 leatherBase = mix(vec3(0.21, 0.12, 0.08), uInk * 0.18 + uAccent * 0.24, 0.35) * (0.78 + 0.22 * ndl + grain * 0.5);
      float goldFillet = smoothstep(0.008, 0.0, abs(max(uAbs / 0.955, vAbs / 0.942) - 0.992)) * 0.48;
      leatherBase = mix(leatherBase, mix(vec3(0.86, 0.68, 0.38), uAccent, 0.4), goldFillet);
      vec3 finalCol = mix(spreadPaper, leatherBase, isCover);

      if (uBookCurl.z > 0.5) {
        float rx = abs(u - 0.028);
        float ribbonW = 0.015;
        float notchY = 0.16 + rx * 1.4;
        float inRibbon = (1.0 - smoothstep(ribbonW - 0.003, ribbonW, rx)) * step(notchY, vUv.y) * (1.0 - step(0.96, vUv.y));
        vec3 ribbonCol = mix(vec3(0.54, 0.12, 0.13), uAccent * 0.42, 0.26) * (0.82 + 0.18 * ndl);
        finalCol = mix(finalCol, ribbonCol, inRibbon * 0.92);
      }

      float pTurn = clamp(uBookCurl.x, 0.0, 1.0);
      if (pTurn > 0.01 && pTurn < 0.99) {
        float flipDir = uBookCurl.y >= 0.0 ? 1.0 : -1.0;
        float shadCenter = flipDir * cos(pTurn * 3.14159265) * 0.46;
        float shad = sin(pTurn * 3.14159265) * exp(-pow((u - shadCenter) / 0.36, 2.0)) * 0.32;
        finalCol *= (1.0 - shad * (1.0 - isCover));
      }

      float edgeAA = (1.0 - smoothstep(0.990, 1.0, uAbs)) * (1.0 - smoothstep(0.988, 1.0, vAbs));
      float alpha = uOpacity * edgeAA;
      alpha *= smoothstep(uClip.x, uClip.x + 10.0, vScreen.y) * (1.0 - smoothstep(uClip.y - 10.0, uClip.y, vScreen.y));
      gl_FragColor = vec4(finalCol, alpha);
      #include <colorspace_fragment>
      return;
    }

    float spineAo = 1.0 - 0.28 * exp(-10.0 * clamp(vUv.x, 0.0, 1.0));
    vec3 sheetCol = paperColor * spineAo;
    float marginMask = step(0.14, vUv.x) * (1.0 - step(0.84, vUv.x)) * step(0.18, vUv.y) * (1.0 - step(0.82, vUv.y));
    float lineBand = smoothstep(0.32, 0.68, sin(vUv.y * 56.0));
    float inkNoise = bNoise(vec2(floor(vUv.y * 18.0) * 7.3 + vUv.x * 16.0, 2.1));
    float fauxInk = marginMask * lineBand * step(0.36, inkNoise) * (gl_FrontFacing ? 0.16 : 0.09);
    sheetCol = mix(sheetCol, vec3(0.24, 0.20, 0.17), fauxInk);
    float sheetAlpha = uOpacity * (1.0 - smoothstep(0.985, 1.0, vUv.x)) * (1.0 - smoothstep(0.985, 1.0, abs(vUv.y - 0.5) * 2.0));
    sheetAlpha *= smoothstep(uClip.x, uClip.x + 10.0, vScreen.y) * (1.0 - smoothstep(uClip.y - 10.0, uClip.y, vScreen.y));
    gl_FragColor = vec4(sheetCol, sheetAlpha);
    #include <colorspace_fragment>
  }`

const strokeVertex = `
  varying vec2 vScreen;
  varying float vAcross;
  varying float vFeatherStart;
  void main() {
    vAcross = uv.x;
    vFeatherStart = uv.y > .01 ? uv.y : .42;
    vec4 world = modelMatrix * vec4(position,1.);
    vScreen = world.xy;
    gl_Position = projectionMatrix * viewMatrix * world;
  }`
const strokeFragment = `
  uniform vec3 uInk;
  uniform float uOpacity;
  uniform vec2 uClip;
  varying vec2 vScreen;
  varying float vAcross;
  varying float vFeatherStart;
  void main() {
    float alpha = (1.-smoothstep(vFeatherStart,1.,abs(vAcross)))*uOpacity;
    alpha *= smoothstep(uClip.x,uClip.x+10.,vScreen.y)*(1.-smoothstep(uClip.y-10.,uClip.y,vScreen.y));
    gl_FragColor = vec4(uInk, alpha);
    #include <colorspace_fragment>
  }`

type Uniforms = Record<string, THREE.IUniform>
type Mesh = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>

export interface Paint {
  opacity?: number
  z?: number
  scale?: number
  scaleX?: number
  scaleY?: number
  angle?: number
  rotX?: number
  rotY?: number
  clip?: readonly [number, number]
}
export interface GlyphPaint extends Paint {
  /** Echoes local word scale velocity integrated across its shutter. */
  blurGrowth?: number
  /** Syntax-only sampling of one intact shaped atlas; never separate glyph textures. */
  writing?: readonly { from: number; to: number; scale: number; opacity: number; softness: number; x?: number; y?: number; pivotY?: number }[]
  accent?: THREE.ColorRepresentation
  mark?: readonly [number, number]
  reveal?: number
  softness?: number
  blurY?: number
  /** Directional motion blur streak vector [dxPx, dyPx] in world pixels. */
  blur?: readonly [number, number]
  lens?: LensField
  lensMode?: 'radial' | 'cylinder' | 'dome' | 'parallax'
  lensParams?: ParallaxLensParams
  colored?: boolean
  inkBleed?: {
    sdfMap: THREE.Texture
    age: number
    bleed: number
    wetRim: number
    edgeColor?: THREE.ColorRepresentation
  }
}
export interface CardPaint extends GlyphPaint {
  /** Echoes completion-only union of body and its owned crescent tail. */
  contour?: readonly [side: number, tailWidth: number, tailHeight: number, expansion: number, bodyWidth: number, bodyHeight: number]
  radius?: number
  border?: number
  fill?: number
  sheen?: number
  tail?: -1 | 0 | 1
  glint?: boolean
  glow?: number
}
export interface BookPagePaint extends Paint {
  accent?: THREE.ColorRepresentation
  gutterDepth?: number
  archHeight?: number
  mode?: 'spread' | 'curl'
  overlay?: boolean
  curlProgress?: number
  flipDir?: 1 | -1
  ribbon?: boolean
}
export type Point = readonly [number, number]

export interface CompositionPose {
  readonly x: number
  readonly y: number
  readonly scale: number
  readonly angle: number
}

export interface NormalizedBox {
  nx: number
  ny: number
  nw: number
  nh: number
  cx: number
  cy: number
  pxWidth: number
  pxHeight: number
}

export interface InspectedGlyph extends NormalizedBox {
  shutter?: ShutterInspection
  text?: string
  renderOrder: number
  opacity: number
  inkColor: string
  accentColor: string
  mark: readonly [number, number]
  reveal: number
  softness: number
  warped: boolean
  inkBox: NormalizedBox
}

export interface InspectedCard extends NormalizedBox {
  shutter?: ShutterInspection
  renderOrder: number
  opacity: number
  fillColor: string
  accentColor: string
  radius: number
  fill: number
  border: number
  warped: boolean
}

interface ShutterInspection {
  center: readonly [number,number]
  gradient: readonly number[]
  padding: readonly [number,number]
  angle: number
}

export interface InspectedIcon extends NormalizedBox {
  id: string
  renderOrder: number
  opacity: number
  colored: boolean
  warped: boolean
  z: number
  angle: number
}

export interface PainterInspection {
  rootPosition: readonly [number, number, number]
  rootRotation: readonly [number, number, number]
  glyphs: InspectedGlyph[]
  cards: InspectedCard[]
  icons: InspectedIcon[]
  surfaces: (NormalizedBox & {
    opacity: number; angle: number; radius: number
    camera: readonly number[]; journey: readonly number[]
  })[]
  strokeCount: number
}

function material(vertexShader: string, fragmentShader: string, uniforms: Uniforms) {
  return new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, transparent: true, depthWrite: false, depthTest: false, toneMapped: false })
}

function makeUniforms(): Uniforms {
  return {
    uInk: { value: new THREE.Color() }, uAccent: { value: new THREE.Color() },
    uClip: { value: new THREE.Vector2() }, uOpacity: { value: 1 },
    uLens: { value: new THREE.Vector4() },
    uLensParams: {
      value: new THREE.Vector4(
        defaultParallaxLensParams.hCurve,
        defaultParallaxLensParams.vCurve,
        defaultParallaxLensParams.focalExp,
        defaultParallaxLensParams.periphComp,
      ),
    },
    uLensOrigin: { value: new THREE.Vector2() },
    uVelocityGradient: { value: new THREE.Vector4() },
    uMotionBounds: { value: new THREE.Vector4(1,1,0,0) },
  }
}

function computeVelUv(p: GlyphPaint, w: number, h: number): [number, number] {
  const scale = p.scale ?? 1
  const sx = Math.max(1, w * (p.scaleX ?? scale))
  const sy = Math.max(1, h * (p.scaleY ?? scale))
  if (p.blur) {
    return [
      clamp(p.blur[0] / sx, -.45, .45),
      clamp(p.blur[1] / sy, -.45, .45),
    ]
  }
  const by = clamp(p.blurY ?? 0)
  return by > .005 ? [0, clamp(by * .14, -.35, .35)] : [0, 0]
}

export const MAX_ICON_TEXTURES = 128

/** Pooled GPU primitives. Paint order is explicit; depth still affects perspective. */
export class Painter {
  readonly root = new THREE.Group()
  private quad = new THREE.PlaneGeometry(1, 1)
  private mesh = new THREE.PlaneGeometry(1, 1, 48, 16)
  private parallaxMesh = new THREE.PlaneGeometry(1, 1, 64, 24)
  private sheetGeo = new THREE.PlaneGeometry(1, 1, 48, 24)
  private glyphs: Mesh[] = []
  private glyphRuns: Run[] = []
  private cards: Mesh[] = []
  private icons: Mesh[] = []
  private iconMeta: { id: string; colored: boolean }[] = []
  private strokes: Mesh[] = []
  private surfaces: Mesh[] = []
  private bookSheets: Mesh[] = []
  private textures = new Map<string, THREE.Texture>()
  private dummySdf: THREE.DataTexture = (() => {
    const tex = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType)
    tex.needsUpdate = true
    return tex
  })()
  private g = 0
  private c = 0
  private ic = 0
  private s = 0
  private order = 0
  private emitted: Mesh[] = []
  private echoMaterials = new Map<Mesh,{base: THREE.ShaderMaterial; echo: THREE.ShaderMaterial}>()
  private surfaceCount = 0
  private bookSheetCount = 0

  constructor() { this.root.name = 'Lyric motion content' }

  begin() {
    this.g = this.c = this.ic = this.s = this.order = this.surfaceCount = this.bookSheetCount = 0
    this.emitted.length = 0
  }

  /** Optional pooled-geometry composition. No new groups, textures or contexts.
   * Draw in stable local layout; transform all emitted parts exactly once.
   * Samples are one media millisecond apart, never previous rendered frames.
   */
  compose(pivotX: number, pivotY: number, pose: CompositionPose, before: CompositionPose,
    after: CompositionPose, shutter: number, draw: () => void) {
    const start = this.emitted.length
    draw()
    const end = this.emitted.length
    let maxBlurX = 0, maxBlurY = 0
    for (let index=start; index<end; index++) {
      const mesh = this.emitted[index]
      const lx = mesh.position.x - pivotX, ly = mesh.position.y - pivotY
      const project = (p: CompositionPose): Point => [
        p.x + p.scale * (lx * Math.cos(p.angle) - ly * Math.sin(p.angle)),
        p.y + p.scale * (lx * Math.sin(p.angle) + ly * Math.cos(p.angle)),
      ]
      const [x, y] = project(pose)
      const [bx, by] = project(before), [ax, ay] = project(after)
      mesh.position.x = x
      mesh.position.y = y
      mesh.scale.x *= pose.scale
      mesh.scale.y *= pose.scale
      mesh.rotation.z += pose.angle
      const u = mesh.material.uniforms
      if (shutter > 0) {
        const dx = (ax - bx) * shutter * .5, dy = (ay - by) * shutter * .5
        const c = Math.cos(mesh.rotation.z), s = Math.sin(mesh.rotation.z)
        if (u.uVelUv) {
          const w = Math.max(.1,mesh.scale.x), h = Math.max(.1,mesh.scale.y)
          const velocity = u.uVelUv.value as THREE.Vector2
          velocity.x += (dx*c+dy*s)/w
          velocity.y += (-dx*s+dy*c)/h
          // Affine screen-space velocity field, not an arbitrary diagonal blur:
          // scale moves opposite edges in opposite directions; roll is tangential.
          const growth = (after.scale-before.scale)*.5/Math.max(.15,pose.scale)*shutter
          const roll = (after.angle-before.angle)*.5*shutter
          const gradient = u.uVelocityGradient.value as THREE.Vector4
          gradient.x += growth
          gradient.y += roll*w/h
          gradient.z -= roll*h/w
          gradient.w += growth
          let extentX = (Math.abs(velocity.x)+.5*(Math.abs(gradient.x)+Math.abs(gradient.z)))*w
          let extentY = (Math.abs(velocity.y)+.5*(Math.abs(gradient.y)+Math.abs(gradient.w)))*h
          const limit = Math.min(1,32/Math.max(.001,extentX,extentY))
          velocity.multiplyScalar(limit)
          gradient.multiplyScalar(limit)
          extentX *= limit; extentY *= limit
          if (Math.max(extentX,extentY) > .025 && (u.uMap || u.uCard)) {
            // A tight body/tail quad clips a shutter streak off at the silhouette.
            // Pad geometry, retaining source UV/contour dimensions for the shader.
            const pw = w+extentX+3, ph = h+extentY+3
            mesh.scale.x = pw; mesh.scale.y = ph
            u.uMotionBounds.value.set(pw/w,ph/h,1,0)
            let shaders=this.echoMaterials.get(mesh)
            if (!shaders) {
              shaders={base:mesh.material,echo:material(echoesVertex,u.uMap?echoesGlyph:echoesCard,u)}
              this.echoMaterials.set(mesh,shaders)
            }
            mesh.material=shaders.echo
          } else {
            velocity.set(0,0);gradient.set(0,0,0,0)
            extentX=extentY=0
          }
          const worldX = extentX*Math.abs(c)+extentY*Math.abs(s)
          const worldY = extentX*Math.abs(s)+extentY*Math.abs(c)
          maxBlurX = Math.max(maxBlurX,worldX)
          maxBlurY = Math.max(maxBlurY,worldY)
        }
        // Existing compact-map sampler already has a bounded vertical shutter.
        if (u.uSmear) u.uSmear.value = Math.min(9, Math.abs(-dx * s + dy * c))
      }
    }
    return [maxBlurX, maxBlurY] as const
  }

  finish() {
    for (let i = this.g; i < this.glyphs.length && this.glyphs[i].visible; i++) {
      const mesh = this.glyphs[i]
      mesh.visible = false
      mesh.material.uniforms.uMap.value = null
      mesh.material.uniforms.uSdfMap.value = this.dummySdf
      mesh.material.uniforms.uInkParams.value.set(1, 0, 0, 0)
    }
    this.glyphRuns.length = this.g
    for (let i = this.c; i < this.cards.length && this.cards[i].visible; i++) this.cards[i].visible = false
    for (let i = this.ic; i < this.icons.length && this.icons[i].visible; i++) {
      this.icons[i].visible = false
      this.icons[i].material.uniforms.uIconMap.value = null
    }
    this.iconMeta.length = this.ic
    for (let i = this.s; i < this.strokes.length && this.strokes[i].visible; i++) this.strokes[i].visible = false
    for (let i = this.surfaceCount; i < this.surfaces.length; i++) this.surfaces[i].visible = false
    for (let i = this.bookSheetCount; i < this.bookSheets.length; i++) this.bookSheets[i].visible = false
  }

  fade(opacity: number) {
    for (const [pool, count] of [
      [this.glyphs, this.g],
      [this.cards, this.c],
      [this.icons, this.ic],
      [this.strokes, this.s],
      [this.surfaces, this.surfaceCount],
      [this.bookSheets, this.bookSheetCount],
    ] as const) {
      for (let i = 0; i < count; i++) pool[i].material.uniforms.uOpacity.value *= opacity
    }
  }

  /** Diagnostic accounting only; no renderer queries or GPU readbacks. */
  resourceStats() {
    const keys = [...this.textures.keys()]
    const iconTextures = keys.filter(key => key.startsWith('icon:')).length
    return { iconTextures, iconTextureLimit: MAX_ICON_TEXTURES,
      iconTextureBytesUpperBound: Math.ceil(iconTextures * 160 * 160 * 4 * 4 / 3),
      worldTextures: keys.filter(key => key.startsWith('world:')).length,
      visibleIcons: this.ic,
      pools: { glyphs: this.glyphs.length, cards: this.cards.length, icons: this.icons.length,
        strokes: this.strokes.length, surfaces: this.surfaces.length, bookSheets: this.bookSheets.length } }
  }

  /** One cached cartographic/icon texture per owner; promotes hits and bounds icon textures via LRU. */
  cachedTexture(key: string, create: () => THREE.Texture, worldLimit?: number): THREE.Texture {
    let texture = this.textures.get(key)
    if (texture) {
      this.textures.delete(key)
      this.textures.set(key, texture)
      return texture
    }
    texture = create()
    if (worldLimit) {
      const keys = [...this.textures.keys()].filter(k => k.startsWith('world:'))
      while (keys.length >= worldLimit) {
        const old = keys.shift()!
        this.textures.get(old)?.dispose()
        this.textures.delete(old)
      }
    } else if (key.startsWith('icon:')) {
      const iconKeys = [...this.textures.keys()].filter(k => k.startsWith('icon:'))
      while (iconKeys.length >= MAX_ICON_TEXTURES) {
        const old = iconKeys.shift()!
        this.textures.get(old)?.dispose()
        this.textures.delete(old)
      }
    }
    this.textures.set(key, texture)
    return texture
  }

  surface(x: number, y: number, w: number, h: number, fragment: string, uniforms: Uniforms, p: GlyphPaint = {}) {
    const i = this.surfaceCount++
    const mesh = this.surfaces[i] ?? (this.surfaces[i] = this.attach(new THREE.Mesh(this.quad,
      material(quadVertex, fragment, { ...makeUniforms(), ...uniforms }))))
    this.set(mesh, x, y, w, h, '#ffffff', p)
    for (const [key, uniform] of Object.entries(uniforms)) mesh.material.uniforms[key].value = uniform.value
  }

  /** Pooled 48x24 open-codex spread or curling double-sided sheet (strictly separate from cartographic surfaces). */
  bookPage(x: number, y: number, w: number, h: number, color: THREE.ColorRepresentation, p: BookPagePaint = {}) {
    if ((p.opacity ?? 1) <= .002 || w < 1 || h < 1) return
    const i = this.bookSheetCount++
    let mesh = this.bookSheets[i]
    if (!mesh) {
      const mat = material(bookVertex, bookFragment, {
        ...makeUniforms(),
        uBookSize: { value: new THREE.Vector2(w, h) },
        uBookShape: { value: new THREE.Vector4(14, 18, 0, 0) },
        uBookCurl: { value: new THREE.Vector4(0, 1, 1, 0) },
      })
      mat.side = THREE.DoubleSide
      mesh = this.bookSheets[i] = this.attach(new THREE.Mesh(this.sheetGeo, mat))
    }
    this.set(mesh, x, y, w, h, color, p)
    const u = mesh.material.uniforms
    u.uBookSize.value.set(w, h)
    u.uBookShape.value.set(
      p.gutterDepth ?? 14,
      p.archHeight ?? 18,
      p.mode === 'curl' ? 1 : 0,
      p.overlay ? 1 : 0,
    )
    u.uBookCurl.value.set(
      clamp(p.curlProgress ?? 0, 0, 1),
      p.flipDir ?? 1,
      p.ribbon ? 1 : 0,
      0,
    )
  }

  private attach(mesh: Mesh) {
    mesh.frustumCulled = false
    this.root.add(mesh)
    return mesh
  }

  private set(mesh: Mesh, x: number, y: number, w: number, h: number, color: THREE.ColorRepresentation, p: GlyphPaint) {
    const shaders=this.echoMaterials.get(mesh)
    if (shaders) mesh.material=shaders.base
    const u = mesh.material.uniforms, scale = p.scale ?? 1
    u.uMotionBounds?.value.set(1,1,0,0)
    u.uVelocityGradient?.value.set(p.blurGrowth ?? 0,0,0,p.blurGrowth ?? 0)
    const sx = p.scaleX ?? scale, sy = p.scaleY ?? scale
    mesh.visible = true
    this.emitted.push(mesh)
    mesh.renderOrder = 100 + this.order++
    mesh.position.set(x, y, p.z ?? 0)
    mesh.scale.set(w * sx, h * sy, 1)
    mesh.rotation.set(p.rotX ?? 0, p.rotY ?? 0, p.angle ?? 0, 'YXZ')
    u.uInk.value.set(color)
    if (u.uAccent) u.uAccent.value.set(p.accent ?? color)
    u.uClip.value.set(p.clip?.[0] ?? -100000., p.clip?.[1] ?? 100000.)
    u.uOpacity.value = clamp(p.opacity ?? 1)
    const lensModeId = p.lensMode === 'parallax' ? 3 : p.lensMode === 'dome' ? 2 : p.lensMode === 'cylinder' ? 1 : 0
    u.uLens?.value.set(p.lens?.[0] ?? 1, p.lens?.[1] ?? 1, p.lens?.[2] ?? 0, lensModeId)
    const lp = p.lensParams ?? defaultParallaxLensParams
    u.uLensParams?.value.set(lp.hCurve, lp.vCurve, lp.focalExp, lp.periphComp)
    u.uLensOrigin?.value.set(p.lens?.[3] ?? 0, p.lens?.[4] ?? 0)
  }

  glyph(run: Run, x: number, y: number, color: THREE.ColorRepresentation, p: GlyphPaint = {}) {
    if ((p.opacity ?? 1) <= .002) return
    const i = this.g++
    const mesh = this.glyphs[i] ?? (this.glyphs[i] = this.attach(new THREE.Mesh(this.quad,
      material(quadVertex, glyphFragment, {
        ...makeUniforms(),
        uMap: { value: null },
        uWriting: { value: Array.from({length:MAX_WRITING_CELLS},()=>new THREE.Vector4(0,0,1,1)) },
        uWritingEntry: { value: Array.from({length:MAX_WRITING_CELLS},()=>new THREE.Vector4()) },
        uWritingCount: { value: 0 },
        uSdfMap: { value: this.dummySdf },
        uInkParams: { value: new THREE.Vector4(1, 0, 0, 0) },
        uInkEdge: { value: new THREE.Color('#221923') },
        uMark: { value: new THREE.Vector2() },
        uReveal: { value: 1 },
        uSoftness: { value: 0 },
        uVelUv: { value: new THREE.Vector2() },
        uTexel: { value: new THREE.Vector2(1 / 128, 1 / 64) },
      }))))
    mesh.geometry = p.lens?.[2] ? (p.lensMode === 'parallax' ? this.parallaxMesh : this.mesh) : this.quad
    this.set(mesh, x, y, run.width, run.height, color, p)
    this.glyphRuns[i] = run
    const u = mesh.material.uniforms
    u.uMap.value = run.texture
    if (p.inkBleed) {
      u.uSdfMap.value = p.inkBleed.sdfMap
      u.uInkParams.value.set(p.inkBleed.age, p.inkBleed.bleed, p.inkBleed.wetRim, 1)
      u.uInkEdge.value.set(p.inkBleed.edgeColor ?? p.accent ?? color)
    } else {
      u.uSdfMap.value = this.dummySdf
      u.uInkParams.value.set(1, 0, 0, 0)
    }
    u.uMark.value.set(p.mark?.[0] ?? 2, p.mark?.[1] ?? 2)
    u.uReveal.value = p.reveal ?? 1
    u.uWritingCount.value = Math.min(MAX_WRITING_CELLS,p.writing?.length ?? 0)
    const image = run.texture?.image as { width?: number; height?: number } | undefined
    const rasterScale = (image?.width ?? run.width) / Math.max(1,run.width)
    for(let j=0;j<u.uWritingCount.value;j++) {
      const cell = p.writing![j]
      u.uWriting.value[j].set(cell.from,cell.to,cell.scale,cell.opacity)
      u.uWritingEntry.value[j].set(cell.x??0,cell.y??0,cell.softness*rasterScale,cell.pivotY??.5)
    }
    const softness = clamp(p.softness ?? 0)
    const [vx, vy] = computeVelUv(p, run.width, run.height)
    u.uSoftness.value = softness
    u.uVelUv.value.set(vx, vy)
    if (softness > .01 || u.uWritingCount.value > 0) {
      const img = run.texture?.image as { width?: number; height?: number } | undefined
      u.uTexel.value.set(1 / Math.max(1, img?.width || run.width), 1 / Math.max(1, img?.height || run.height))
    }
  }

  /** Pooled GPU quad vector icon: supports monochrome/colored Canvas2D artwork, mipmap bokeh, lens warp, and velocity blur. */
  icon(
    id: string,
    drawCanvas: (ctx: CanvasRenderingContext2D, r: number, colored?: boolean) => void,
    x: number,
    y: number,
    size: number,
    color: THREE.ColorRepresentation,
    p: GlyphPaint = {},
  ) {
    if ((p.opacity ?? 1) <= .002 || size < 1) return
    const colored = p.colored === true
    const px = 160
    const texture = this.cachedTexture(`icon:v3:${id}:${colored ? 'c' : 'm'}`, () => {
      if (typeof document === 'undefined') return new THREE.Texture()
      const canvas = document.createElement('canvas')
      canvas.width = px
      canvas.height = px
      const ctx = canvas.getContext('2d')!
      ctx.translate(px * .5, px * .5)
      ctx.fillStyle = '#ffffff'
      ctx.strokeStyle = '#ffffff'
      drawCanvas(ctx, px * .92, colored)
      const tex = new THREE.CanvasTexture(canvas)
      tex.colorSpace = THREE.SRGBColorSpace
      tex.minFilter = THREE.LinearMipmapLinearFilter
      tex.magFilter = THREE.LinearFilter
      tex.generateMipmaps = true
      return tex
    })
    const i = this.ic++
    const mesh = this.icons[i] ?? (this.icons[i] = this.attach(new THREE.Mesh(this.quad,
      material(quadVertex, iconFragment, {
        ...makeUniforms(),
        uIconMap: { value: null },
        uSoftness: { value: 0 },
        uColored: { value: 0 },
        uTexel: { value: new THREE.Vector2(1 / px, 1 / px) },
        uVelUv: { value: new THREE.Vector2() },
      }))))
    mesh.geometry = p.lens?.[2] ? (p.lensMode === 'parallax' ? this.parallaxMesh : this.mesh) : this.quad
    this.iconMeta[i] = { id, colored }
    this.set(mesh, x, y, size, size, color, p)
    const u = mesh.material.uniforms
    u.uIconMap.value = texture
    u.uSoftness.value = clamp(p.softness ?? 0)
    u.uColored.value = colored ? 1 : 0
    u.uTexel.value.set(1 / px, 1 / px)
    const [vx, vy] = computeVelUv(p, size, size)
    u.uVelUv.value.set(vx, vy)
  }

  card(x: number, y: number, w: number, h: number, color: THREE.ColorRepresentation, p: CardPaint = {}) {
    if ((p.opacity ?? 1) <= .002 || w < 1 || h < 1) return
    const i = this.c++
    const mesh = this.cards[i] ?? (this.cards[i] = this.attach(new THREE.Mesh(this.quad,
      material(quadVertex, cardFragment, {
        ...makeUniforms(),
        uSize: { value: new THREE.Vector2() },
        uCard: { value: new THREE.Vector4() },
        uCardExtra: { value: new THREE.Vector3() },
        uContour: { value: new THREE.Vector4() },
        uContourBody: { value: new THREE.Vector2() },
        uVelUv: { value: new THREE.Vector2() },
        uGlow: { value: 0 },
      }))))
    mesh.geometry = p.lens?.[2] ? (p.lensMode === 'parallax' ? this.parallaxMesh : this.mesh) : this.quad
    this.set(mesh, x, y, w + 3, h + 3, color, p)
    const u = mesh.material.uniforms
    u.uSize.value.set(w + 3, h + 3)
    u.uCard.value.set(p.radius ?? 12, Math.max(.05, p.border ?? 0), p.fill ?? 1, p.sheen ?? 0)
    u.uCardExtra.value.set(p.tail ?? 0, clamp(p.blurY ?? 0), p.glint ? 1 : 0)
    u.uContour.value.set(p.contour?.[0] ?? 0, p.contour?.[1] ?? 0, p.contour?.[2] ?? 0, p.contour?.[3] ?? 0)
    u.uContourBody.value.set(p.contour?.[4] ?? 0, p.contour?.[5] ?? 0)
    u.uGlow.value = clamp(p.glow ?? 0)
    const [vx, vy] = computeVelUv(p, w + 3, h + 3)
    u.uVelUv.value.set(vx, vy)
  }

  /** Width in scene pixels (or per-vertex ribbon widths for miter-free calligraphy). Partial paths are capped by arc length, not segment count. */
  path(points: readonly Point[], color: THREE.ColorRepresentation, width: number | readonly number[], p: Paint = {}, fraction = 1) {
    if (points.length < 2 || fraction <= 0 || (p.opacity ?? 1) <= .002) return
    if (Array.isArray(width)) {
      const cleanPts: [number, number][] = []
      const cleanW: number[] = []
      for (let j = 0; j < points.length; j++) {
        const pt = points[j]
        const wVal = Math.max(.4, width[Math.min(j, width.length - 1)] ?? 2)
        const prev = cleanPts[cleanPts.length - 1]
        if (!prev || Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) > .005) {
          cleanPts.push([pt[0], pt[1]])
          cleanW.push(wVal)
        }
      }
      if (cleanPts.length < 2) return
      let totalLen = 0
      for (let j = 1; j < cleanPts.length; j++) {
        totalLen += Math.hypot(cleanPts[j][0] - cleanPts[j - 1][0], cleanPts[j][1] - cleanPts[j - 1][1])
      }
      if (totalLen < .01) return
      let rem = fraction < 1 ? totalLen * clamp(fraction, 0, 1) : Infinity
      const pts: [number, number][] = [cleanPts[0]]
      const ws: number[] = [cleanW[0]]
      for (let j = 1; j < cleanPts.length && rem > 0; j++) {
        const [x0, y0] = cleanPts[j - 1], [x1, y1] = cleanPts[j]
        const dx = x1 - x0, dy = y1 - y0, dist = Math.hypot(dx, dy)
        if (rem >= dist) {
          pts.push([x1, y1]); ws.push(cleanW[j]); rem -= dist
        } else {
          const t = rem / dist
          pts.push([x0 + dx * t, y0 + dy * t])
          ws.push(cleanW[j - 1] + (cleanW[j] - cleanW[j - 1]) * t)
          rem = 0
        }
      }
      if (pts.length < 2) return
      const i = this.s++
      let mesh = this.strokes[i]
      if (!mesh) {
        mesh = this.strokes[i] = this.attach(new THREE.Mesh(new THREE.BufferGeometry(),
          material(strokeVertex, strokeFragment, makeUniforms())))
        mesh.material.side = THREE.DoubleSide
      }
      this.set(mesh, 0, 0, 1, 1, color, { ...p, z: 0 })
      const count = (pts.length - 1) * 6
      let position = mesh.geometry.getAttribute('position') as THREE.BufferAttribute | undefined
      let uv = mesh.geometry.getAttribute('uv') as THREE.BufferAttribute | undefined
      if (!position || !uv || position.count < count) {
        if (position) mesh.geometry.dispose()
        mesh.geometry = new THREE.BufferGeometry()
        const capacity = Math.max(48, 2 ** Math.ceil(Math.log2(count)))
        position = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage)
        uv = new THREE.BufferAttribute(new Float32Array(capacity * 2), 2).setUsage(THREE.DynamicDrawUsage)
        mesh.geometry.setAttribute('position', position)
        mesh.geometry.setAttribute('uv', uv)
      }
      const leftX: number[] = [], leftY: number[] = [], rightX: number[] = [], rightY: number[] = [], aaStarts: number[] = []
      for (let j = 0; j < pts.length; j++) {
        const pPrev = j > 0 ? pts[j - 1] : pts[j]
        const pNext = j < pts.length - 1 ? pts[j + 1] : pts[j]
        let dx0 = pts[j][0] - pPrev[0], dy0 = pts[j][1] - pPrev[1]
        const l0 = Math.hypot(dx0, dy0)
        let dx1 = pNext[0] - pts[j][0], dy1 = pNext[1] - pts[j][1]
        const l1 = Math.hypot(dx1, dy1)
        let nx = 0, ny = 1, n1x = 0, n1y = 1
        if (l1 > 1e-4) { dx1 /= l1; dy1 /= l1; n1x = -dy1; n1y = dx1 }
        if (l0 > 1e-4) { dx0 /= l0; dy0 /= l0 }
        if (l0 > 1e-4 && l1 > 1e-4) {
          const n0x = -dy0, n0y = dx0
          const ax = n0x + n1x, ay = n0y + n1y
          const al = Math.hypot(ax, ay)
          if (al > 1e-4) {
            nx = ax / al; ny = ay / al
            const dot = Math.max(.58, nx * n1x + ny * n1y)
            const miter = Math.min(1.65, 1 / dot)
            nx *= miter; ny *= miter
          } else { nx = n1x; ny = n1y }
        } else if (l1 > 1e-4) { nx = n1x; ny = n1y } else if (l0 > 1e-4) { nx = -dy0; ny = dx0 }
        const halfW = (ws[j] + 1.2) * .5
        aaStarts.push(clamp(1 - 1.35 / Math.max(2, halfW), .45, .84))
        leftX.push(pts[j][0] + nx * halfW); leftY.push(pts[j][1] + ny * halfW)
        rightX.push(pts[j][0] - nx * halfW); rightY.push(pts[j][1] - ny * halfW)
      }
      const pz = p.z ?? 0
      let k = 0
      const emit = (x: number, y: number, across: number, aaStart: number) => {
        position!.setXYZ(k, x, y, pz); uv!.setXY(k++, across, aaStart)
      }
      for (let j = 0; j < pts.length - 1; j++) {
        const aa0 = aaStarts[j], aa1 = aaStarts[j + 1]
        emit(leftX[j], leftY[j], 1, aa0); emit(rightX[j], rightY[j], -1, aa0); emit(leftX[j + 1], leftY[j + 1], 1, aa1)
        emit(leftX[j + 1], leftY[j + 1], 1, aa1); emit(rightX[j], rightY[j], -1, aa0); emit(rightX[j + 1], rightY[j + 1], -1, aa1)
      }
      mesh.geometry.setDrawRange(0, k)
      position.needsUpdate = uv.needsUpdate = true
      return
    }
    const i = this.s++
    let mesh = this.strokes[i]
    if (!mesh) {
      mesh = this.strokes[i] = this.attach(new THREE.Mesh(new THREE.BufferGeometry(),
        material(strokeVertex, strokeFragment, makeUniforms())))
      mesh.material.side = THREE.DoubleSide
    }
    this.set(mesh, 0, 0, 1, 1, color, { ...p, z: 0 })
    const count = (points.length - 1) * 6
    let position = mesh.geometry.getAttribute('position') as THREE.BufferAttribute | undefined
    let uv = mesh.geometry.getAttribute('uv') as THREE.BufferAttribute | undefined
    if (!position || !uv || position.count < count) {
      if (position) mesh.geometry.dispose()
      mesh.geometry = new THREE.BufferGeometry()
      const capacity = Math.max(48, 2 ** Math.ceil(Math.log2(count)))
      position = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage)
      uv = new THREE.BufferAttribute(new Float32Array(capacity * 2), 2).setUsage(THREE.DynamicDrawUsage)
      mesh.geometry.setAttribute('position', position)
      mesh.geometry.setAttribute('uv', uv)
    }
    let remaining = Infinity
    if (fraction < 1) {
      remaining = 0
      for (let j = 1; j < points.length; j++) remaining += Math.hypot(points[j][0] - points[j - 1][0], points[j][1] - points[j - 1][1])
      remaining *= fraction
    }
    const pz = p.z ?? 0
    let k = 0
    const v = (x: number, y: number, across: number) => {
      position.setXYZ(k, x, y, pz)
      uv.setXY(k++, across, 0)
    }
    for (let j = 1; j < points.length && remaining > 0; j++) {
      const [a, b] = points[j - 1], [c, d] = points[j]
      const dx = c - a, dy = d - b, distance = Math.hypot(dx, dy)
      if (distance < .001) continue
      const portion = Math.min(1, remaining / distance)
      const x = a + dx * portion, y = b + dy * portion
      const scalarW = typeof width === "number" ? width : 2
      const nx = -dy / distance * (scalarW + 1) * .5, ny = dx / distance * (scalarW + 1) * .5
      v(a + nx, b + ny, 1); v(a - nx, b - ny, -1); v(x + nx, y + ny, 1)
      v(x + nx, y + ny, 1); v(a - nx, b - ny, -1); v(x - nx, y - ny, -1)
      remaining -= distance
    }
    mesh.geometry.setDrawRange(0, k)
    position.needsUpdate = uv.needsUpdate = true
  }

  /** Project active meshes into normalized [0..1] viewport coordinates for fixture tests. */
  inspect(camera: THREE.Camera, width: number, height: number): PainterInspection {
    this.root.updateMatrixWorld(true)
    camera.updateMatrixWorld(true)
    const pt = new THREE.Vector3()
    const shutterInfo = (mesh: Mesh): {shutter?: ShutterInspection} => {
      const u=mesh.material.uniforms,b=u.uMotionBounds.value as THREE.Vector4
      if (b.z<.5) return {}
      const v=u.uVelUv.value as THREE.Vector2
      return {shutter:{center:[v.x*mesh.scale.x/b.x,v.y*mesh.scale.y/b.y],
        gradient:u.uVelocityGradient.value.toArray(),padding:[b.x,b.y],angle:mesh.rotation.z}}
    }
    const projectRect = (mesh: Mesh, minU: number, maxU: number, minV: number, maxV: number): NormalizedBox => {
      const u = mesh.material.uniforms
      const lensVec = u.uLens?.value as THREE.Vector4 | undefined
      const lensParamsVec = u.uLensParams?.value as THREE.Vector4 | undefined
      const lensOrigin = u.uLensOrigin?.value as THREE.Vector2 | undefined
      const warped = !!lensVec && lensVec.z > 0
      const mode = lensVec?.w ?? 0
      const field: LensField | undefined = warped && lensOrigin
        ? [lensVec.x, lensVec.y, lensVec.z, lensOrigin.x, lensOrigin.y]
        : undefined
      const lensParams: ParallaxLensParams | undefined = lensParamsVec
        ? {
            hCurve: lensParamsVec.x,
            vCurve: lensParamsVec.y,
            focalExp: lensParamsVec.z,
            periphComp: lensParamsVec.w,
          }
        : undefined
      const stepsX = warped ? 6 : 1
      const stepsY = warped ? 3 : 1
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
      for (let ix = 0; ix <= stepsX; ix++) {
        const lx = minU + (maxU - minU) * (ix / stepsX)
        for (let iy = 0; iy <= stepsY; iy++) {
          const ly = minV + (maxV - minV) * (iy / stepsY)
          pt.set(lx, ly, 0).applyMatrix4(mesh.matrixWorld)
          if (field) {
            const [wx, wy] = mode >= 2.5
              ? parallaxLensPoint(field, pt.x, pt.y, lensParams)
              : mode >= 1.5
                ? domeLensPoint(field, pt.x, pt.y)
                : mode > .5
                  ? cylindricalLensPoint(field, pt.x, pt.y)
                  : lensPoint(field, pt.x, pt.y)
            pt.x = wx
            pt.y = wy
          }
          pt.project(camera)
          const nx = (pt.x + 1) * .5
          const ny = (1 - pt.y) * .5
          if (nx < minX) minX = nx
          if (nx > maxX) maxX = nx
          if (ny < minY) minY = ny
          if (ny > maxY) maxY = ny
        }
      }
      const nw = Math.max(0, maxX - minX), nh = Math.max(0, maxY - minY)
      return {
        nx: minX, ny: minY, nw, nh,
        cx: minX + nw * .5, cy: minY + nh * .5,
        pxWidth: nw * width, pxHeight: nh * height,
      }
    }

    const glyphs: InspectedGlyph[] = []
    for (let i = 0; i < this.g; i++) {
      const mesh = this.glyphs[i]
      if (!mesh?.visible) continue
      const u = mesh.material.uniforms
      const run = this.glyphRuns[i]
      const quadBox = projectRect(mesh, -.5, .5, -.5, .5)
      let inkBox = quadBox
      if (run && run.width > 0 && run.height > 0) {
        const bounds = u.uMotionBounds.value as THREE.Vector4
        const minU = (run.ink.x - run.ink.width * .5) / run.width / bounds.x
        const maxU = (run.ink.x + run.ink.width * .5) / run.width / bounds.x
        const minV = (run.ink.y - run.ink.height * .5) / run.height / bounds.y
        const maxV = (run.ink.y + run.ink.height * .5) / run.height / bounds.y
        inkBox = projectRect(mesh, clamp(minU, -.5, .5), clamp(maxU, -.5, .5), clamp(minV, -.5, .5), clamp(maxV, -.5, .5))
      }
      glyphs.push({
        ...shutterInfo(mesh),
        ...quadBox,
        text: run?.text,
        renderOrder: mesh.renderOrder,
        opacity: u.uOpacity.value as number,
        inkColor: '#' + (u.uInk.value as THREE.Color).getHexString(),
        accentColor: '#' + (u.uAccent.value as THREE.Color).getHexString(),
        mark: [u.uMark.value.x as number, u.uMark.value.y as number],
        reveal: u.uReveal.value as number,
        softness: u.uSoftness.value as number,
        warped: (u.uLens.value as THREE.Vector4).z > 0,
        inkBox,
      })
    }

    const cards: InspectedCard[] = []
    for (let i = 0; i < this.c; i++) {
      const mesh = this.cards[i]
      if (!mesh?.visible) continue
      const u = mesh.material.uniforms
      const cardVec = u.uCard.value as THREE.Vector4
      cards.push({
        ...shutterInfo(mesh),
        ...projectRect(mesh, -.5, .5, -.5, .5),
        renderOrder: mesh.renderOrder,
        opacity: u.uOpacity.value as number,
        fillColor: '#' + (u.uInk.value as THREE.Color).getHexString(),
        accentColor: '#' + (u.uAccent.value as THREE.Color).getHexString(),
        radius: cardVec.x,
        border: cardVec.y,
        fill: cardVec.z,
        warped: (u.uLens.value as THREE.Vector4).z > 0,
      })
    }

    const icons: InspectedIcon[] = []
    for (let i = 0; i < this.ic; i++) {
      const mesh = this.icons[i]
      if (!mesh?.visible) continue
      const u = mesh.material.uniforms
      const meta = this.iconMeta[i]
      icons.push({
        ...projectRect(mesh, -.5, .5, -.5, .5),
        id: meta?.id ?? '',
        renderOrder: mesh.renderOrder,
        opacity: u.uOpacity.value as number,
        colored: meta?.colored ?? false,
        warped: (u.uLens.value as THREE.Vector4).z > 0,
        z: mesh.position.z,
        angle: mesh.rotation.z,
      })
    }

    return {
      rootPosition: [this.root.position.x, this.root.position.y, this.root.position.z],
      rootRotation: [this.root.rotation.x, this.root.rotation.y, this.root.rotation.z],
      glyphs,
      cards,
      icons,
      surfaces: this.surfaces.slice(0, this.surfaceCount).map(mesh => ({
        ...projectRect(mesh, -.5, .5, -.5, .5),
        opacity: mesh.material.uniforms.uOpacity.value,
        angle: mesh.rotation.z,
        radius: mesh.material.uniforms.uShape.value.x,
        camera: mesh.material.uniforms.uCamera.value.toArray(),
        journey: mesh.material.uniforms.uJourney.value.toArray(),
      })),
      strokeCount: this.ic + this.s,
    }
  }

  dispose() {
    this.emitted.length=0
    for (const [mesh,shaders] of this.echoMaterials) {
      mesh.material=shaders.base
      shaders.echo.dispose()
    }
    this.echoMaterials.clear()
    for (const m of [...this.glyphs, ...this.cards, ...this.icons, ...this.strokes, ...this.surfaces, ...this.bookSheets]) m.material.dispose()
    for (const texture of this.textures.values()) texture.dispose()
    this.dummySdf.dispose()
    this.textures.clear()
    this.surfaces.length = 0
    this.bookSheets.length = 0
    for (const m of this.strokes) m.geometry.dispose()
    this.quad.dispose()
    this.mesh.dispose()
    this.parallaxMesh.dispose()
    this.sheetGeo.dispose()
    this.root.clear()
    this.glyphs.length = this.glyphRuns.length = this.cards.length = this.icons.length = this.iconMeta.length = this.strokes.length = 0
  }
}
