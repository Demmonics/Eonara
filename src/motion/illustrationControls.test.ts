import { describe, expect, it } from 'vitest'
import { PerspectiveCamera, Texture } from 'three'
import { Frame } from './frame'
import { Painter } from './painter'
import type { TextAtlas } from './text'
import { buildTimeline } from './timeline'
import { visual, code } from './typography'
import { lens } from './fisheye'
import { shipVisual } from './shipVisual'
import type { MotionOptions } from './types'

const texture = new Texture()
const width = (text: string, size: number) => Array.from(text).length * size * .5
const atlas = { width, revision: 0,
  get: (text: string, size: number) => ({ text, advance: width(text, size), width: width(text, size) + 10,
    height: size + 8, padding: 5, texture, ink: { x: 0, y: 0, width: width(text, size), height: size * .72 } }),
  rows: (text: string, size: number) => [{ text, width: width(text, size), from: 0, to: text.length }],
} as unknown as TextAtlas
const opts: MotionOptions = { width: 1280, height: 800, size: 1, intensity: 1, speed: 1, font: 'Inter Variable',
  reducedMotion: false, foreground: '#fff', active: '#fff', muted: '#aaa',
  highlightBackground: '#fca', highlightForeground: '#123', ambientSilhouettes: false }
const scenes = [['visual', visual], ['fisheye-visual', (f: Frame) => lens(f, true)],
  ['ship-visual', shipVisual], ['codestyle-visual', (f: Frame) => code(f, true)]] as const
const words = ['Sun', 'and', 'moon', 'with', 'crown']
const cues = buildTimeline([{ text: words.join(' '), startMs: 100, endMs: 3500,
  words: words.map((text, i) => ({ text, startMs: 100 + i * 500, endMs: 600 + i * 500 })) }])

describe('illustration controls preserve approved typography', () => {
  for (const [id, draw] of scenes) it(`${id}: placement/size/opacity affect companions, not lyric geometry`, () => {
    const p = new Painter(), camera = new PerspectiveCamera(36, 1280 / 800, .5, 5000)
    camera.position.z = 800 / (2 * Math.tan(Math.PI / 10))
    const render = (patch: Partial<MotionOptions> = {}) => {
      p.begin(); draw(new Frame(p, atlas, { ...opts, ...patch }, cues, cues[0], 2300, id)); p.finish()
      return p.inspect(camera, 1280, 800)
    }
    const baseline = render()
    const both = render({ illustrationPlacement: 'both', illustrationSize: 1.3 })
    const geometry = <T extends { renderOrder: number }>(items: readonly T[]) =>
      items.map(({ renderOrder: _order, ...item }) => item)
    expect(baseline.icons.length).toBeGreaterThan(0)
    expect(both.icons.length).toBeGreaterThan(baseline.icons.length)
    expect(geometry(both.glyphs)).toEqual(geometry(baseline.glyphs))
    expect(geometry(both.cards)).toEqual(geometry(baseline.cards))
    const hidden = render({ illustrationOpacity: 0 })
    expect(hidden.icons).toHaveLength(0)
    expect(geometry(hidden.glyphs)).toEqual(geometry(baseline.glyphs))
    expect(render({ reducedMotion: true }).rootRotation).toEqual([0, 0, 0])
    p.dispose()
  })
  it('mixed-script shaped companions wait for their owner token, not the cue start', () => {
    const mixed = buildTimeline([{ text: 'and चाँद', startMs: 100, endMs: 2000, words: [
      { text: 'and', startMs: 100, endMs: 700 }, { text: 'चाँद', startMs: 800, endMs: 2000 },
    ] }])
    const p = new Painter(), camera = new PerspectiveCamera(36, 1280 / 800, .5, 5000)
    camera.position.z = 800 / (2 * Math.tan(Math.PI / 10))
    for (const [id, draw] of scenes) {
      p.begin(); draw(new Frame(p, atlas, opts, mixed, mixed[0], 200, id)); p.finish()
      expect(p.inspect(camera, 1280, 800).icons, id).toHaveLength(0)
      p.begin(); draw(new Frame(p, atlas, opts, mixed, mixed[0], 1200, id)); p.finish()
      expect(p.inspect(camera, 1280, 800).icons.length, id).toBeGreaterThan(0)
    }
    p.dispose()
  })
})
