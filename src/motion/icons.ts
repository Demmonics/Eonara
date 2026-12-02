import { ellipse, getIconDrawer, ICON_DRAWERS, type Icon, type VecPoint } from './iconDrawers'
import {
  CONCEPT_BY_ID,
  resolveConcept,
  resolveLineConcepts,
  SEMANTIC_CONCEPT_COUNT,
  SEMANTIC_CONCEPTS,
  TOTAL_LEMMA_COUNT,
  type SemanticConcept,
} from './semanticDict'

export { ellipse, SEMANTIC_CONCEPT_COUNT, TOTAL_LEMMA_COUNT }
export type { Icon, VecPoint }
export type { IllustrationMode } from '../illustrations/registry'
import type { IllustrationMode } from '../illustrations/registry'

export interface IconSpec {
  readonly id: string
  readonly paths: Icon
  readonly paint: (ctx: CanvasRenderingContext2D, r: number, colored?: boolean) => void
  readonly concept?: SemanticConcept
  readonly hasDedicatedDrawer: boolean
  readonly proceduralPaint: (ctx: CanvasRenderingContext2D, r: number, colored?: boolean) => void
}

export interface IconLookupContext {
  readonly prev?: string
  readonly next?: string
  readonly mode?: IllustrationMode
  /** Preserve unrelated spatial decoration vocabulary. */
  readonly legacy?: boolean
}

/** Concepts whose bespoke geometric vector artwork is cleaner than system emoji glyphs. */
const VECTOR_PREFERRED_CONCEPTS = new Set([
  'wire',
  'tightrope',
  'wire_tightrope_step',
  'wire_fence',
  'wire_spark',
  'chalkboard',
  'blackboard_chalk',
  'blackboard_lesson',
  'chalk_board_math',
  'eclipse',
  'moon_eclipse_ring',
  'shadow',
  'halo',
  'prism',
  'prism_light',
  'neon',
  'echo',
  'galaxy',
  'constellation_star',
  'compass_rose',
])

let cachedColorEmojiSupport: boolean | null = null

/** Probe once whether Canvas2D rasterizes system Fluent/COLRv1 color emojis. */
export function supportsColorEmoji(): boolean {
  if (cachedColorEmojiSupport !== null) return cachedColorEmojiSupport
  if (typeof document === 'undefined') {
    cachedColorEmojiSupport = false
    return false
  }
  try {
    const c = document.createElement('canvas')
    c.width = c.height = 24
    const g = c.getContext('2d')
    if (!g) {
      cachedColorEmojiSupport = false
      return false
    }
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = '18px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif'
    g.fillStyle = '#000000'
    g.fillText('🔥', 12, 13)
    const data = g.getImageData(0, 0, 24, 24).data
    let hasColor = false
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 20) continue
      const maxC = Math.max(data[i], data[i + 1], data[i + 2])
      const minC = Math.min(data[i], data[i + 1], data[i + 2])
      if (maxC - minC > 12) {
        hasColor = true
        break
      }
    }
    cachedColorEmojiSupport = hasColor
    return hasColor
  } catch {
    cachedColorEmojiSupport = false
    return false
  }
}

const SPECS = new Map<string, IconSpec>()
for (const concept of SEMANTIC_CONCEPTS) {
  const hasDedicatedDrawer = Object.prototype.hasOwnProperty.call(ICON_DRAWERS, concept.id)
  const entry = getIconDrawer(concept.id)
  SPECS.set(concept.id, {
    id: concept.id,
    paths: entry.paths,
    concept,
    hasDedicatedDrawer,
    proceduralPaint: (ctx, r, colored = false) => entry.draw(ctx, r, colored),
    paint: (ctx, r, colored = false) => {
      if (colored && concept.emoji && !VECTOR_PREFERRED_CONCEPTS.has(concept.id) && supportsColorEmoji()) {
        ctx.save()
        ctx.font = `${Math.round(r * .86)}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(concept.emoji, 0, r * .04)
        ctx.restore()
        return
      }
      entry.draw(ctx, r, colored)
    },
  })
}

export const ICON_CONCEPT_COUNT = SPECS.size

export function getConceptIconSpec(conceptId: string): IconSpec | undefined {
  return SPECS.get(conceptId)
}

export function shouldColorConcept(concept: SemanticConcept, mode: IllustrationMode = 'duotone'): boolean {
  if (mode === 'monochrome') return false
  if (mode === 'color-emoji') return true
  return concept.tone === 'expressive'
}

export function lookupIconSpec(text: string, context?: IconLookupContext): IconSpec | undefined {
  const concept = resolveConcept(text, context?.prev, context?.next, context?.legacy)
  if (!concept) return undefined
  return SPECS.get(concept.id)
}

export function lookupIcon(text: string, context?: IconLookupContext): Icon | undefined {
  return lookupIconSpec(text, { ...context, legacy: true })?.paths
}

export function resolveLineIconSpecs(
  words: readonly string[],
  maxIcons = 2,
  includeLicensed = true,
): (IconSpec | undefined)[] {
  return resolveLineConcepts(words, maxIcons, includeLicensed).map(c => (c ? SPECS.get(c.id) : undefined))
}

export function conceptMeta(id: string): SemanticConcept | undefined {
  return CONCEPT_BY_ID.get(id)
}
