export const backgroundVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const backgroundFragment = /* glsl */ `
  varying vec2 vUv;
  uniform vec2 uSize;
  uniform float uTime, uIntensity, uGrain, uVeil, uBlur, uMode, uLimit, uDpr;
  uniform float uSaturation, uVibrance, uHighlightShoulder, uBrightness, uTint, uGlass, uContrast;
  uniform vec3 uPrimary, uSecondary, uAccent, uBackground;
  uniform float uHasDemoQuad;
  uniform vec3 uDemoQ0, uDemoQ1, uDemoQ2, uDemoQ3;
  uniform sampler2D uArt;
  uniform vec2 uArtCover;
  uniform float uArtWeight;

  // Zen Interactive Focal Points
  uniform vec4 uZenPoints[6]; // xy = normalized pos (0..1), z = spread, w = intensity
  uniform vec3 uZenColors[6]; // RGB
  uniform float uZenCount;
  uniform float uZenBlend; // 0 = additive harmonic, 1 = screen, 2 = overlay, 3 = lighten
  uniform float uZenRotation, uVignette;

  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float hash3(vec2 p, float z) {
    vec3 q = fract(vec3(p.x, p.y, z) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yxz + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) - 0.5;
  }
  vec3 linearToSrgb3(vec3 c) {
    vec3 safe = max(c, vec3(0.0));
    vec3 lo = safe * 12.92;
    vec3 hi = 1.055 * pow(safe, vec3(1.0 / 2.4)) - 0.055;
    return mix(lo, hi, step(vec3(0.0031308), safe));
  }
  vec3 srgbToLinear3(vec3 c) {
    vec3 safe = max(c, vec3(0.0));
    vec3 lo = safe / 12.92;
    vec3 hi = pow((safe + 0.055) / 1.055, vec3(2.4));
    return mix(lo, hi, step(vec3(0.04045), safe));
  }

  vec3 linearToOklab(vec3 c) {
    float l = pow(max(0.0, 0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b), 1.0 / 3.0);
    float m = pow(max(0.0, 0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b), 1.0 / 3.0);
    float s = pow(max(0.0, 0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b), 1.0 / 3.0);
    return vec3(
      0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
    );
  }
  vec3 oklabToLinear(vec3 lab) {
    float l_ = lab.x + 0.3963377774 * lab.y + 0.2158037573 * lab.z;
    float m_ = lab.x - 0.1055613458 * lab.y - 0.0638541728 * lab.z;
    float s_ = lab.x - 0.0894841775 * lab.y - 1.2914855480 * lab.z;
    float l = l_ * l_ * l_;
    float m = m_ * m_ * m_;
    float s = s_ * s_ * s_;
    return vec3(
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
    );
  }
  float maxOklchChroma(float L, vec2 hueDir) {
    if (L <= 0.0001 || L >= 0.9999) return 0.0;
    float low = 0.0;
    float high = 0.45;
    for (int i = 0; i < 9; i++) {
      float mid = (low + high) * 0.5;
      vec3 rgb = oklabToLinear(vec3(L, hueDir * mid));
      float minC = min(rgb.r, min(rgb.g, rgb.b));
      float maxC = max(rgb.r, max(rgb.g, rgb.b));
      float inside = step(-1e-5, minC) * step(maxC, 1.0 + 1e-5);
      low = mix(low, mid, inside);
      high = mix(mid, high, inside);
    }
    return low;
  }
  vec3 gradeOklch(vec3 linear, float sat, float vib) {
    bool neutral = abs(sat - 1.0) < 0.001 && abs(vib - 1.0) < 0.001;
    bool inCube = min(linear.r, min(linear.g, linear.b)) >= 0.0 && max(linear.r, max(linear.g, linear.b)) <= 1.0;
    if (neutral && inCube) return linear;
    vec3 safeIn = max(linear, vec3(0.0));
    vec3 lab = linearToOklab(safeIn);
    float L = clamp(lab.x, 0.0, 1.0);
    float C = length(lab.yz);
    float boost = max(0.0, sat + (vib - 1.0) * (1.0 - min(1.0, C / 0.16)));
    float cReq = C * boost;
    if (cReq <= 0.00001 || C <= 0.00001 || L <= 0.0001 || L >= 0.9999) {
      return clamp(oklabToLinear(vec3(L, 0.0, 0.0)), 0.0, 1.0);
    }
    vec2 hueDir = lab.yz / C;
    float cMax = maxOklchChroma(L, hueDir);
    float threshold = 0.65 * cMax;
    float t = max(0.0, cReq - threshold) / (0.35 * cMax + 0.0001);
    float e2t = exp(clamp(2.0 * t, 0.0, 20.0));
    float tanhT = (e2t - 1.0) / (e2t + 1.0);
    float cKnee = cReq <= threshold ? cReq : threshold + (0.98 * cMax - threshold) * tanhT;
    float kneeEngage = smoothstep(0.0, 0.12, max(0.0, boost - 1.0));
    float cSafe = mix(min(cReq, cMax), cKnee, kneeEngage);
    return clamp(oklabToLinear(vec3(L, hueDir * cSafe)), 0.0, 1.0);
  }

  float crystalCluster(vec2 fragPx, float pxScale, vec2 g1, float seed) {
    float c0 = (hash3(g1, seed) + hash3(g1 + vec2(31.0, 79.0), seed) - 1.0) * 0.74;
    float c1 = (hash3(floor(fragPx / max(1.0, pxScale * 0.65)) + vec2(7.0, 13.0), seed) - 0.5) * 0.44;
    float sm = valueNoise(fragPx / (pxScale * 1.45) + vec2(seed * 3.1 + 4.3, seed * 1.7)) * 0.28;
    float nb = (hash3(g1 + vec2(1.0, 0.0), seed) + hash3(g1 + vec2(0.0, 1.0), seed)) - 1.0;
    return (c0 + c1 + sm) - nb * 0.14;
  }

  // DPR-calibrated photographic silver-halide emulsion noise with analytical variance-preserving slow drift
  vec3 opticalEmulsionGrain(vec2 fragPx, float dpr, float t) {
    float pxScale = 1.32 * mix(1.0, 1.42, smoothstep(1.0, 2.0, dpr));
    vec2 g1 = floor(fragPx / pxScale);
    float phase = t * 1.15;
    float s0 = floor(phase);
    float s1 = s0 + 1.0;
    float blend = smoothstep(0.0, 1.0, fract(phase));
    float varNorm = inversesqrt(max(0.5, 1.0 - 2.0 * blend * (1.0 - blend)));

    float n0 = crystalCluster(fragPx, pxScale, g1, s0);
    float n1 = crystalCluster(fragPx, pxScale, g1, s1);
    float gLum = mix(n0, n1, blend) * varNorm;

    float c0 = (hash3(g1 + vec2(17.0, 41.0), s0 + 23.0) - 0.5) * 0.20;
    float c1 = (hash3(g1 + vec2(17.0, 41.0), s1 + 23.0) - 0.5) * 0.20;
    float dye = mix(c0, c1, blend) * varNorm;
    return vec3(gLum + dye, gLum - dye * 0.35, gLum - dye * 0.65);
  }

  float lightPool(vec2 p, vec2 center, vec2 squash, float scale) {
    vec2 d = (p - center) * squash;
    return exp(-dot(d, d) * scale);
  }

  vec3 perceptualWarmMix(vec3 coolLin, vec3 warmLin, float weight) {
    float w = clamp(weight, 0.0, 0.82);
    vec3 coolS = linearToSrgb3(coolLin);
    vec3 warmS = linearToSrgb3(warmLin);
    vec3 blended = srgbToLinear3(mix(coolS, warmS, w));
    float midArc = 4.0 * w * (1.0 - w);
    float lumB = dot(blended, vec3(0.2126, 0.7152, 0.0722));
    return max(vec3(0.0), mix(vec3(lumB), blended, 1.0 + 0.30 * midArc));
  }

  vec3 demoQuadField(vec2 p, float t) {
    vec2 p0 = vec2(-0.84 + 0.08 * sin(t * 0.36), 0.34 + 0.06 * cos(t * 0.44));
    vec2 p1 = vec2(-0.18 + 0.10 * cos(t * 0.31), -0.02 + 0.07 * sin(t * 0.48));
    vec2 p2 = vec2(0.10 + 0.09 * sin(t * 0.29), 0.48 + 0.05 * cos(t * 0.37));
    vec2 p3 = vec2(0.88 + 0.07 * cos(t * 0.25), 0.14 + 0.06 * sin(t * 0.33));
    float w0 = lightPool(p, p0, vec2(0.72, 0.92), 0.85);
    float w1 = lightPool(p, p1, vec2(0.76, 0.96), 0.92);
    float w2 = lightPool(p, p2, vec2(0.84, 1.04), 1.06);
    float w3 = lightPool(p, p3, vec2(0.78, 0.96), 0.94);
    float sum = max(0.001, w0 + w1 + w2 + w3);
    vec3 blended = (uDemoQ0 * w0 + uDemoQ1 * w1 + uDemoQ2 * w2 + uDemoQ3 * w3) / sum;
    float energy = smoothstep(0.0, 0.72, w0 * 0.90 + w1 * 1.05 + w2 * 0.85 + w3 * 0.95);
    float lowerFeather = mix(0.28, 1.0, smoothstep(-1.04, -0.04, p.y));
    return uBackground * 0.34 + blended * (0.94 * energy) * lowerFeather;
  }

  vec3 atmosphere(vec2 p, float t) {
    if (uHasDemoQuad > 0.5) return demoQuadField(p, t);
    // Broad asymmetric studio fields: deep left depth, vivid mid sweep, warm/cool right rim, seamless bottom shadow
    vec2 a = vec2(-0.78 + 0.09 * sin(t * 0.38), 0.06 + 0.06 * cos(t * 0.48));
    vec2 b = vec2(-0.02 + 0.10 * cos(t * 0.34), 0.22 + 0.07 * sin(t * 0.56));
    vec2 c = vec2(1.14 + 0.06 * sin(t * 0.26), 0.16 + 0.06 * cos(t * 0.32));
    float dusk = lightPool(p, a, vec2(0.68, 0.94), 0.90);
    float tide = lightPool(p, b, vec2(0.76, 0.92), 1.08);
    float highlight = lightPool(p, c, vec2(0.88, 1.02), 1.52);
    float lowerFeather = mix(0.24, 1.0, smoothstep(-1.04, -0.04, p.y));
    vec3 deepGround = uBackground * mix(0.42, 0.96, smoothstep(-1.05, 0.28, p.y));
    vec3 coolLin = deepGround + (uPrimary * (0.76 * dusk) + uSecondary * (0.86 * tide)) * lowerFeather;
    vec3 warmLin = deepGround * 0.50 + uAccent * (0.58 * lowerFeather);
    return perceptualWarmMix(coolLin, warmLin, highlight * 0.78);
  }

  vec3 glass(vec2 p, float t) {
    vec2 flow = p + vec2(
      0.16 * sin(p.y * 2.9 + t * 0.68) + 0.06 * sin(p.x * 4.8 - t * 0.23),
      0.11 * cos(p.x * 2.5 - t * 0.54)
    );
    float fold = flow.y + 0.30 * sin(2.1 * flow.x + t * 0.62);
    float fold2 = flow.y - 0.26 + 0.24 * cos(2.9 * flow.x - t * 0.42);
    float body = exp(-8.5 * fold * fold);
    float ridge = exp(-68.0 * (fold - 0.14) * (fold - 0.14));
    float rim = exp(-44.0 * fold2 * fold2) * smoothstep(-0.45, 0.72, flow.x);
    float matte = lightPool(flow, vec2(-0.56, 0.08), vec2(0.84, 1.0), 1.05);
    float glow = lightPool(flow, vec2(0.46, 0.24), vec2(0.82, 0.96), 1.02);
    float lowerFeather = mix(0.32, 1.0, smoothstep(-1.08, -0.14, p.y));
    vec3 deepGround = uBackground * mix(0.46, 0.96, smoothstep(-1.06, -0.20, p.y));
    vec3 baseField = deepGround + (uPrimary * (matte * 0.52 + body * 0.40)
      + uSecondary * (glow * 0.64 + body * 0.42 * smoothstep(-0.78, 0.78, flow.x))) * lowerFeather;
    vec3 specularWarm = deepGround * 0.5 + uAccent * (0.52 * (0.55 + 0.85 * uGlass)) * lowerFeather;
    return perceptualWarmMix(baseField, specularWarm, (ridge * 0.38 + rim * 0.26));
  }

  vec3 meshGradient(vec2 p, float t) {
    vec2 a = vec2(-0.58 + 0.14 * sin(t * 0.56), -0.26 + 0.11 * cos(t * 0.66));
    vec2 b = vec2(0.50 + 0.14 * cos(t * 0.49), 0.34 + 0.12 * sin(t * 0.60));
    vec2 c = vec2(-0.14 + 0.18 * sin(t * 0.35), 0.52 + 0.10 * cos(t * 0.53));
    vec2 d = vec2(0.78 + 0.10 * cos(t * 0.31), -0.34 + 0.09 * sin(t * 0.41));
    float wa = lightPool(p, a, vec2(0.92, 0.95), 1.55);
    float wb = lightPool(p, b, vec2(0.80, 0.92), 1.65);
    float wc = lightPool(p, c, vec2(0.96, 1.15), 2.05);
    float wd = lightPool(p, d, vec2(0.95, 1.05), 2.00);
    float density = wa + wb + wc + wd;
    vec3 coolField = (uPrimary * wa + uSecondary * wb + mix(uPrimary, uSecondary, 0.45) * wd) / max(0.001, wa + wb + wd);
    float lowerFeather = mix(0.36, 1.0, smoothstep(-1.08, -0.14, p.y));
    vec3 baseWash = uBackground * 0.72 + coolField * (0.64 * smoothstep(0.02, 0.88, density)) * lowerFeather;
    vec3 warmWash = uBackground * 0.55 + uAccent * (0.58 * lowerFeather);
    return perceptualWarmMix(baseWash, warmWash, clamp(wc * 0.65, 0.0, 0.65));
  }

  vec3 zenGradient(vec2 p, float t, float ratio) {
    float lowerFeather = mix(0.38, 1.0, smoothstep(-1.08, -0.14, p.y));
    if (uZenCount < 0.5) {
      vec2 p1 = vec2(-0.52 + 0.12 * sin(t * 0.32), 0.30 + 0.08 * cos(t * 0.41));
      vec2 p2 = vec2(0.54 + 0.10 * cos(t * 0.28), 0.24 + 0.09 * sin(t * 0.35));
      vec2 p3 = vec2(-0.14 + 0.18 * sin(t * 0.21), -0.40 + 0.07 * cos(t * 0.29));
      vec2 p4 = vec2(0.46 + 0.14 * cos(t * 0.39), 0.50 + 0.10 * sin(t * 0.44));

      float w1 = lightPool(p, p1, vec2(0.92, 1.10), 1.25);
      float w2 = lightPool(p, p2, vec2(1.02, 0.92), 1.38);
      float w3 = lightPool(p, p3, vec2(0.86, 1.18), 1.72);
      float w4 = lightPool(p, p4, vec2(1.05, 1.08), 1.95);

      vec3 coolCol = uBackground * 0.78 + (uPrimary * (0.62 * w1) + uSecondary * (0.66 * w2) + mix(uPrimary, uSecondary, 0.5) * (0.36 * w3)) * lowerFeather;
      vec3 warmCol = uBackground * 0.50 + uAccent * (0.50 * lowerFeather);
      return perceptualWarmMix(coolCol, warmCol, clamp(w4 * 0.55, 0.0, 0.55));
    }
    vec3 acc = uBackground * 0.58;
    float scaleX = clamp(ratio, 0.67, 1.7);
    float rotationCos = cos(uZenRotation), rotationSin = sin(uZenRotation);
    int count = int(min(uZenCount, 6.0));
    for (int i = 0; i < 6; i++) {
      if (i >= count) break;
      vec4 pt = uZenPoints[i];
      vec2 anchor = vec2(pt.x * 2.0 - 1.0, 1.0 - pt.y * 2.0);
      vec2 basePos = (mat2(rotationCos, -rotationSin, rotationSin, rotationCos) * anchor) * vec2(scaleX, 1.0);
      float fi = float(i);
      vec2 animPos = basePos + vec2(0.05 * sin(t * 0.32 + fi * 1.57), 0.04 * cos(t * 0.26 + fi * 1.23));
      float spread = 2.8 / max(0.5, pt.z);
      float intensity = pt.w;
      float pool = exp(-dot(p - animPos, p - animPos) * spread);
      vec3 ptCol = uZenColors[i] * (pool * intensity * 0.72);
      if (uZenBlend > 0.5 && uZenBlend < 1.5) {
        acc = vec3(1.0) - (vec3(1.0) - acc) * (vec3(1.0) - min(vec3(1.0), ptCol));
      } else if (uZenBlend > 1.5 && uZenBlend < 2.5) {
        if (i == 0) acc = max(acc, ptCol);
        else acc = mix(acc, vec3(1.0) - (vec3(1.0) - acc) * (vec3(1.0) - min(vec3(1.0), ptCol)), 0.68);
      } else if (uZenBlend > 2.5) {
        acc = max(acc, ptCol);
      } else {
        acc += ptCol;
      }
    }
    return acc * mix(0.66, 1.0, smoothstep(-1.12, -0.20, p.y));
  }

  vec4 blurredArtwork(vec2 uv, float t) {
    vec2 q = (uv - 0.5) * uArtCover * 0.85 + 0.5;
    q += vec2(0.025 * sin(t * 0.35), 0.02 * (cos(t * 0.43) - 1.0));
    vec2 d = vec2(0.012 + 0.095 * uBlur) * uArtCover;
    float lod = max(0.0, log2(min(uSize.x, uSize.y) / 192.0)) + 4.2 * uBlur;
    vec4 art = texture2D(uArt, q, lod) * 0.20;
    art += texture2D(uArt, q + vec2(d.x, 0.0), lod) * 0.13;
    art += texture2D(uArt, q - vec2(d.x, 0.0), lod) * 0.13;
    art += texture2D(uArt, q + vec2(0.0, d.y), lod) * 0.13;
    art += texture2D(uArt, q - vec2(0.0, d.y), lod) * 0.13;
    art += texture2D(uArt, q + d, lod) * 0.07;
    art += texture2D(uArt, q - d, lod) * 0.07;
    art += texture2D(uArt, q + vec2(d.x, -d.y), lod) * 0.07;
    art += texture2D(uArt, q + vec2(-d.x, d.y), lod) * 0.07;
    return art;
  }

  void main() {
    float ratio = uSize.x / uSize.y;
    vec2 p = (vUv * 2.0 - 1.0) * vec2(clamp(ratio, 0.67, 1.7), 1.0);
    vec3 color;
    if (uMode < 0.5) {
      color = atmosphere(p, uTime);
    } else if (uMode < 1.5) {
      color = glass(p, uTime);
    } else if (uMode < 2.5) {
      color = atmosphere(p, uTime) * 0.84;
      if (uArtWeight > 0.001) {
        vec4 art = blurredArtwork(vUv, uTime);
        float blendW = uArtWeight * art.a * 0.72;
        color = mix(color, max(color * 0.48, art.rgb * 0.54), blendW);
      }
    } else if (uMode < 3.5) {
      color = meshGradient(p, uTime);
    } else if (uMode < 4.5) {
      color = zenGradient(p, uTime, ratio);
    } else if (uMode < 5.5) {
      float sweep = lightPool(p, vec2(0.38, 0.26), vec2(0.75, 0.92), 0.95);
      color = uBackground * 0.68
            + uPrimary * (0.28 * lightPool(p, vec2(-0.32, 0.05), vec2(0.75, 0.95), 0.92))
            + uSecondary * (0.22 * sweep);
    } else {
      float diag = smoothstep(-0.95, 0.95, p.x * 0.85 + p.y * 0.25);
      vec3 baseDiag = uBackground * 0.40 + mix(uPrimary * 0.56, uSecondary * 0.68, diag);
      vec3 rimWarm = uBackground * 0.40 + uAccent * 0.52;
      color = perceptualWarmMix(baseDiag, rimWarm, 0.45 * lightPool(p, vec2(0.86, 0.24), vec2(0.88, 1.15), 1.65));
    }

    float radial = smoothstep(0.48, 1.94, length(p));
    float vignetteFactor = 1.0 - 0.22 * uVignette * radial;
    float contrastCurve = mix(0.92, 1.08, uContrast);
    float tintLustre = mix(0.94, 1.06, uTint);
    vec3 linear = uBackground * 0.22 + color * (uIntensity * uBrightness * contrastCurve * tintLustre * vignetteFactor);
    vec3 lumWeights = vec3(0.2126, 0.7152, 0.0722);
    linear = gradeOklch(linear, uSaturation, uVibrance);
    linear *= 1.0 - 0.24 * uVeil;

    // Smooth perceptual highlight shoulder preserving >=4.5:1 white text contrast while allowing bloom glow
    float lum = dot(linear, lumWeights);
    float hiT = clamp((uHighlightShoulder - 1.0) / 0.5, 0.0, 1.0);
    float effLimit = uHighlightShoulder <= 1.0
      ? uLimit * (0.72 + 0.28 * uHighlightShoulder)
      : uLimit * (1.0 + 0.26 * hiT);
    float tailGain = uHighlightShoulder <= 1.0
      ? 0.05 + 0.17 * uHighlightShoulder
      : 0.22 + 0.14 * hiT;
    float rollK = 0.45 * hiT;
    if (lum > effLimit) {
      float excess = lum - effLimit;
      float compressed = effLimit + (excess * tailGain) / (1.0 + excess * rollK);
      linear *= compressed / max(0.00001, lum);
    }
    linear = clamp(linear, 0.0, 1.0);

    // Calibrated 35mm photographic emulsion grain in sRGB across shadows, mids, highlights & DPR
    vec3 srgb = linearToSrgb3(linear);
    if (uGrain > 0.0005) {
      float lumS = dot(srgb, lumWeights);
      vec3 gVec = opticalEmulsionGrain(gl_FragCoord.xy, uDpr, uTime);
      float toneWeight = mix(0.72, 1.18, smoothstep(0.03, 0.26, lumS)) * (1.0 - 0.16 * smoothstep(0.72, 0.96, lumS));
      float amp = (uGrain / 0.23) * 0.084 * toneWeight;
      srgb = clamp(srgb + gVec * amp, 0.0, 1.0);
    }

    gl_FragColor = vec4(srgbToLinear3(srgb), 1.0);
    #include <colorspace_fragment>
  }
`;
