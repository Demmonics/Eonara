import { describe, expect, it, vi } from 'vitest';
import { Texture, Vector4, WebGLRenderer } from 'three';
import { OrbitBlur } from './OrbitBlur';

describe('Orbit blur GPU cache lifecycle', () => {
  it('rebuilds lost target contents once and preserves caller render state', () => {
    const target = { name: 'caller target' };
    const viewport = new Vector4(3, 4, 800, 600), scissor = new Vector4(7, 8, 400, 300);
    const renderer = {
      extensions: { has: () => false }, autoClear: true,
      getRenderTarget: () => target, getScissorTest: () => true,
      getViewport: (out: Vector4) => out.copy(viewport),
      getScissor: (out: Vector4) => out.copy(scissor),
      setRenderTarget: vi.fn(), setViewport: vi.fn(), setScissor: vi.fn(),
      setScissorTest: vi.fn(), render: vi.fn(),
    };
    const blur = new OrbitBlur(renderer as unknown as WebGLRenderer);
    const old = new Texture(), next = new Texture();
    const prepare = () => blur.prepare(renderer as unknown as WebGLRenderer, old, next, .1, true);
    prepare(); expect(renderer.render).toHaveBeenCalledTimes(4);
    prepare(); expect(renderer.render).toHaveBeenCalledTimes(4);
    blur.invalidate(); prepare(); expect(renderer.render).toHaveBeenCalledTimes(8);
    expect(renderer.setRenderTarget).toHaveBeenLastCalledWith(target);
    expect(renderer.setViewport).toHaveBeenLastCalledWith(viewport);
    expect(renderer.setScissor).toHaveBeenLastCalledWith(scissor);
    expect(renderer.setScissorTest).toHaveBeenLastCalledWith(true);
    expect(renderer.autoClear).toBe(true);
    prepare(); expect(renderer.render).toHaveBeenCalledTimes(8);
    blur.dispose(); old.dispose(); next.dispose();
  });
});
