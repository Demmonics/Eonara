/** Original artwork-space renderer controls; no third-party shader code. */
export const orbitNumbers = {
  rotationSpeed: ['Rotation speed', 0, 12, .05, '°/s'],
  scale: ['Artwork scale', .7, 3, .01, '×'],
  centerX: ['Rotation center X', 0, 1, .01, ''],
  centerY: ['Rotation center Y', 0, 1, .01, ''],
  orbital: ['Orbital movement', 0, .3, .005, ''],
  warpStrength: ['Warp strength', 0, .35, .005, ''],
  warpFrequency: ['Warp frequency', .3, 6, .05, ''],
  speed: ['Animation speed', 0, 3, .05, '×'],
  blurRadius: ['Artwork blur radius', 0, .25, .005, ' UV'],
  exposure: ['Exposure', -2, 2, .05, ' EV'],
  transitionMs: ['Artwork transition', 200, 5000, 50, ' ms'],
} as const;
export interface LiquidOrbitSettings {
  treatment: 'orbit' | 'fluid';
  direction: 'clockwise' | 'counterclockwise';
  quality: 'soft' | 'fine';
  pause: 'freeze' | 'continue';
  rotationSpeed: number; scale: number; centerX: number; centerY: number;
  orbital: number; warpStrength: number; warpFrequency: number; speed: number;
  blurRadius: number; exposure: number; transitionMs: number;
}
export const orbitDefaults: Readonly<LiquidOrbitSettings> = Object.freeze({
  treatment: 'fluid', direction: 'clockwise', quality: 'fine', pause: 'freeze',
  rotationSpeed: 1.8, scale: 1.12, centerX: .5, centerY: .5, orbital: .055,
  warpStrength: .115, warpFrequency: 2.3, speed: 1, blurRadius: .095,
  exposure: 0, transitionMs: 1600,
});
export const orbitPresets: Record<string, Readonly<LiquidOrbitSettings>> = {
  Velvet: { ...orbitDefaults, treatment: 'orbit', rotationSpeed: .65, orbital: .02, blurRadius: .125 },
  Flow: orbitDefaults,
  Chromatic: { ...orbitDefaults, rotationSpeed: 2.7, warpStrength: .19, orbital: .09, blurRadius: .07, exposure: .25 },
};
export function normalizeOrbit(input: unknown): LiquidOrbitSettings {
  const value = input && typeof input === 'object' ? input as Record<string, unknown> : {};
  const out = { ...orbitDefaults };
  for (const key of Object.keys(orbitNumbers) as (keyof typeof orbitNumbers)[]) {
    const n = value[key], [, min, max] = orbitNumbers[key];
    if (typeof n === 'number' && Number.isFinite(n)) out[key] = Math.max(min, Math.min(max, n));
  }
  for (const [key, choices] of Object.entries(orbitChoices)) {
    if (choices.some(([id]) => id === value[key])) Object.assign(out, { [key]: value[key] });
  }
  return out;
}
export const orbitChoices = {
  treatment: [['orbit', 'Orbit'], ['fluid', 'Fluid']],
  direction: [['clockwise', 'Clockwise'], ['counterclockwise', 'Counterclockwise']],
  quality: [['soft', 'Soft · 9 taps / axis'], ['fine', 'Fine · 17 taps / axis']],
  pause: [['freeze', 'Freeze with playback'], ['continue', 'Continue while paused']],
} as const;
export function exportOrbit(value: LiquidOrbitSettings): string {
  return JSON.stringify({ format: 'eonara-liquid-orbit', version: 1, values: normalizeOrbit(value) }, null, 2);
}
export function decodeOrbit(json: string): LiquidOrbitSettings | undefined {
  if (json.length > 16384) return;
  try {
    const p = JSON.parse(json);
    if (p.format === 'eonara-liquid-orbit' && p.version === 1) return normalizeOrbit(p.values);
  } catch { /* invalid presets do not alter settings */ }
}
