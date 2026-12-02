import { describe, expect, it } from 'vitest';
import { demoBackdrop, galleryDemoTime } from './demoPresentation';
import { demoStylePalette } from './palette';
import { chroma, contrast, hexToLab } from './oklab';
import { styles } from '../motion/types';

describe('curated demo presentation only', () => {
  it('returns the original Live/manual settings object without touching controls', () => {
    const settings = { brightness: .9, darkVeil: .58, grain: .23, vignette: .72 };
    expect(demoBackdrop(settings, false)).toBe(settings);
    expect(demoBackdrop(settings, true).grain).toBe(settings.grain);
    expect(settings).toEqual({ brightness: .9, darkVeil: .58, grain: .23, vignette: .72 });
  });
  it('curates all nineteen grades without changing readable ink roles', () => {
    expect(styles).toHaveLength(19);
    for (const { id } of styles) {
      const p = demoStylePalette(id);
      expect(Math.max(chroma(hexToLab(p.primary)), chroma(hexToLab(p.secondary)))).toBeGreaterThan(.08);
      expect(contrast(p.foreground, p.background)).toBeGreaterThanOrEqual(7);
      expect(contrast(p.mutedForeground, p.surface)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('uses real representative phases through demo gaps, leaving hero time untouched', () => {
    expect(galleryDemoTime(8200)).toBe(8200);
    expect(galleryDemoTime(3000)).toBe(2620);
    expect(galleryDemoTime(24900)).toBe(24020);
    expect(galleryDemoTime(0)).toBe(180);
  });
});
