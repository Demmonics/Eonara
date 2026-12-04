import { describe, expect, it, vi } from 'vitest';
import { decodeOrbit, exportOrbit, normalizeOrbit, orbitDefaults, orbitPresets } from './liquidOrbit';
import { BackgroundScene } from './BackgroundScene';
import { defaultPalette } from './palette';
import { OrbitArtwork } from './OrbitArtwork';
import { backgroundFragment } from './backgroundShaders';

describe('Liquid Orbit control contract', () => {
  it('bounds finite values and rejects invalid choices without changing defaults', () => {
    const value = normalizeOrbit({ rotationSpeed: Infinity, scale: -4, exposure: 900,
      treatment: 'reactive', pause: 'invalid', centerX: NaN, injected: '<script>' });
    expect(value).toEqual({ ...orbitDefaults, scale: .7, exposure: 2 });
    expect(normalizeOrbit(null)).toEqual(orbitDefaults);
  });
  it('roundtrips every curated preset and rejects incompatible JSON', () => {
    for (const value of Object.values(orbitPresets)) expect(decodeOrbit(exportOrbit(value))).toEqual(value);
    expect(decodeOrbit('{"format":"other","version":1}')).toBeUndefined();
    expect(decodeOrbit('{')).toBeUndefined();
    expect(decodeOrbit(' '.repeat(17000))).toBeUndefined();
  });
  it('does not change the legacy shader or default background', () => {
    const scene = new BackgroundScene();
    scene.update(800, 600, 0);
    const panel = scene.scene.children[0] as import('three').Mesh<import('three').PlaneGeometry, import('three').ShaderMaterial>;
    expect(panel.material.fragmentShader).toBe(backgroundFragment);
    expect(panel.material.uniforms.uMode.value).toBe(0);
    scene.dispose();
  });
  it('selects a separate material and freezes / resumes without resetting rotation', () => {
    const scene = new BackgroundScene();
    const s = { mode: 'liquid-orbit' as const, motion: 1, liquidOrbit: { ...orbitDefaults } };
    scene.update(800, 600, 0, defaultPalette, s);
    scene.update(800, 600, 40, defaultPalette, s);
    const panel = scene.scene.children[0] as import('three').Mesh<import('three').PlaneGeometry, import('three').ShaderMaterial>;
    expect(panel.material.fragmentShader).not.toBe(backgroundFragment);
    const angle = panel.material.uniforms.uOrbitAngle.value;
    expect(angle).toBeGreaterThan(0);
    scene.update(800, 600, 80, defaultPalette, { ...s, paused: true });
    expect(panel.material.uniforms.uOrbitAngle.value).toBe(angle);
    expect(scene.isAnimated({ ...s, paused: true })).toBe(false);
    scene.update(800, 600, 120, defaultPalette, s);
    expect(panel.material.uniforms.uOrbitAngle.value).toBeGreaterThan(angle);
    expect(scene.isAnimated({ ...s, reducedMotion: true })).toBe(false);
    scene.update(800, 600, 160, defaultPalette, { mode: 'zen' });
    expect(panel.material.fragmentShader).toBe(backgroundFragment);
    scene.dispose(); scene.dispose();
  });
  it('missing/invalid artwork transitions safely without Image or GPU', () => {
    const art = new OrbitArtwork();
    art.update('invalid', 0, 400, false);
    expect(art.transitioning).toBe(true);
    art.update('invalid', 10, 400, false);
    art.update('invalid', 410, 400, false);
    expect(art.mix).toBe(1);
    expect(art.old).toBe(art.empty);
    expect(art.incoming).toBe(art.empty);
    art.dispose(); art.dispose();
  });
  it('rejects stale loads and collapses interrupted fades in linear light with bounded inputs', () => {
    const images: FakeImage[] = [];
    class FakeImage {
      naturalWidth = 256; naturalHeight = 256; decoding = ''; src = '';
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor() { images.push(this); }
      removeAttribute() { this.src = ''; }
    }
    let color = [255, 0, 0, 255];
    const data = () => {
      const bytes = new Uint8ClampedArray(256 * 256 * 4);
      for (let i = 0; i < bytes.length; i += 4) bytes.set(color, i);
      return { data: bytes };
    };
    vi.stubGlobal('Image', FakeImage);
    vi.stubGlobal('document', { createElement: () => ({
      getContext: () => ({ drawImage() {}, getImageData: data }),
    }) });
    const art = new OrbitArtwork();
    const url = (i: number) => `data:image/png;base64,AAAA${i}`;
    try {
      art.update(url(0), 0, 400, true);
      const stale = images[0].onload!;
      art.update(url(1), 0, 400, true);
      stale();
      expect(art.incoming).toBe(art.empty);
      images[1].onload!();
      art.update(url(1), 10, 400, true);
      expect(art.mix).toBe(1);
      const first = art.incoming, disposed = vi.fn();
      first.addEventListener('dispose', disposed);
      art.update(url(2), 20, 400, false);
      color = [0, 255, 0, 255]; images[2].onload!();
      expect(disposed).toHaveBeenCalledOnce();
      art.update(url(2), 20, 400, false);
      art.update(url(2), 220, 400, false);
      expect(art.mix).toBe(.5);
      art.update(url(3), 220, 400, false);
      color = [0, 0, 255, 255]; images[3].onload!();
      const pixels = (art.old.image as { data: Uint8Array }).data;
      expect([...pixels.slice(0, 4)]).toEqual([188, 188, 0, 255]);
      art.update(url(3), 230, 400, false);
      expect(art.mix).toBe(0);
      art.update(url(3), 630, 400, false);
      expect(art.old).toBe(art.empty);
      const latest = art.incoming;
      art.update(url(4), 640, 400, false);
      const cancelled = images[4].onload!;
      art.dispose(); cancelled();
      expect(art.incoming).toBe(art.empty);
      expect(art.incoming).not.toBe(latest);
    } finally { art.dispose(); vi.unstubAllGlobals(); }
  });
});
