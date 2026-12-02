import { clamp } from './timeline'

export interface StrokeVertex {
  readonly x: number
  readonly y: number
  readonly s: number
  readonly angle: number
  readonly curvature: number
}

export interface SampledStroke {
  readonly vertices: readonly StrokeVertex[]
  readonly length: number
}

export interface GlyphStrokes {
  readonly advance: number
  readonly strokes: readonly SampledStroke[]
}

export interface WordStrokePlan {
  readonly totalAdvance: number
  readonly strokes: readonly {
    readonly glyphChar: string
    readonly strokeIndex: number
    readonly vertices: readonly StrokeVertex[]
    readonly length: number
    readonly tStart: number
    readonly tEnd: number
  }[]
}

const RAW_GLYPHS: Record<string, { adv: number; d: readonly string[] }> = {
  // Lowercase cursive-inspired editorial script (baseline y=0, x-height y=0.52, ascender y=0.86, descender y=-0.32)
  a: { adv: 0.56, d: ['M 0.45 0.43 C 0.34 0.56 0.14 0.53 0.08 0.32 C 0.03 0.13 0.12 -0.02 0.28 0.01 C 0.39 0.03 0.45 0.19 0.47 0.47 L 0.46 0.10 C 0.46 0.00 0.51 -0.02 0.56 0.06'] },
  b: { adv: 0.54, d: ['M 0.13 0.86 C 0.13 0.56 0.12 0.20 0.13 0.02 C 0.22 -0.03 0.42 0.01 0.47 0.21 C 0.51 0.41 0.37 0.55 0.14 0.43'] },
  c: { adv: 0.48, d: ['M 0.43 0.43 C 0.33 0.56 0.14 0.52 0.08 0.31 C 0.03 0.10 0.16 -0.04 0.35 0.01 C 0.41 0.03 0.45 0.07 0.47 0.11'] },
  d: { adv: 0.58, d: ['M 0.45 0.42 C 0.34 0.55 0.14 0.53 0.08 0.32 C 0.03 0.12 0.13 -0.03 0.30 0.01 C 0.42 0.04 0.47 0.25 0.47 0.86 L 0.46 0.09 C 0.46 -0.01 0.52 -0.02 0.57 0.07'] },
  e: { adv: 0.50, d: ['M 0.09 0.28 Q 0.36 0.31 0.44 0.41 C 0.45 0.53 0.26 0.57 0.14 0.44 C 0.04 0.31 0.06 0.06 0.22 0.00 C 0.34 -0.03 0.43 0.03 0.48 0.11'] },
  f: { adv: 0.42, d: ['M 0.38 0.79 C 0.31 0.88 0.21 0.86 0.20 0.68 L 0.19 -0.14 C 0.19 -0.28 0.12 -0.32 0.06 -0.26', 'M 0.06 0.50 Q 0.21 0.53 0.37 0.49'] },
  g: { adv: 0.57, d: ['M 0.46 0.44 C 0.34 0.56 0.14 0.54 0.09 0.34 C 0.04 0.13 0.15 -0.01 0.32 0.02 C 0.43 0.05 0.47 0.21 0.48 0.47 L 0.47 -0.14 C 0.46 -0.32 0.32 -0.37 0.19 -0.30 C 0.11 -0.25 0.15 -0.11 0.29 -0.04 L 0.54 0.08'] },
  h: { adv: 0.56, d: ['M 0.13 0.86 C 0.12 0.56 0.12 0.22 0.12 0.01 C 0.14 0.28 0.26 0.54 0.40 0.51 C 0.47 0.48 0.47 0.24 0.46 0.08 C 0.46 0.00 0.51 -0.01 0.55 0.07'] },
  i: { adv: 0.30, d: ['M 0.15 0.51 C 0.14 0.32 0.14 0.14 0.15 0.04 C 0.16 -0.02 0.23 -0.01 0.27 0.06', 'M 0.15 0.73 C 0.18 0.75 0.20 0.72 0.17 0.69 C 0.14 0.67 0.13 0.71 0.15 0.73'] },
  j: { adv: 0.32, d: ['M 0.22 0.51 L 0.21 -0.14 C 0.20 -0.31 0.10 -0.36 0.03 -0.28', 'M 0.22 0.73 C 0.25 0.75 0.27 0.72 0.24 0.69 C 0.21 0.67 0.20 0.71 0.22 0.73'] },
  k: { adv: 0.52, d: ['M 0.13 0.86 L 0.12 0.00', 'M 0.43 0.51 Q 0.26 0.35 0.14 0.25 Q 0.31 0.16 0.48 0.01'] },
  l: { adv: 0.28, d: ['M 0.14 0.86 C 0.14 0.56 0.13 0.20 0.14 0.05 C 0.15 -0.02 0.22 -0.01 0.26 0.06'] },
  m: { adv: 0.78, d: ['M 0.10 0.51 L 0.09 0.00 C 0.11 0.30 0.22 0.54 0.33 0.51 C 0.41 0.48 0.41 0.20 0.41 0.00 C 0.43 0.30 0.54 0.54 0.64 0.51 C 0.71 0.48 0.70 0.22 0.70 0.07 C 0.70 -0.01 0.74 -0.01 0.77 0.06'] },
  n: { adv: 0.55, d: ['M 0.11 0.51 L 0.10 0.00 C 0.13 0.31 0.26 0.54 0.39 0.51 C 0.47 0.48 0.46 0.22 0.46 0.07 C 0.46 -0.01 0.51 -0.01 0.54 0.06'] },
  o: { adv: 0.53, d: ['M 0.41 0.44 C 0.32 0.56 0.15 0.54 0.09 0.35 C 0.03 0.15 0.13 -0.03 0.29 0.00 C 0.44 0.02 0.50 0.22 0.44 0.41 C 0.42 0.46 0.37 0.49 0.31 0.46'] },
  p: { adv: 0.55, d: ['M 0.13 0.51 L 0.12 -0.32', 'M 0.13 0.37 C 0.23 0.54 0.42 0.54 0.47 0.32 C 0.51 0.12 0.37 -0.03 0.14 0.06'] },
  q: { adv: 0.57, d: ['M 0.45 0.44 C 0.34 0.55 0.14 0.53 0.08 0.32 C 0.03 0.13 0.13 -0.02 0.31 0.01 C 0.42 0.03 0.46 0.18 0.46 0.50 L 0.46 -0.32 C 0.46 -0.26 0.50 -0.18 0.54 -0.12'] },
  r: { adv: 0.40, d: ['M 0.11 0.51 L 0.10 0.00 C 0.13 0.30 0.22 0.52 0.36 0.51 C 0.39 0.50 0.40 0.47 0.39 0.44'] },
  s: { adv: 0.44, d: ['M 0.38 0.45 C 0.29 0.55 0.11 0.53 0.10 0.40 C 0.09 0.29 0.26 0.27 0.35 0.20 C 0.44 0.12 0.38 -0.02 0.21 0.00 C 0.13 0.01 0.09 0.06 0.07 0.11'] },
  t: { adv: 0.38, d: ['M 0.20 0.82 C 0.19 0.54 0.18 0.22 0.19 0.07 C 0.20 -0.02 0.30 -0.03 0.37 0.05', 'M 0.05 0.52 Q 0.20 0.55 0.36 0.52'] },
  u: { adv: 0.55, d: ['M 0.11 0.51 L 0.11 0.14 C 0.12 -0.02 0.29 -0.04 0.44 0.16 L 0.45 0.51 L 0.45 0.08 C 0.46 -0.01 0.50 -0.01 0.54 0.06'] },
  v: { adv: 0.50, d: ['M 0.08 0.51 Q 0.18 0.22 0.25 0.00 Q 0.34 0.24 0.44 0.51'] },
  w: { adv: 0.72, d: ['M 0.07 0.51 Q 0.15 0.22 0.21 0.00 Q 0.29 0.26 0.36 0.48 Q 0.44 0.24 0.51 0.00 Q 0.58 0.24 0.66 0.51'] },
  x: { adv: 0.50, d: ['M 0.09 0.51 L 0.43 0.00', 'M 0.42 0.51 L 0.09 0.00'] },
  y: { adv: 0.54, d: ['M 0.10 0.51 L 0.11 0.14 C 0.12 -0.02 0.30 -0.03 0.44 0.18 L 0.45 0.51 L 0.44 -0.15 C 0.43 -0.32 0.29 -0.37 0.16 -0.30 C 0.09 -0.25 0.13 -0.12 0.27 -0.04 L 0.51 0.08'] },
  z: { adv: 0.46, d: ['M 0.08 0.51 L 0.41 0.51 L 0.08 0.01 L 0.42 0.01'] },

  // Uppercase capitals
  A: { adv: 0.68, d: ['M 0.07 0.00 Q 0.22 0.45 0.34 0.86 Q 0.46 0.45 0.61 0.00', 'M 0.16 0.29 L 0.51 0.29'] },
  B: { adv: 0.62, d: ['M 0.13 0.86 L 0.13 0.00', 'M 0.13 0.86 C 0.56 0.86 0.58 0.48 0.13 0.46 C 0.61 0.45 0.61 0.00 0.13 0.00'] },
  C: { adv: 0.62, d: ['M 0.54 0.72 C 0.43 0.90 0.16 0.89 0.09 0.52 C 0.03 0.16 0.19 -0.03 0.44 0.01 C 0.50 0.03 0.55 0.09 0.57 0.16'] },
  D: { adv: 0.64, d: ['M 0.13 0.86 L 0.13 0.00', 'M 0.13 0.86 C 0.62 0.86 0.64 0.00 0.13 0.00'] },
  E: { adv: 0.56, d: ['M 0.13 0.86 L 0.13 0.00', 'M 0.13 0.86 L 0.49 0.86', 'M 0.13 0.45 L 0.43 0.45', 'M 0.13 0.00 L 0.50 0.00'] },
  F: { adv: 0.54, d: ['M 0.13 0.86 L 0.13 0.00', 'M 0.13 0.86 L 0.49 0.86', 'M 0.13 0.45 L 0.42 0.45'] },
  G: { adv: 0.66, d: ['M 0.56 0.72 C 0.44 0.90 0.16 0.89 0.09 0.51 C 0.03 0.15 0.21 -0.03 0.45 0.01 C 0.54 0.03 0.58 0.13 0.58 0.36 L 0.36 0.36'] },
  H: { adv: 0.66, d: ['M 0.13 0.86 L 0.13 0.00', 'M 0.53 0.86 L 0.53 0.00', 'M 0.13 0.45 L 0.53 0.45'] },
  I: { adv: 0.32, d: ['M 0.16 0.86 L 0.16 0.00'] },
  J: { adv: 0.48, d: ['M 0.37 0.86 L 0.36 0.20 C 0.35 0.00 0.19 -0.04 0.08 0.09'] },
  K: { adv: 0.60, d: ['M 0.13 0.86 L 0.13 0.00', 'M 0.52 0.86 L 0.14 0.41 L 0.54 0.00'] },
  L: { adv: 0.54, d: ['M 0.13 0.86 L 0.13 0.00 L 0.48 0.01'] },
  M: { adv: 0.78, d: ['M 0.11 0.00 L 0.13 0.86 L 0.39 0.16 L 0.65 0.86 L 0.67 0.00'] },
  N: { adv: 0.66, d: ['M 0.13 0.00 L 0.13 0.86 L 0.53 0.00 L 0.53 0.86'] },
  O: { adv: 0.68, d: ['M 0.36 0.87 C 0.13 0.86 0.07 0.55 0.08 0.33 C 0.10 0.04 0.25 -0.02 0.42 0.01 C 0.60 0.05 0.63 0.42 0.57 0.69 C 0.53 0.82 0.45 0.87 0.36 0.87'] },
  P: { adv: 0.58, d: ['M 0.13 0.86 L 0.13 0.00', 'M 0.13 0.86 C 0.57 0.86 0.58 0.43 0.13 0.43'] },
  Q: { adv: 0.68, d: ['M 0.36 0.87 C 0.13 0.86 0.07 0.55 0.08 0.33 C 0.10 0.04 0.25 -0.02 0.42 0.01 C 0.60 0.05 0.63 0.42 0.57 0.69 C 0.53 0.82 0.45 0.87 0.36 0.87', 'M 0.38 0.18 Q 0.50 0.06 0.62 -0.07'] },
  R: { adv: 0.60, d: ['M 0.13 0.86 L 0.13 0.00', 'M 0.13 0.86 C 0.56 0.86 0.56 0.43 0.13 0.43 L 0.53 0.00'] },
  S: { adv: 0.56, d: ['M 0.48 0.74 C 0.38 0.90 0.12 0.89 0.11 0.68 C 0.10 0.49 0.33 0.45 0.45 0.33 C 0.57 0.20 0.47 -0.02 0.24 0.00 C 0.14 0.01 0.09 0.08 0.07 0.15'] },
  T: { adv: 0.58, d: ['M 0.29 0.86 L 0.29 0.00', 'M 0.05 0.86 Q 0.29 0.88 0.53 0.86'] },
  U: { adv: 0.64, d: ['M 0.12 0.86 L 0.12 0.26 C 0.13 -0.04 0.51 -0.04 0.52 0.26 L 0.52 0.86'] },
  V: { adv: 0.62, d: ['M 0.07 0.86 L 0.31 0.00 L 0.55 0.86'] },
  W: { adv: 0.86, d: ['M 0.06 0.86 L 0.23 0.00 L 0.43 0.66 L 0.63 0.00 L 0.80 0.86'] },
  X: { adv: 0.60, d: ['M 0.09 0.86 L 0.51 0.00', 'M 0.51 0.86 L 0.09 0.00'] },
  Y: { adv: 0.58, d: ['M 0.07 0.86 L 0.29 0.42 L 0.51 0.86', 'M 0.29 0.42 L 0.29 0.00'] },
  Z: { adv: 0.58, d: ['M 0.08 0.86 L 0.50 0.86 L 0.08 0.00 L 0.51 0.00'] },

  // Digits & Punctuation
  '0': { adv: 0.54, d: ['M 0.27 0.84 C 0.08 0.84 0.06 0.42 0.08 0.22 C 0.10 0.00 0.28 -0.02 0.40 0.04 C 0.49 0.11 0.50 0.48 0.44 0.72 C 0.40 0.81 0.34 0.84 0.27 0.84'] },
  '1': { adv: 0.38, d: ['M 0.10 0.70 L 0.22 0.84 L 0.22 0.00'] },
  '2': { adv: 0.52, d: ['M 0.09 0.68 C 0.18 0.88 0.47 0.84 0.44 0.58 C 0.41 0.36 0.16 0.16 0.07 0.00 L 0.46 0.00'] },
  '3': { adv: 0.52, d: ['M 0.10 0.74 C 0.24 0.90 0.47 0.78 0.42 0.56 C 0.39 0.46 0.27 0.44 0.20 0.44 C 0.39 0.43 0.48 0.22 0.41 0.07 C 0.34 -0.04 0.15 -0.02 0.08 0.10'] },
  '4': { adv: 0.54, d: ['M 0.38 0.84 L 0.07 0.26 L 0.48 0.26', 'M 0.38 0.84 L 0.38 0.00'] },
  '5': { adv: 0.52, d: ['M 0.42 0.84 L 0.13 0.84 L 0.11 0.48 C 0.36 0.52 0.48 0.32 0.42 0.10 C 0.36 -0.04 0.15 -0.02 0.08 0.08'] },
  '6': { adv: 0.52, d: ['M 0.40 0.80 C 0.21 0.90 0.07 0.62 0.08 0.28 C 0.09 0.00 0.28 -0.04 0.41 0.06 C 0.51 0.17 0.44 0.46 0.22 0.44 C 0.13 0.42 0.09 0.32 0.08 0.24'] },
  '7': { adv: 0.50, d: ['M 0.07 0.84 L 0.44 0.84 L 0.18 0.00'] },
  '8': { adv: 0.52, d: ['M 0.27 0.44 C 0.08 0.48 0.09 0.84 0.27 0.84 C 0.45 0.84 0.45 0.48 0.26 0.44 C 0.06 0.40 0.06 0.00 0.26 0.00 C 0.46 0.00 0.46 0.40 0.27 0.44'] },
  '9': { adv: 0.52, d: ['M 0.44 0.56 C 0.42 0.80 0.23 0.88 0.12 0.72 C 0.05 0.56 0.15 0.36 0.32 0.40 C 0.41 0.42 0.44 0.54 0.44 0.70 L 0.39 0.00'] },
  '.': { adv: 0.22, d: ['M 0.10 0.06 C 0.13 0.07 0.14 0.03 0.11 0.01 C 0.08 0.01 0.08 0.05 0.10 0.06'] },
  ',': { adv: 0.22, d: ['M 0.12 0.07 Q 0.11 -0.06 0.05 -0.14'] },
  '!': { adv: 0.24, d: ['M 0.12 0.86 L 0.12 0.24', 'M 0.11 0.06 C 0.14 0.07 0.15 0.03 0.12 0.01 C 0.09 0.01 0.09 0.05 0.11 0.06'] },
  '?': { adv: 0.44, d: ['M 0.09 0.70 C 0.16 0.88 0.40 0.86 0.38 0.65 C 0.37 0.50 0.22 0.44 0.22 0.26', 'M 0.21 0.06 C 0.24 0.07 0.25 0.03 0.22 0.01 C 0.19 0.01 0.19 0.05 0.21 0.06'] },
  ':': { adv: 0.24, d: ['M 0.12 0.44 L 0.12 0.40', 'M 0.12 0.06 L 0.12 0.02'] },
  ';': { adv: 0.24, d: ['M 0.12 0.44 L 0.12 0.40', 'M 0.12 0.07 Q 0.11 -0.06 0.05 -0.14'] },
  "'": { adv: 0.20, d: ['M 0.11 0.84 Q 0.10 0.70 0.06 0.62'] },
  '’': { adv: 0.20, d: ['M 0.11 0.84 Q 0.10 0.70 0.06 0.62'] },
  '‘': { adv: 0.20, d: ['M 0.08 0.84 Q 0.07 0.70 0.12 0.62'] },
  '"': { adv: 0.34, d: ['M 0.10 0.84 L 0.08 0.63', 'M 0.23 0.84 L 0.21 0.63'] },
  '“': { adv: 0.34, d: ['M 0.10 0.84 L 0.08 0.63', 'M 0.23 0.84 L 0.21 0.63'] },
  '”': { adv: 0.34, d: ['M 0.10 0.84 L 0.08 0.63', 'M 0.23 0.84 L 0.21 0.63'] },
  '-': { adv: 0.34, d: ['M 0.06 0.32 L 0.28 0.32'] },
  '–': { adv: 0.46, d: ['M 0.06 0.32 L 0.40 0.32'] },
  '—': { adv: 0.60, d: ['M 0.05 0.32 L 0.55 0.32'] },
  '…': { adv: 0.66, d: ['M 0.11 0.06 L 0.11 0.02', 'M 0.33 0.06 L 0.33 0.02', 'M 0.55 0.06 L 0.55 0.02'] },
  '(': { adv: 0.30, d: ['M 0.22 0.88 C 0.07 0.58 0.07 0.22 0.22 -0.08'] },
  ')': { adv: 0.30, d: ['M 0.08 0.88 C 0.23 0.58 0.23 0.22 0.08 -0.08'] },
  '[': { adv: 0.30, d: ['M 0.22 0.88 L 0.10 0.88 L 0.10 -0.08 L 0.22 -0.08'] },
  ']': { adv: 0.30, d: ['M 0.08 0.88 L 0.20 0.88 L 0.20 -0.08 L 0.08 -0.08'] },
  '/': { adv: 0.42, d: ['M 0.08 -0.04 L 0.34 0.88'] },
  '+': { adv: 0.48, d: ['M 0.24 0.62 L 0.24 0.12', 'M 0.06 0.37 L 0.42 0.37'] },
  '=': { adv: 0.48, d: ['M 0.06 0.46 L 0.42 0.46', 'M 0.06 0.24 L 0.42 0.24'] },
  '*': { adv: 0.40, d: ['M 0.20 0.80 L 0.20 0.46', 'M 0.06 0.72 L 0.34 0.54', 'M 0.34 0.72 L 0.06 0.54'] },
  '_': { adv: 0.50, d: ['M 0.04 -0.10 L 0.46 -0.10'] },
  '#': { adv: 0.56, d: ['M 0.18 0.80 L 0.12 0.04', 'M 0.42 0.80 L 0.36 0.04', 'M 0.05 0.54 L 0.50 0.54', 'M 0.04 0.28 L 0.49 0.28'] },
  '%': { adv: 0.66, d: ['M 0.16 0.76 C 0.06 0.76 0.06 0.56 0.16 0.56 C 0.26 0.56 0.26 0.76 0.16 0.76', 'M 0.50 0.00 L 0.14 0.84', 'M 0.48 0.24 C 0.38 0.24 0.38 0.04 0.48 0.04 C 0.58 0.04 0.58 0.24 0.48 0.24'] },
  '&': { adv: 0.62, d: ['M 0.52 0.00 L 0.16 0.48 C 0.08 0.64 0.18 0.86 0.33 0.82 C 0.44 0.78 0.38 0.54 0.18 0.38 C 0.04 0.24 0.06 0.00 0.27 0.00 C 0.40 0.00 0.50 0.14 0.55 0.30'] },
}

const ACCENT_MARKS: Record<string, readonly string[]> = {
  '\u0301': ['M 0.22 0.72 L 0.33 0.84'], // acute
  '\u0300': ['M 0.33 0.72 L 0.22 0.84'], // grave
  '\u0302': ['M 0.16 0.72 L 0.27 0.83 L 0.38 0.72'], // circumflex
  '\u0308': [ // diaeresis (paired dots)
    'M 0.17 0.75 C 0.19 0.77 0.21 0.73 0.18 0.71 C 0.15 0.70 0.15 0.74 0.17 0.75',
    'M 0.33 0.75 C 0.35 0.77 0.37 0.73 0.34 0.71 C 0.31 0.70 0.31 0.74 0.33 0.75',
  ],
  '\u0303': ['M 0.14 0.74 Q 0.22 0.82 0.28 0.74 Q 0.35 0.68 0.42 0.76'], // tilde
  '\u0304': ['M 0.14 0.75 L 0.40 0.75'], // macron
  '\u030a': ['M 0.27 0.84 C 0.20 0.84 0.20 0.72 0.27 0.72 C 0.34 0.72 0.34 0.84 0.27 0.84'], // ring above
  '\u0327': ['M 0.26 -0.02 Q 0.32 -0.10 0.22 -0.16'], // cedilla
}

function parsePathTokens(d: string): (string | number)[] {
  const out: (string | number)[] = []
  const re = /[MLQCmlqc]|[-+]?\d*\.?\d+/g
  let m: RegExpExecArray | null
  while ((m = re.exec(d)) !== null) {
    const tok = m[0]
    if (/^[MLQCmlqc]$/.test(tok)) out.push(tok)
    else out.push(parseFloat(tok))
  }
  return out
}

function samplePath(d: string, stepsPerSeg = 10): SampledStroke {
  const tokens = parsePathTokens(d)
  const rawPts: { x: number; y: number }[] = []
  let i = 0
  let cx = 0
  let cy = 0
  const pushPt = (x: number, y: number) => {
    const prev = rawPts[rawPts.length - 1]
    if (!prev || Math.hypot(x - prev.x, y - prev.y) > 1e-4) {
      rawPts.push({ x, y })
    }
  }
  while (i < tokens.length) {
    const cmd = String(tokens[i++])
    if (cmd === 'M') {
      cx = Number(tokens[i++]); cy = Number(tokens[i++])
      pushPt(cx, cy)
    } else if (cmd === 'L') {
      const x1 = Number(tokens[i++]), y1 = Number(tokens[i++])
      const steps = 6
      for (let s = 1; s <= steps; s++) {
        const t = s / steps
        pushPt(cx + (x1 - cx) * t, cy + (y1 - cy) * t)
      }
      cx = x1; cy = y1
    } else if (cmd === 'Q') {
      const qx = Number(tokens[i++]), qy = Number(tokens[i++])
      const x1 = Number(tokens[i++]), y1 = Number(tokens[i++])
      for (let s = 1; s <= stepsPerSeg; s++) {
        const t = s / stepsPerSeg
        const u = 1 - t
        pushPt(u * u * cx + 2 * u * t * qx + t * t * x1, u * u * cy + 2 * u * t * qy + t * t * y1)
      }
      cx = x1; cy = y1
    } else if (cmd === 'C') {
      const x1 = Number(tokens[i++]), y1 = Number(tokens[i++])
      const x2 = Number(tokens[i++]), y2 = Number(tokens[i++])
      const x3 = Number(tokens[i++]), y3 = Number(tokens[i++])
      for (let s = 1; s <= stepsPerSeg; s++) {
        const t = s / stepsPerSeg
        const u = 1 - t
        pushPt(
          u * u * u * cx + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3,
          u * u * u * cy + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3,
        )
      }
      cx = x3; cy = y3
    }
  }
  if (rawPts.length === 1) {
    rawPts.push({ x: rawPts[0].x + 0.012, y: rawPts[0].y + 0.008 })
  }
  const cumS: number[] = [0]
  for (let k = 1; k < rawPts.length; k++) {
    cumS.push(cumS[k - 1] + Math.hypot(rawPts[k].x - rawPts[k - 1].x, rawPts[k].y - rawPts[k - 1].y))
  }
  const totalLen = Math.max(1e-4, cumS[cumS.length - 1])
  const angles = rawPts.map((pt, idx) => {
    const p0 = rawPts[Math.max(0, idx - 1)]
    const p1 = rawPts[Math.min(rawPts.length - 1, idx + 1)]
    return Math.atan2(p1.y - p0.y, p1.x - p0.x)
  })
  const vertices: StrokeVertex[] = rawPts.map((pt, idx) => {
    const a0 = angles[Math.max(0, idx - 1)]
    const a1 = angles[Math.min(angles.length - 1, idx + 1)]
    let da = a1 - a0
    while (da > Math.PI) da -= Math.PI * 2
    while (da < -Math.PI) da += Math.PI * 2
    const ds = Math.max(0.015, cumS[Math.min(cumS.length - 1, idx + 1)] - cumS[Math.max(0, idx - 1)])
    const curv = clamp(Math.abs(da) / (ds * 12), 0, 1)
    return { x: pt.x, y: pt.y, s: cumS[idx], angle: angles[idx], curvature: curv }
  })
  return { vertices, length: totalLen }
}

const compiledCache = new Map<string, GlyphStrokes>()
const accentCache = new Map<string, readonly SampledStroke[]>()

function getCompiledGlyph(ch: string): GlyphStrokes | undefined {
  let g = compiledCache.get(ch)
  if (g) return g
  const raw = RAW_GLYPHS[ch]
  if (!raw) return undefined
  g = { advance: raw.adv, strokes: raw.d.map(str => samplePath(str)) }
  compiledCache.set(ch, g)
  return g
}

function getAccentStrokes(mark: string): readonly SampledStroke[] | undefined {
  let list = accentCache.get(mark)
  if (list) return list
  const paths = ACCENT_MARKS[mark]
  if (!paths) return undefined
  list = paths.map(d => samplePath(d, 6))
  accentCache.set(mark, list)
  return list
}

/** Canonical broad-nib calligraphy stroke width modulation (phi_nib = 35 deg). */
export function broadNibWidth(
  tangentAngleRad: number,
  curvatureNorm: number,
  speedFactor: number,
  baseWidth: number,
  nibAngleRad = (35 * Math.PI) / 180,
): number {
  const angleMod = 0.45 + 0.55 * Math.abs(Math.sin(tangentAngleRad - nibAngleRad))
  const curvThin = 1 - 0.28 * clamp(curvatureNorm * speedFactor, 0, 1)
  return baseWidth * angleMod * curvThin
}

export function getStrokeGlyph(ch: string): GlyphStrokes | undefined {
  return getCompiledGlyph(ch)
}

/**
 * Build deterministic ordered stroke schedule across an entire Latin word.
 * Returns undefined if any grapheme lacks centerline stroke data (e.g. Arabic/CJK/Hindi/Emoji).
 * Budget per stroke scales as L_k^0.72 + tau_lift inside [0, 1].
 */
export function buildWordStrokePlan(word: string): WordStrokePlan | undefined {
  if (!word) return undefined
  const nfd = word.normalize('NFD')
  let cursorX = 0
  const rawEntries: {
    glyphChar: string
    strokeIndex: number
    vertices: readonly StrokeVertex[]
    length: number
    budget: number
  }[] = []

  const chars = Array.from(nfd)
  let prevXOffset = 0
  let prevAdvance = 0
  let prevUpper = false

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]
    if (/\p{M}/u.test(ch)) {
      const accList = getAccentStrokes(ch)
      if (!accList) continue
      const xShift = prevXOffset + Math.max(0, prevAdvance - 0.5) * 0.5
      const yShift = prevUpper && ch !== '\u0327' ? 0.24 : 0
      accList.forEach((acc, aIdx) => {
        rawEntries.push({
          glyphChar: ch,
          strokeIndex: 90 + aIdx,
          vertices: acc.vertices.map(v => ({ ...v, x: v.x + xShift, y: v.y + yShift })),
          length: acc.length,
          budget: Math.pow(acc.length, 0.72),
        })
      })
      continue
    }
    const g = getCompiledGlyph(ch)
    if (!g) return undefined
    prevXOffset = cursorX
    prevAdvance = g.advance
    prevUpper = /[A-Z]/.test(ch)
    g.strokes.forEach((st, sIdx) => {
      rawEntries.push({
        glyphChar: ch,
        strokeIndex: sIdx,
        vertices: st.vertices.map(v => ({ ...v, x: v.x + cursorX })),
        length: st.length,
        budget: Math.pow(st.length, 0.72),
      })
    })
    cursorX += g.advance
  }

  if (!rawEntries.length) return undefined
  const meanBudget = rawEntries.reduce((s, e) => s + e.budget, 0) / rawEntries.length
  const liftGap = meanBudget * 0.16
  const totalWeight = rawEntries.reduce((s, e) => s + e.budget, 0) + liftGap * Math.max(0, rawEntries.length - 1)

  let t = 0
  const strokes = rawEntries.map((e, idx) => {
    const tStart = t / totalWeight
    const dur = e.budget / totalWeight
    const tEnd = idx === rawEntries.length - 1 ? 1 : clamp(tStart + dur, 0, 1)
    t += e.budget + liftGap
    return {
      glyphChar: e.glyphChar,
      strokeIndex: e.strokeIndex,
      vertices: e.vertices,
      length: e.length,
      tStart,
      tEnd,
    }
  })

  return { totalAdvance: cursorX, strokes }
}
