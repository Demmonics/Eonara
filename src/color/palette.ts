import { chroma, clamp, hexToLab, labToHex, lightText, mixLab, normalizeHex } from './oklab';
import type { Lab } from './oklab';

export interface DynamicPalette {
  readonly primary: string;
  readonly secondary: string;
  readonly accent: string;
  readonly background: string;
  readonly surface: string;
  readonly foreground: string;
  readonly mutedForeground: string;
}

export const paletteRoles = [
  'primary', 'secondary', 'accent', 'background', 'surface', 'foreground', 'mutedForeground',
] as const satisfies readonly (keyof DynamicPalette)[];

function tone(lab: Lab, L: number, scale: number, limit: number): Lab {
  const multiplier = Math.min(scale, limit / Math.max(1e-6, chroma(lab)));
  return [L, lab[1] * multiplier, lab[2] * multiplier];
}

export function semanticPalette(primary: Lab, secondary: Lab, accent: Lab, manual = false): DynamicPalette {
  const ground = mixLab(primary, secondary, 0.22);
  const background = labToHex(tone(ground, 0.15 + ground[0] * 0.045, 0.28, 0.036));
  const surface = labToHex(tone(ground, 0.24 + ground[0] * 0.045, 0.27, 0.045));
  return Object.freeze({
    primary: labToHex(manual ? primary : tone(primary, clamp(primary[0], 0.31, 0.79), 1, 0.21)),
    secondary: labToHex(manual ? secondary : tone(secondary, clamp(secondary[0], 0.36, 0.82), 1, 0.20)),
    accent: lightText(manual ? accent : tone(accent, clamp(accent[0], 0.69, 0.86), 1, 0.22), background, surface, 4.5),
    background,
    surface,
    foreground: lightText([0.956, 0, 0], background, surface, 7),
    mutedForeground: lightText(tone(secondary, 0.73, 0.27, 0.037), background, surface, 4.5),
  });
}

const fallbackColors = ['#545f8c', '#746887', '#b2afdb'] as const;
export const defaultPalette: DynamicPalette = semanticPalette(
  hexToLab(fallbackColors[0]), hexToLab(fallbackColors[1]), hexToLab(fallbackColors[2]), true,
);

export function manualPalette(primary: string, secondary: string, accent: string): DynamicPalette {
  return semanticPalette(
    hexToLab(normalizeHex(primary) ?? fallbackColors[0]),
    hexToLab(normalizeHex(secondary) ?? fallbackColors[1]),
    hexToLab(normalizeHex(accent) ?? fallbackColors[2]),
    true,
  );
}

const styleSeedSwatches: Record<string, readonly [string, string, string]> = {
  ship: ['#0756c7', '#00b5dd', '#ffb34e'],
  'ship-visual': ['#244bd2', '#924be0', '#ff887c'],
  fisheye: ['#3b5a8c', '#a21559', '#9e5a38'],
  visual: ['#007b64', '#10bb9e', '#f4d074'],
  'fisheye-visual': ['#77716a', '#c49a32', '#a67a26'],
  codestyle: ['#153d9d', '#267bdd', '#f99554'],
  'codestyle-visual': ['#5726b4', '#ad4deb', '#ff8cc4'],
  ink: ['#651d42', '#c64260', '#f7a183'],
  'book-writing': ['#86532c', '#ca9a59', '#ffe0a0'],
  'handwriting-pen': ['#a34a35', '#df9664', '#ffe2a3'],
  branches: ['#086244', '#18ae78', '#95efc2'],
  web: ['#8b401d', '#db8a36', '#ffd18b'],
  'traumatizing-spider': ['#481c37', '#86343e', '#ed743f'],
  constellation: ['#32248f', '#784cd0', '#8ed4ff'],
  'orbit-360': ['#4331b7', '#2b8cd7', '#ef72e1'],
  'message-thread': ['#174fac', '#3e9be5', '#b7acff'],
  payments: ['#62234d', '#bc6886', '#f9d7a1'],
  'map-journey': ['#007c87', '#17b3b1', '#e8c178'],
  notifications: ['#2458d5', '#8557e7', '#78e8f4'],
};

const demoStyleCache = new Map<string, DynamicPalette>();

export function demoStylePalette(styleId: string): DynamicPalette {
  const cached = demoStyleCache.get(styleId);
  if (cached) return cached;
  const seed = styleSeedSwatches[styleId];
  const palette = seed ? semanticPalette(hexToLab(seed[0]), hexToLab(seed[1]), hexToLab(seed[2]), true) : defaultPalette;
  demoStyleCache.set(styleId, palette);
  return palette;
}
