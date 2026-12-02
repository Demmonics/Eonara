import type { Frame } from './frame'
import type { Point } from './painter'
import { clamp, hash, smooth } from './timeline'
import { drawWeaver } from './weaver'
import { webTopology } from './webTopology'

/** A deliberately uncanny miniature, kept apart from the clean Web renderer. */
export function traumatizingSpider(f: Frame) {
  const seed = hash(`${f.cue.text}/${f.cue.index}`)
  const compact = f.w < 650
  const rx = compact ? f.lane * .39 : f.lane * .31
  const ry = Math.min(f.h * .29, 205 * f.unit)
  const hub: Point = [compact ? 0 : -f.lane * .24, f.y + (compact ? f.h * .12 : 20 * f.unit)]
  const net = webTopology(seed, hub, rx, ry, true, f.low)
  const onset = f.token?.startMs ?? f.cue.tokens[f.ti]?.startMs ?? f.start
  const age = Math.max(0, (f.time - onset) * f.speed)
  const kick = f.quiet ? 0 : Math.exp(-age / 150) * Math.sin(age / 34) * f.motion
  const entrance = f.quiet ? 1 : smooth(clamp((f.time - f.start) * f.speed / 400))
  const body: Point = [hub[0] + kick * 5 * f.unit,
    hub[1] + (1 - entrance) * ry * .50 + kick * 3 * f.unit]
  const targetIndex = Math.max(0, f.ti) % net.rays.length
  const target = net.rays[targetIndex]
  const silk = '#c9c2be'
  net.rays.forEach((tip, i) => {
    const reveal = f.quiet ? 1 : smooth(clamp(((f.time - f.start) * f.speed - i * 19) / 340))
    f.p.path([hub, tip], silk, .75 * f.unit, { opacity: .32 }, reveal)
  })
  net.rings.forEach((strand, i) => {
    const growth = f.quiet ? 1 : smooth(clamp(((f.time - f.start) * f.speed - (i % 11) * 24) / 420))
    const reacting = i % net.rays.length === targetIndex
    const points = reacting && kick ? strand.map(([x, y]): Point => [x, y + kick * 3 * f.unit]) : strand
    f.p.path(points, reacting ? '#f3d9cf' : silk, (reacting ? 1.1 : .68) * f.unit,
      { opacity: reacting ? .5 : .18 + (i % 3) * .035 }, growth)
  })
  // An arrival thread and a sculptural pearl subject preserve the happy accident.
  f.p.path([[body[0], hub[1] + ry], body], silk, .9 * f.unit, { opacity: .52 })
  drawWeaver(f, body, Math.min(rx * .40, ry * .46), net.rays, target, onset, true)
  // Independent typography zone: no strands or limbs can cross the lyric ink.
  const x = compact ? 0 : f.lane * .25
  const y = compact ? f.y - f.h * .23 : f.y
  const width = compact ? f.lane * .84 : f.lane * .40
  const size = Math.min(f.em(compact ? 26 : 32), f.h * .077)
  const rows = f.page(f.cue, f.rows(f.cue, size, width, f.medium), compact ? 2 : 4)
  const h = rows.length * size * 1.28 + 30 * f.unit
  f.p.card(x, y, width + 30 * f.unit, h, '#15131b',
    { radius: 10 * f.unit, opacity: .89, border: .7, accent: '#95817e', sheen: .15 })
  rows.forEach((row, i) => {
    const yy = y + (rows.length / 2 - i - .5) * size * 1.28
    const active = f.token && f.token.from < row.to && f.token.to > row.from
    f.word(row.text, x, yy, size, f.foreground, { opacity: 1 }, f.medium, width)
    if (active) {
      const from = Math.max(row.from, f.token!.from), to = Math.min(row.to, f.token!.to)
      const prefix = row.text.slice(0, from - row.from)
      const text = row.text.slice(from - row.from, to - row.from)
      // Keep joined scripts and mixed-direction runs whole, never fragment shaping.
      if (!f.cue.rtl && !f.cue.mixed && !/[\u0900-\u0dff]/u.test(row.text)) {
        const left = x - row.width / 2 + f.atlas.width(prefix, size, f.medium)
        const w = f.atlas.width(text, size, f.medium)
        f.rule(left, left + w, yy - size * .58, '#edb6a7', .9)
      }
    }
  })
  // History is actual previous lyric content, not invented labels or status copy.
  if (f.previous && !compact) f.word(f.previous.text, x, y - h / 2 - 24 * f.unit,
    f.em(14), f.muted, { opacity: .45 }, f.regular, width)
}
