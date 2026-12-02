import { hygStars } from './data/hygStars'
import { clamp, hash } from './timeline'
import type { Point } from './painter'

export type ConstellationMode = 'automatic' | 'astronomical' | 'procedural'
export interface AstronomicalFormation {
  readonly id: string
  readonly name: string
  /** HIP IDs in an original Eonara reading/ignition order. */
  readonly stars: readonly number[]
  /** Original stick-figure graph, not IAU boundaries or a copied sky culture. */
  readonly edges: readonly (readonly [number, number])[]
  readonly tags: RegExp
}
const graph = (id: string, name: string, stars: number[], edges: [number, number][], tags: RegExp): AstronomicalFormation =>
  ({ id, name, stars, edges, tags })

export const astronomicalFormations: readonly AstronomicalFormation[] = [
  graph('orion', 'Orion', [27989,25336,25930,26311,26727,27366,24436,26207],
    [[0,7],[7,1],[1,2],[2,3],[3,4],[4,0],[4,5],[5,6],[6,2]], /hunter|belt|winter|शिकारी/iu),
  graph('cassiopeia', 'Cassiopeia', [746,3179,4427,6686,8886],
    [[0,1],[1,2],[2,3],[3,4]], /queen|crown|रानी/iu),
  graph('ursa-major', 'Ursa Major · Big Dipper', [67301,65378,62956,59774,58001,53910,54061],
    [[0,1],[1,2],[2,3],[3,4],[4,5],[5,6],[6,3]], /bear|north|home|भालू|घर/iu),
  graph('scorpius', 'Scorpius', [78401,80763,82396,84143,86228,87073,86670,85927,85696],
    [[0,1],[1,2],[2,3],[3,4],[4,5],[5,6],[6,7],[7,8]], /sting|fire|burn|अग्नि/iu),
  graph('cygnus', 'Cygnus', [95947,100453,102098,97165,104732],
    [[0,1],[1,2],[3,1],[1,4]], /bird|flight|fly|wing|पंछी|उड़/iu),
  graph('leo', 'Leo', [49669,50583,50335,47908,54879,57632,54872],
    [[0,1],[1,2],[2,3],[1,4],[4,5],[5,6],[6,0]], /lion|courage|brave|शेर/iu),
  graph('gemini', 'Gemini', [36850,32246,30343,29655,31681,35550,37826,36962,34088],
    [[0,1],[1,2],[2,3],[2,4],[4,5],[5,6],[6,7],[7,8],[1,5]], /twin|together|two|दो|साथ/iu),
  graph('taurus', 'Taurus', [25428,20889,20455,20205,20648,21421,26451],
    [[0,1],[1,2],[2,3],[3,4],[4,5],[5,6]], /bull|gold|earth|बैल/iu),
  graph('lyra', 'Lyra', [91262,91971,92420,93194,92791],
    [[0,1],[1,2],[2,3],[3,4],[4,1]], /song|music|sing|lyre|गीत|संगीत/iu),
  graph('aquila', 'Aquila', [93747,95501,97278,97649,98036],
    [[0,1],[1,3],[2,3],[3,4]], /eagle|soar|sky|आकाश/iu),
  graph('pegasus', 'Pegasus', [113963,113881,677,1067],
    [[0,1],[1,2],[2,3],[3,0]], /horse|dream|ride|सपना/iu),
  graph('crux', 'Crux', [60718,62434,61084,59747],
    [[0,2],[1,3]], /south|cross|दक्षिण/iu),
]

const starByHip = new Map(hygStars.map(s => [s[0], s]))
export function catalogStar(hip: number) {
  const s = starByHip.get(hip)
  if (!s) throw new Error(`Missing licensed HIP ${hip}`)
  return { hip: s[0], ra: s[1], dec: s[2], magnitude: s[3], name: s[4] }
}

/** Stable manual > semantic automatic > seeded astronomical selection. */
export function selectFormation(seed: number, text: string, mode: string = 'automatic', manual = 'auto') {
  const fixed = astronomicalFormations.find(g => g.id === manual)
  if (fixed) return fixed
  const matches = mode === 'automatic' ? astronomicalFormations.filter(g => g.tags.test(text.normalize('NFC'))) : []
  const pool = matches.length ? matches : astronomicalFormations
  return pool[(seed >>> 0) % pool.length]
}

/** Tangent-plane projection at spherical centroid. Uniform fit; never token-dependent. */
export function projectFormation(formation: AstronomicalFormation, width: number, height: number, centerY = 0) {
  const vectors = formation.stars.map(hip => {
    const star = catalogStar(hip), a = star.ra * Math.PI / 180, d = star.dec * Math.PI / 180
    return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)]
  })
  const sum = vectors.reduce((a, p) => a.map((v, i) => v + p[i]), [0, 0, 0])
  const len = Math.hypot(...sum), center = sum.map(v => v / len)
  const alpha = Math.atan2(center[1], center[0])
  const east = [-Math.sin(alpha), Math.cos(alpha), 0]
  const north = [-center[2] * Math.cos(alpha), -center[2] * Math.sin(alpha), Math.hypot(center[0], center[1])]
  const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i], 0)
  const raw: Point[] = vectors.map(n => [dot(n, east) / Math.max(.1, dot(n, center)), dot(n, north) / Math.max(.1, dot(n, center))])
  const xs = raw.map(p => p[0]), ys = raw.map(p => p[1])
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys)
  const scale = Math.min(width / Math.max(.001, maxX - minX), height / Math.max(.001, maxY - minY))
  return raw.map(([x, y], i) => ({
    ...catalogStar(formation.stars[i]),
    x: (x - (minX + maxX) / 2) * scale,
    y: centerY + (y - (minY + maxY) / 2) * scale,
  }))
}

export const starRadius = (magnitude: number, unit = 1) => clamp(4.6 * 10 ** (-.16 * (magnitude - 1)), 1.7, 6.2) * unit
export const formationSeed = (text: string, index: number) => hash(`astronomy:v1:${index}:${text}`)
