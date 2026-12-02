export type Vec3 = readonly [number, number, number];
export type Lab = Vec3;
export type Lch = Vec3;

export const clamp = (value: number, min = 0, max = 1): number =>
  Math.min(max, Math.max(min, value));
export const srgbToLinear = (v: number): number =>
  v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
export const linearToSrgb = (v: number): number =>
  v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;

export function linearToLab(r: number, g: number, b: number): Lab {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export function rgbToLab(r: number, g: number, b: number): Lab {
  return linearToLab(srgbToLinear(r), srgbToLinear(g), srgbToLinear(b));
}

export function labToLinear([L, a, b]: Lab): Vec3 {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

export function labToLch([L, a, b]: Lab): Lch {
  return [L, Math.hypot(a, b), Math.atan2(b, a)];
}

export function lchToLab([L, C, h]: Lch): Lab {
  return [L, C * Math.cos(h), C * Math.sin(h)];
}

const inGamut = ([r, g, b]: Vec3): boolean =>
  r >= -1e-7 && r <= 1.0000001 && g >= -1e-7 && g <= 1.0000001 && b >= -1e-7 && b <= 1.0000001;

export function maxChromaAt(L: number, cosH: number, sinH: number): number {
  const clampedL = clamp(L);
  if (clampedL <= 1e-6 || clampedL >= 1 - 1e-6) return 0;
  let low = 0;
  let high = 0.45;
  for (let i = 0; i < 14; i++) {
    const mid = (low + high) * 0.5;
    if (inGamut(labToLinear([clampedL, cosH * mid, sinH * mid]))) low = mid;
    else high = mid;
  }
  return low;
}

const smooth01 = (t: number) => {
  const x = clamp(t);
  return x * x * (3 - 2 * x);
};

/**
 * Perceptual OKLCH vibrance boost + soft-knee sRGB gamut compression + highlight shoulder.
 * Neutral controls (saturation = 1, vibrance = 1, highlightShoulder = 1) preserve in-gamut
 * linear RGB exactly while ensuring zero out-of-gamut clipping under extreme saturation/vibrance.
 */
export function gradeLinearOklch(
  linear: Vec3,
  saturation = 1,
  vibrance = 1,
  highlightShoulder = 1,
  limit = 0.21,
): Vec3 {
  const safeSat = clamp(Number.isFinite(saturation) ? saturation : 1, 0, 1.5);
  const safeVib = clamp(Number.isFinite(vibrance) ? vibrance : 1, 0, 1.5);
  const safeShoulder = clamp(Number.isFinite(highlightShoulder) ? highlightShoulder : 1, 0, 1.5);
  const neutralGrade = Math.abs(safeSat - 1) < 1e-6 && Math.abs(safeVib - 1) < 1e-6;

  let r = linear[0];
  let g = linear[1];
  let b = linear[2];

  if (!neutralGrade || !inGamut(linear)) {
    const [rawL, a, bLab] = linearToLab(Math.max(0, r), Math.max(0, g), Math.max(0, b));
    const L = clamp(rawL);
    const C = Math.hypot(a, bLab);
    const boost = Math.max(0, safeSat + (safeVib - 1) * (1 - Math.min(1, C / 0.16)));
    const cReq = C * boost;
    if (cReq > 1e-6 && C > 1e-7 && L > 1e-6 && L < 1 - 1e-6) {
      const cosH = a / C;
      const sinH = bLab / C;
      const cMax = maxChromaAt(L, cosH, sinH);
      const threshold = 0.65 * cMax;
      const t = Math.max(0, cReq - threshold) / (0.35 * cMax + 1e-4);
      const cKnee = cReq <= threshold ? cReq : threshold + (0.98 * cMax - threshold) * Math.tanh(t);
      const kneeEngage = smooth01(Math.max(0, boost - 1) / 0.12);
      const cSafe = Math.min(cReq, cMax) * (1 - kneeEngage) + cKnee * kneeEngage;
      const out = labToLinear([L, cosH * cSafe, sinH * cSafe]);
      r = clamp(out[0]);
      g = clamp(out[1]);
      b = clamp(out[2]);
    } else {
      const out = labToLinear([L, 0, 0]);
      r = clamp(out[0]);
      g = clamp(out[1]);
      b = clamp(out[2]);
    }
  }

  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const tHi = safeShoulder > 1 ? (safeShoulder - 1) / 0.5 : 0;
  const effLimit = safeShoulder <= 1
    ? limit * (0.72 + 0.28 * safeShoulder)
    : limit * (1 + 0.26 * tHi);
  const tailGain = safeShoulder <= 1
    ? 0.05 + 0.17 * safeShoulder
    : 0.22 + 0.14 * tHi;
  const rollK = 0.45 * tHi;
  if (lum > effLimit) {
    const excess = lum - effLimit;
    const compressed = effLimit + (excess * tailGain) / (1 + excess * rollK);
    const scale = compressed / Math.max(1e-5, lum);
    r *= scale;
    g *= scale;
    b *= scale;
  }

  return [clamp(r), clamp(g), clamp(b)];
}

export function labToHex([sourceL, a, b]: Lab): string {
  const L = clamp(sourceL);
  let rgb = labToLinear([L, a, b]);
  if (!inGamut(rgb)) {
    let low = 0;
    let high = 1;
    for (let i = 0; i < 14; i++) {
      const mid = (low + high) / 2;
      if (inGamut(labToLinear([L, a * mid, b * mid]))) low = mid;
      else high = mid;
    }
    rgb = labToLinear([L, a * low, b * low]);
  }
  return '#' + rgb.map(v => Math.round(clamp(linearToSrgb(v)) * 255).toString(16).padStart(2, '0')).join('');
}

export function normalizeHex(value: string): string | undefined {
  const clean = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(clean)) return clean;
  if (/^#[0-9a-f]{3}$/.test(clean)) return `#${clean[1]}${clean[1]}${clean[2]}${clean[2]}${clean[3]}${clean[3]}`;
  return undefined;
}

function hexChannels(hex: string): Vec3 {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

export function hexToLab(hex: string): Lab {
  return rgbToLab(...hexChannels(hex));
}

export function luminance(hex: string): number {
  const [r, g, b] = hexChannels(hex);
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}

export function contrast(a: string, b: string): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

export const chroma = ([, a, b]: Lab): number => Math.hypot(a, b);
export const distance2 = (a: Lab, b: Lab): number =>
  (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
export const mixLab = (a: Lab, b: Lab, t: number): Lab =>
  [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Raise lightness, preserving hue where the sRGB gamut permits it. */
export function lightText(color: Lab, bg: string, surface: string, ratio: number): string {
  const fits = (hex: string) => contrast(hex, bg) >= ratio && contrast(hex, surface) >= ratio;
  const original = labToHex(color);
  if (fits(original)) return original;
  let min = color[0];
  let max = 1;
  for (let i = 0; i < 14; i++) {
    const mid = (min + max) / 2;
    if (fits(labToHex([mid, color[1], color[2]]))) max = mid;
    else min = mid;
  }
  return labToHex([max, color[1], color[2]]);
}
