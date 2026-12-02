const INF = 1e12

/**
 * Exact 1D squared Euclidean distance transform via Felzenszwalb-Huttenlocher
 * lower-envelope of parabolas in O(n) time.
 */
export function edt1d(
  f: Float32Array,
  n: number,
  out: Float32Array,
  v: Int32Array,
  z: Float32Array,
): void {
  let k = 0
  v[0] = 0
  z[0] = -INF
  z[1] = INF
  for (let q = 1; q < n; q++) {
    const fq = f[q] + q * q
    let s = (fq - (f[v[k]] + v[k] * v[k])) / (2 * (q - v[k]))
    while (k > 0 && s <= z[k]) {
      k--
      s = (fq - (f[v[k]] + v[k] * v[k])) / (2 * (q - v[k]))
    }
    k++
    v[k] = q
    z[k] = s
    z[k + 1] = INF
  }
  k = 0
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++
    const dx = q - v[k]
    out[q] = dx * dx + f[v[k]]
  }
}

function edt2d(grid: Float32Array, w: number, h: number): void {
  const maxDim = Math.max(w, h)
  const f = new Float32Array(maxDim)
  const d = new Float32Array(maxDim)
  const v = new Int32Array(maxDim)
  const z = new Float32Array(maxDim + 1)

  // Columns
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = grid[y * w + x]
    edt1d(f, h, d, v, z)
    for (let y = 0; y < h; y++) grid[y * w + x] = d[y]
  }
  // Rows
  for (let y = 0; y < h; y++) {
    const row = y * w
    for (let x = 0; x < w; x++) f[x] = grid[row + x]
    edt1d(f, w, d, v, z)
    for (let x = 0; x < w; x++) grid[row + x] = d[x]
  }
}

/**
 * Computes an 8-bit normalized Euclidean Signed Distance Field from an alpha mask:
 *   byte ~ 128 => exact glyph boundary (sd = 0)
 *   byte < 128 => interior of glyph stroke (sd < 0)
 *   byte > 128 => exterior around glyph stroke (sd > 0)
 */
export function computeSignedDistanceField(
  alpha: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  spreadPx = 12,
): Uint8Array {
  const w = Math.max(1, width | 0)
  const h = Math.max(1, height | 0)
  const count = w * h
  const spread = Math.max(2, spreadPx)
  const outer = new Float32Array(count)
  const inner = new Float32Array(count)

  for (let i = 0; i < count; i++) {
    const inside = alpha[i] >= 128
    outer[i] = inside ? 0 : INF
    inner[i] = inside ? INF : 0
  }

  edt2d(outer, w, h)
  edt2d(inner, w, h)

  const out = new Uint8Array(count)
  const inv2Spread = 1 / (2 * spread)
  for (let i = 0; i < count; i++) {
    const dOut = Math.sqrt(outer[i])
    const dIn = Math.sqrt(inner[i])
    // Shift zero contour halfway between adjacent inside/outside texel centers
    let sd = dOut > 0 ? dOut - 0.5 : -(dIn - 0.5)
    // Subpixel alpha refinement right on the 1-px interface
    if (dOut <= 1 && dIn <= 1) {
      const cov = alpha[i] / 255
      sd = (0.5 - cov)
    }
    const norm = Math.max(0, Math.min(1, 0.5 + sd * inv2Spread))
    out[i] = Math.round(norm * 255)
  }
  return out
}
