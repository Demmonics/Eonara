import {
  HalfFloatType, LinearFilter, Mesh, OrthographicCamera, PlaneGeometry, Scene,
  ShaderMaterial, Texture, UnsignedByteType, Vector4, WebGLRenderTarget, WebGLRenderer,
} from 'three';
import { backgroundVertex } from './backgroundShaders';

/** Cached, separable artwork-space Gaussian blur. Runs only when an input or
 * blur setting changes, never on ordinary animation frames. Three fixed 256²
 * targets in the caller's context; half-float where supported avoids banding.
 */
export class OrbitBlur {
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 2);
  private readonly geometry = new PlaneGeometry(2, 2);
  private readonly uniforms = {
    uSource: { value: null as Texture | null },
    uDirection: { value: [1, 0] }, uRadius: { value: .1 },
    uTaps: { value: 17 }, uPremultiply: { value: 1 }, uLod: { value: 0 },
  };
  private readonly material = new ShaderMaterial({
    vertexShader: backgroundVertex,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform sampler2D uSource;
      uniform vec2 uDirection;
      uniform float uRadius, uTaps, uPremultiply, uLod;
      void main() {
        vec4 sum = vec4(0.0); float total = 0.0;
        for (int i = 0; i < 17; i++) {
          if (float(i) >= uTaps) break;
          float x = float(i) / (uTaps - 1.0) * 2.0 - 1.0;
          float weight = exp(-2.0 * x * x);
          vec2 q = 1.0 - abs(mod(vUv + uDirection * uRadius * x, 2.0) - 1.0);
          vec4 art = textureLod(uSource, q, uLod);
          art.rgb *= mix(1.0, art.a, uPremultiply);
          sum += art * weight; total += weight;
        }
        gl_FragColor = sum / total;
      }`,
    uniforms: this.uniforms, depthTest: false, depthWrite: false, toneMapped: false,
  });
  private readonly ping: WebGLRenderTarget;
  private readonly outgoing: WebGLRenderTarget;
  private readonly incoming: WebGLRenderTarget;
  private readonly viewport = new Vector4();
  private readonly scissor = new Vector4();
  private oldKey = '';
  private newKey = '';
  constructor(renderer: WebGLRenderer) {
    const type = renderer.extensions.has('EXT_color_buffer_float') ? HalfFloatType : UnsignedByteType;
    const target = () => new WebGLRenderTarget(256, 256, {
      type, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, stencilBuffer: false,
    });
    this.ping = target(); this.outgoing = target(); this.incoming = target();
    const mesh = new Mesh(this.geometry, this.material); mesh.frustumCulled = false; this.scene.add(mesh);
  }
  get old() { return this.outgoing.texture; }
  get next() { return this.incoming.texture; }
  /** Render target storage is empty after context restoration even when sources
   * and settings are unchanged. Rebuild once on the next visible frame. */
  invalidate(): void { this.oldKey = ''; this.newKey = ''; }
  prepare(renderer: WebGLRenderer, old: Texture, incoming: Texture, radius: number, fine: boolean) {
    const oldKey = `${old.id}/${radius}/${fine}`, newKey = `${incoming.id}/${radius}/${fine}`;
    if (oldKey === this.oldKey && newKey === this.newKey) return;
    const target = renderer.getRenderTarget(), scissorTest = renderer.getScissorTest();
    renderer.getViewport(this.viewport); renderer.getScissor(this.scissor);
    const autoClear = renderer.autoClear; renderer.autoClear = false; renderer.setScissorTest(false);
    this.uniforms.uRadius.value = radius; this.uniforms.uTaps.value = fine ? 17 : 9;
    const blur = (source: Texture, output: WebGLRenderTarget) => {
      this.uniforms.uSource.value = source; this.uniforms.uPremultiply.value = 1;
      // Prefilter the spacing between taps, avoiding discrete contour stripes
      // on high-contrast artwork even with film grain completely disabled.
      this.uniforms.uLod.value = Math.max(0, Math.log2(Math.max(1, radius * 512 / (this.uniforms.uTaps.value - 1))));
      this.uniforms.uDirection.value[0] = 1; this.uniforms.uDirection.value[1] = 0;
      renderer.setRenderTarget(this.ping); renderer.render(this.scene, this.camera);
      this.uniforms.uSource.value = this.ping.texture; this.uniforms.uPremultiply.value = 0;
      this.uniforms.uLod.value = 0;
      this.uniforms.uDirection.value[0] = 0; this.uniforms.uDirection.value[1] = 1;
      renderer.setRenderTarget(output); renderer.render(this.scene, this.camera);
    };
    try {
      if (oldKey !== this.oldKey) { blur(old, this.outgoing); this.oldKey = oldKey; }
      if (newKey !== this.newKey) { blur(incoming, this.incoming); this.newKey = newKey; }
    } finally {
      renderer.setRenderTarget(target); renderer.setViewport(this.viewport); renderer.setScissor(this.scissor);
      renderer.setScissorTest(scissorTest); renderer.autoClear = autoClear;
      // Do not retain a disposed source texture between track changes.
      this.uniforms.uSource.value = null;
    }
  }
  dispose() {
    this.ping.dispose(); this.outgoing.dispose(); this.incoming.dispose();
    this.geometry.dispose(); this.material.dispose(); this.scene.clear();
  }
}
