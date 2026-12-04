import { describe, expect, it, vi } from 'vitest'
import { artAssets, artCandidates, artConcepts, artForConcept, illustrationModes, isFullColorArt, parseArtMode, selectArt } from './registry'
import { illustrationPositions } from './placement'
import { resolveConcept, resolveLineConcepts } from '../motion/semanticDict'
import { getConceptIconSpec, lookupIcon, lookupIconSpec } from '../motion/icons'

describe('licensed semantic artwork', () => {
  it('separates concepts, aliases and variants and has more than 1000 distinct asset-backed subjects', () => {
    expect(artConcepts.length).toBeGreaterThan(1000)
    expect(new Set(artConcepts.map(c => c.id)).size).toBe(artConcepts.length)
    expect(new Set(artAssets.map(a => a.id)).size).toBe(artAssets.length)
    const assets = new Map(artAssets.map(a => [a.id, a]))
    for (const c of artConcepts) {
      expect(Object.keys(c.assets).length).toBeGreaterThan(0)
      for (const id of Object.values(c.assets)) expect(assets.get(id)?.conceptId).toBe(c.id)
      expect(selectArt(c, 'automatic')).toBeDefined()
      expect(getConceptIconSpec(c.id)).toBeDefined()
    }
  })
  it('selects real distinct collections for every mode, with an explicit original option', () => {
    const sun = artForConcept('sun')!
    expect(sun).toBeDefined()
    expect(illustrationModes).toHaveLength(8)
    expect(selectArt(sun, 'fluent-3d')?.collection).toBe('fluent')
    expect(selectArt(sun, 'color-emoji')?.collection).toBe('noto')
    expect(selectArt(sun, 'doodle')?.collection).toBe('doodle')
    expect(selectArt(sun, 'outline')?.variant).toBe('outline')
    expect(selectArt(sun, 'filled')?.variant).toBe('filled')
    expect(selectArt(sun, 'duotone')?.variant).toBe('duotone')
    expect(selectArt(sun, 'procedural')).toBeUndefined()
    expect(parseArtMode('monochrome')).toBe('monochrome')
    expect(parseArtMode('<script>')).toBe('duotone')
    expect(artCandidates(sun, 'automatic').map(a => a.variant).slice(0, 2)).toEqual(['fluent-3d', 'emoji'])
    for (const asset of artAssets) {
      expect(isFullColorArt(asset)).toBe(['noto', 'fluent'].includes(asset.collection))
    }
    expect(isFullColorArt({ ...artAssets[0], collection: 'future-licensed-pack', variant: 'doodle', fullColor: true })).toBe(true)
  })
  it('covers the seven reported misses, inflections and multilingual names without function-word stickers', () => {
    for (const word of ['Chalk', 'Blackboard', 'Sun', 'Wire', 'Sweat', 'Fighter', 'Church', 'blackboards', 'churches', 'sweating',
      'सूरज', 'église', '太陽', 'guitarra', 'शेर', 'keyboard', 'acorn', 'avocado', 'screwdriver', 'basketball']) {
      expect(resolveConcept(word), word).toBeDefined()
    }
    for (const word of ['the', 'under', 'with', 'and', 'across', 'lost']) expect(resolveConcept(word), word).toBeUndefined()
    expect(artForConcept('chalk')).toBeUndefined() // preserve meaningful bespoke chalk, not a pencil substitution
    expect(artForConcept('wire')).toBeUndefined()
    expect(resolveConcept('pie')?.id).toBe('art_pie')
    expect(resolveConcept('fly')?.id).toBe('art_fly')
    expect(resolveConcept('flies')?.id).toBe('art_fly')
    expect(resolveConcept('fly', undefined, 'away')?.id).toBe('bird')
  })
  it('resolves idioms before individual words, attaches library compounds to their final token, and deduplicates', () => {
    const ids = (text: string) => resolveLineConcepts(text.split(' '), 3).map(c => c?.id)
    expect(ids('Lost the fight')).toEqual([undefined, undefined, 'fighter'])
    expect(ids('Broken heart')).toEqual([undefined, 'broken_heart'])
    expect(ids('Walking on a wire')).toEqual([undefined, undefined, undefined, 'tightrope'])
    const running = ids('Running out of time')
    expect(running[0]).toBeUndefined()
    expect(running.at(-1)).toBeDefined()
    expect(ids('Under the sun')).toEqual([undefined, undefined, 'sun'])
    expect(ids('sun sun sun sun').filter(Boolean)).toHaveLength(1)
    const compound = ids('electric guitar')
    expect(compound[0]).toBeUndefined()
    expect(compound[1]).toBeDefined()
    expect(resolveLineConcepts(['acorn'], 2, false)[0]).toBeUndefined() // frozen approved code syntax vocabulary
    expect(lookupIcon('acorn')).toBeUndefined() // unrelated Branches decoration stays frozen
    expect(lookupIconSpec('acorn')).toBeDefined()
  })
  it('mirrors on the word plane and sizes away from the glyph, without changing text', () => {
    const both = illustrationPositions(100, 20, 10, [20, 20], 'both')
    expect(both).toEqual([[-65, 20], [105, 20]])
    const angle = .2
    const x = Math.cos(angle) * 80, y = Math.sin(angle) * 80
    const rotated = illustrationPositions(x, y, 0, [0, 0], 'both', angle)
    expect(rotated[0][0]).toBeCloseTo(-x)
    expect(rotated[0][1]).toBeCloseTo(-y)
    expect(rotated[1][0]).toBeCloseTo(x)
  })
  it('normalizes black imported outline/doodle RGB to white alpha without altering shared shaders', async () => {
    const { artPainter } = await import('./runtime')
    const ctx = { drawImage: vi.fn(), fillRect: vi.fn(), fillStyle: '', globalCompositeOperation: 'source-over' }
    const image = { naturalWidth: 128, naturalHeight: 128 } as HTMLImageElement
    artPainter(image, 'outline', true)(ctx as unknown as CanvasRenderingContext2D, 160)
    expect(ctx.drawImage).toHaveBeenCalledOnce()
    expect(ctx.fillRect).toHaveBeenCalledOnce()
    expect(ctx.fillStyle).toBe('#fff')
    expect(ctx.globalCompositeOperation).toBe('source-over')
  })
  it('bounds local asynchronous decodes and never captures scene drawing in completion callbacks', async () => {
    const images: { onload?: () => void; onerror?: () => void; naturalWidth: number; naturalHeight: number; src: string }[] = []
    class FakeImage {
      naturalWidth = 32; naturalHeight = 32; src = ''; decoding = ''
      onload?: () => void
      onerror?: () => void
      constructor() { images.push(this) }
    }
    vi.stubGlobal('Image', FakeImage)
    vi.stubGlobal('document', { baseURI: 'http://127.0.0.1:1465/' })
    const dispatchEvent = vi.fn()
    vi.stubGlobal('window', { dispatchEvent })
    try {
      const { requestArt, artCacheStats, waitForArt } = await import('./runtime')
      for (const a of artAssets.slice(0, 200)) requestArt(a)
      expect(images.length).toBeLessThanOrEqual(4)
      expect(artCacheStats().queued).toBeLessThanOrEqual(12)
      for (let i = 0; i < images.length; i++) images[i].onload?.()
      await waitForArt()
      for (let batch = 0; batch < 8; batch++) {
        for (const a of artAssets.slice(200 + batch * 16, 216 + batch * 16)) requestArt(a)
        for (let i = 0; i < images.length; i++) images[i].onload?.()
        await waitForArt()
      }
      expect(artCacheStats().decoded).toBeLessThanOrEqual(64)
      expect(artCacheStats().evictions).toBeGreaterThan(0)
      // Count alone permits 64 large decoded images: exercise the independent byte cap.
      const previousEvictions = artCacheStats().evictions
      for (const a of artAssets.slice(800, 816)) requestArt(a)
      for (let i = 0; i < images.length; i++) {
        if (!images[i].onload) continue
        images[i].naturalWidth = 2048
        images[i].naturalHeight = 2048
        images[i].onload?.()
      }
      await waitForArt()
      expect(artCacheStats().decodedBytes).toBeLessThanOrEqual(artCacheStats().maxDecodedBytes)
      expect(artCacheStats().evictions).toBeGreaterThan(previousEvictions)

      expect(images.every(i => i.src.startsWith('http://127.0.0.1:1465/illustrations/'))).toBe(true)
      const before = images.length
      requestArt({ ...artAssets[0], id: 'untrusted', path: 'https://example.com/evil.svg' })
      expect(images).toHaveLength(before)
      expect(dispatchEvent).toHaveBeenCalled()
    } finally { vi.unstubAllGlobals() }
  })
})
