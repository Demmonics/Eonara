import { type ArtAsset, type IllustrationMode } from './registry'

export const MAX_DECODED_ILLUSTRATIONS = 64
export const MAX_DECODED_ILLUSTRATION_BYTES = 64 * 1024 * 1024
export const MAX_ILLUSTRATION_QUEUE = 12
export const MAX_ILLUSTRATION_LOADS = 4
type Entry = { image?: HTMLImageElement; failed?: boolean }
const decoded = new Map<string, Entry>()
const inflight = new Map<string, Promise<void>>()
const queue: { asset: ArtAsset; resolve: () => void }[] = []
let active = 0, loads = 0, evictions = 0, failures = 0

function decodedBytes(entry: Entry) {
  return entry.image ? entry.image.naturalWidth * entry.image.naturalHeight * 4 : 0
}
function cacheBytes() {
  let bytes = 0
  for (const entry of decoded.values()) bytes += decodedBytes(entry)
  return bytes
}
function promote(id: string, entry: Entry) {
  decoded.delete(id)
  decoded.set(id, entry)
  while (decoded.size > MAX_DECODED_ILLUSTRATIONS || cacheBytes() > MAX_DECODED_ILLUSTRATION_BYTES) {
    decoded.delete(decoded.keys().next().value!)
    evictions++
  }
}

function pump() {
  while (active < MAX_ILLUSTRATION_LOADS && queue.length) {
    const { asset, resolve } = queue.shift()!
    active++
    loads++
    const image = new Image()
    image.decoding = 'async'
    const done = (failed: boolean) => {
      if (failed) failures++
      promote(asset.id, failed ? { failed: true } : { image })
      image.onload = image.onerror = null
      active--
      inflight.delete(asset.id)
      resolve()
      // Only invalidate: never capture a frame/track/token inside an async callback.
      // The next sample chooses the current scene's authoritative semantic event.
      window.dispatchEvent(new Event('eonara-illustrations-ready'))
      pump()
    }
    image.onload = () => {
      if (image.naturalWidth > 4096 || image.naturalHeight > 4096) done(true)
      else done(false)
    }
    image.onerror = () => done(true)
    image.src = new URL(`${import.meta.env.BASE_URL}${asset.path}`, document.baseURI).href
  }
}

export function requestArt(asset: ArtAsset): HTMLImageElement | undefined {
  if (typeof Image === 'undefined' || typeof document === 'undefined') return undefined
  if (!/^illustrations\/[a-z0-9/_-]+\.(svg|webp)$/.test(asset.path)) return undefined
  const hit = decoded.get(asset.id)
  if (hit) {
    promote(asset.id, hit)
    return hit.image
  }
  if (!inflight.has(asset.id) && queue.length < MAX_ILLUSTRATION_QUEUE) {
    let resolve!: () => void
    const promise = new Promise<void>(r => { resolve = r })
    inflight.set(asset.id, promise)
    queue.push({ asset, resolve })
    pump()
  }
  return undefined
}

export function artFailed(id: string) { return decoded.get(id)?.failed === true }

/** Bounded readiness barrier for deterministic fixture capture, not startup preloading. */
export async function waitForArt() {
  while (inflight.size) await Promise.all([...inflight.values()])
}

export function artCacheStats() {
  return { decoded: decoded.size, queued: queue.length, active, loads, evictions, failures,
    decodedBytes: cacheBytes(), maxDecodedBytes: MAX_DECODED_ILLUSTRATION_BYTES,
    maxDecoded: MAX_DECODED_ILLUSTRATIONS, maxQueue: MAX_ILLUSTRATION_QUEUE, maxConcurrent: MAX_ILLUSTRATION_LOADS }
}

/** Rasterize only on the existing Painter cache miss; never per frame. */
export function artPainter(image: HTMLImageElement, mode: IllustrationMode, whiteMask = false) {
  return (ctx: CanvasRenderingContext2D, r: number) => {
    const scale = r * .94 / Math.max(image.naturalWidth, image.naturalHeight)
    const w = image.naturalWidth * scale, h = image.naturalHeight * scale
    ctx.drawImage(image, -w / 2, -h / 2, w, h)
    if (whiteMask || mode === 'filled' || mode === 'monochrome') {
      ctx.globalCompositeOperation = 'source-in'
      ctx.fillStyle = '#fff'
      ctx.fillRect(-r, -r, 2 * r, 2 * r)
      ctx.globalCompositeOperation = 'source-over'
    }
  }
}
