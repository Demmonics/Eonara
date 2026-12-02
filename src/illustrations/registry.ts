import catalogData from './catalog.json'
import assetData from './assets.json'

export type IllustrationMode = 'automatic' | 'fluent-3d' | 'color-emoji' | 'doodle' | 'filled' | 'outline' | 'duotone' | 'procedural' | 'monochrome'
export type IllustrationPlacement = 'auto' | 'left' | 'right' | 'both'
export const illustrationModes = [
  ['automatic', 'Automatic'], ['fluent-3d', 'Fluent 3D-style'], ['color-emoji', 'Color Emoji'],
  ['doodle', 'Hand-drawn Doodles'], ['filled', 'Filled Silhouettes'], ['outline', 'Outline'],
  ['duotone', 'Duotone'], ['procedural', 'Original Procedural'],
] as const

export interface ArtConcept {
  id: string
  label: string
  aliases: Record<string, string[]>
  assets: Record<string, string>
  emoji?: string
}
export interface ArtAsset {
  id: string
  conceptId: string
  collection: string
  variant: string
  path: string
  /** Optional collection metadata; new packs need no renderer branches. */
  fullColor?: boolean
}
export const artConcepts: readonly ArtConcept[] = catalogData
export const artAssets: readonly ArtAsset[] = assetData
export const artById = new Map(artConcepts.map(c => [c.id, c]))
const assets = new Map(artAssets.map(a => [a.id, a]))
export const normalizeArtAlias = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[_-]/g, ' ').replace(/\s+/g, ' ').trim()
const aliases = new Map<string, ArtConcept>()
const emojis = new Map<string, ArtConcept>()
for (const concept of artConcepts) {
  for (const alias of [concept.label, ...Object.values(concept.aliases).flat()]) {
    const norm = normalizeArtAlias(alias)
    if (!aliases.has(norm)) aliases.set(norm, concept)
  }
  if (concept.emoji) emojis.set(concept.emoji.replace(/\ufe0f/g, ''), concept)
}

// Keep specialist original drawings rather than replace chalk/wire by a pencil/plug.
const specialist = new Set(['chalk', 'chalk_stick', 'wire', 'tightrope', 'cable', 'wire_tightrope_step'])
const equivalent: Record<string, string> = {
  heart: 'red heart', broken_heart: 'broken heart', sun: 'sun', sweat: 'sweat droplets',
  fighter: 'boxing glove', chalkboard: 'chalkboard', blackboard: 'chalkboard', church: 'church',
  time: 'hourglass not done', runner: 'person running', music: 'musical notes', moon: 'crescent moon',
}

export function artForConcept(id: string, lemmas: readonly string[] = [], emoji?: string): ArtConcept | undefined {
  if (specialist.has(id)) return undefined
  const direct = artById.get(id) ?? aliases.get(equivalent[id] ?? normalizeArtAlias(id))
  if (direct) return direct
  if (emoji) {
    const found = emojis.get(emoji.replace(/\ufe0f/g, ''))
    if (found) return found
  }
  for (const lemma of lemmas) {
    const found = aliases.get(normalizeArtAlias(lemma))
    if (found) return found
  }
  return undefined
}

export function artCandidates(concept: ArtConcept | undefined, mode: IllustrationMode): ArtAsset[] {
  if (!concept || mode === 'procedural') return []
  const preferred = mode === 'automatic' ? ['fluent-3d', 'emoji', 'doodle', 'duotone', 'outline', 'filled']
    : mode === 'fluent-3d' ? ['fluent-3d', 'emoji', 'duotone', 'outline']
    : mode === 'color-emoji' ? ['emoji', 'fluent-3d', 'doodle', 'duotone', 'outline']
    : mode === 'doodle' ? ['doodle', 'outline', 'duotone', 'emoji']
    : mode === 'filled' || mode === 'monochrome' ? ['filled', 'emoji', 'outline', 'doodle']
    : mode === 'outline' ? ['outline', 'doodle', 'emoji']
    : ['duotone', 'outline', 'doodle', 'emoji']
  return preferred.map(variant => assets.get(concept.assets[variant])).filter((a): a is ArtAsset => !!a)
}

export function selectArt(concept: ArtConcept | undefined, mode: IllustrationMode): ArtAsset | undefined {
  return artCandidates(concept, mode)[0]
}

export function isFullColorArt(asset: ArtAsset): boolean {
  return typeof asset.fullColor === 'boolean' ? asset.fullColor : asset.variant === 'emoji' || asset.variant === 'fluent-3d'
}

export function parseArtMode(value: unknown, fallback: IllustrationMode = 'duotone'): IllustrationMode {
  return value === 'monochrome' || illustrationModes.some(([id]) => id === value) ? value as IllustrationMode : fallback
}

export function parsePlacement(value: unknown): IllustrationPlacement {
  return value === 'left' || value === 'right' || value === 'both' ? value : 'auto'
}
