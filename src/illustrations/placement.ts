import type { IllustrationPlacement } from './registry'

/** Mirror about the actual word plane, including Ship's landing rotation. */
export function illustrationPositions(x: number, y: number, sizeDelta: number,
  anchor: readonly [number, number] | undefined, placement: IllustrationPlacement, angle = 0): [number, number][] {
  if (!anchor) return [[x, y]]
  const cos = Math.cos(angle), sin = Math.sin(angle)
  const dx = x - anchor[0], dy = y - anchor[1]
  const localX = dx * cos + dy * sin
  const localY = -dx * sin + dy * cos
  const distance = Math.abs(localX) + sizeDelta * .5
  const signs = placement === 'both' ? [-1, 1] : [placement === 'left' ? -1 : placement === 'right' ? 1 : Math.sign(localX) || 1]
  return signs.map(sign => [anchor[0] + sign * distance * cos - localY * sin,
    anchor[1] + sign * distance * sin + localY * cos])
}
