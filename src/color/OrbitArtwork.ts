import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, SRGBColorSpace, Texture } from 'three';
import { isArtworkDataUrl } from './artwork';

const EDGE = 256;
const smooth = (x: number) => { const p = Math.max(0, Math.min(1, x)); return p * p * (3 - 2 * p); };
const toLinear = (x: number) => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4;
const toSrgb = (x: number) => x <= .0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - .055;
const linearBytes = Float32Array.from({ length: 256 }, (_, i) => toLinear(i / 255));

/** Two resident 256² RGBA textures, one pending decode, no cache or WebGL context.
 * Interrupted fades collapse in linear light in artwork space, never read GPU
 * pixels. Old/new share one UV mapping so continuity survives rapid changes.
 */
export class OrbitArtwork {
  readonly empty = new DataTexture(new Uint8Array(4), 1, 1);
  old: Texture = this.empty;
  incoming: Texture = this.empty;
  mix = 1;
  private oldPixels?: Uint8Array;
  private pixels?: Uint8Array;
  private requested?: string;
  private pending?: HTMLImageElement;
  private start?: number;
  private ready = false;
  private disposed = false;
  constructor(private readonly invalidate?: () => void) { this.empty.needsUpdate = true; }
  get transitioning() { return this.ready || this.mix < 1; }
  update(url: string | null | undefined, now: number, duration: number, reduced: boolean) {
    if (this.disposed) return;
    const next = url ?? undefined;
    if (this.ready) { this.start = now; this.ready = false; }
    if (this.start !== undefined) this.mix = reduced ? 1 : smooth((now - this.start) / duration);
    if (this.mix === 1) {
      this.start = undefined;
      if (this.old !== this.empty) this.old.dispose();
      this.old = this.empty; this.oldPixels = undefined;
    }
    if (next !== this.requested) this.load(next);
  }
  private texture(bytes: Uint8Array): Texture {
    const t = new DataTexture(bytes, EDGE, EDGE, RGBAFormat);
    t.colorSpace = SRGBColorSpace; t.flipY = true;
    t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter;
    t.generateMipmaps = true; t.needsUpdate = true;
    return t;
  }
  private accept(bytes?: Uint8Array) {
    // Collapse current displayed mix only on interruption. Dispose both replaced
    // inputs before uploading replacements; at most two resident GPU textures.
    let outgoing = this.pixels;
    if (this.mix < 1) {
      outgoing = new Uint8Array(EDGE * EDGE * 4);
      for (let i = 0; i < outgoing.length; i += 4) {
        const a = (this.oldPixels?.[i + 3] ?? 0) / 255 * (1 - this.mix);
        const b = (this.pixels?.[i + 3] ?? 0) / 255 * this.mix;
        const alpha = a + b;
        for (let c = 0; c < 3; c++) {
          const v = alpha > 0 ? (linearBytes[this.oldPixels?.[i + c] ?? 0] * a
            + linearBytes[this.pixels?.[i + c] ?? 0] * b) / alpha : 0;
          outgoing[i + c] = Math.round(255 * toSrgb(v));
        }
        outgoing[i + 3] = Math.round(255 * alpha);
      }
    }
    if (this.old !== this.empty) this.old.dispose();
    if (this.incoming !== this.empty) this.incoming.dispose();
    this.oldPixels = outgoing; this.pixels = bytes;
    this.old = outgoing ? this.texture(outgoing) : this.empty;
    this.incoming = bytes ? this.texture(bytes) : this.empty;
    this.mix = 0; this.start = undefined; this.ready = true;
    this.invalidate?.();
  }
  private cancel() {
    if (this.pending) {
      this.pending.onload = this.pending.onerror = null;
      this.pending.removeAttribute('src');
    }
    this.pending = undefined;
  }
  private load(url?: string) {
    this.cancel(); this.requested = url;
    if (!url || !isArtworkDataUrl(url) || typeof Image === 'undefined') { this.accept(); return; }
    const image = new Image(); this.pending = image; image.decoding = 'async';
    image.onload = () => {
      if (this.disposed || this.pending !== image) return;
      this.pending = undefined;
      try {
        if (!image.naturalWidth || !image.naturalHeight) { this.accept(); return; }
        const canvas = document.createElement('canvas'); canvas.width = canvas.height = EDGE;
        const ctx = canvas.getContext('2d', { colorSpace: 'srgb', willReadFrequently: true });
        if (!ctx) { this.accept(); return; }
        const edge = Math.min(image.naturalWidth, image.naturalHeight);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(image, (image.naturalWidth - edge) / 2, (image.naturalHeight - edge) / 2,
          edge, edge, 0, 0, EDGE, EDGE);
        this.accept(new Uint8Array(ctx.getImageData(0, 0, EDGE, EDGE).data));
      } catch { this.accept(); }
    };
    image.onerror = () => {
      if (this.pending === image && !this.disposed) { this.pending = undefined; this.accept(); }
    };
    image.src = url;
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true; this.cancel();
    if (this.old !== this.empty) this.old.dispose();
    if (this.incoming !== this.empty) this.incoming.dispose();
    this.empty.dispose(); this.old = this.incoming = this.empty;
    this.oldPixels = this.pixels = undefined; this.requested = undefined;
  }
}
