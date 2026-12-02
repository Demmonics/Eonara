import { Frame, ellipse } from './frame'
import { formationSeed, projectFormation, selectFormation, starRadius } from './astronomy'
import { placeLabels, type Rect, type LabelRequest } from './spatialLayout'
import { clamp, smooth, type Cue } from './timeline'
const projected = new WeakMap<readonly Cue[], Map<string, ReturnType<typeof projectFormation>>>()

/** Catalog geometry does not depend on word count. Pages reuse fixed stars. */
export function astronomicalPlan(f: Frame) {
  let start = 0
  // Partition once by phrase boundaries, including breaks; all cues inside a
  // section resolve to the same origin even when a break is not index % 3.
  while(start < f.cue.index) {
    let end=start+1
    while(end<f.cues.length && end-start<3 && f.cues[end].startMs-f.cues[end-1].endMs<=2600)end++
    if(f.cue.index<end)break
    start=end
  }
  const cues: Cue[] = []
  for (let i = start; i < Math.min(f.cues.length, start + 3); i++) {
    if (i > start && f.cues[i].startMs - f.cues[i - 1].endMs > 2600) break
    cues.push(f.cues[i])
  }
  const first = f.cues[start]
  const formation = selectFormation(formationSeed(first.text, start), first.text, f.options.constellationMode, f.options.constellation)
  let cache=projected.get(f.cues)
  if(!cache)projected.set(f.cues,cache=new Map())
  const key=`${formation.id}/${f.lane}/${f.h}/${f.y}`
  let stars=cache.get(key)
  if(!stars) {
    if(cache.size>48)cache.clear()
    cache.set(key,stars=projectFormation(formation, f.lane * .74, f.h * .43, f.y))
  }
  const entries = cues.flatMap(c => c.tokens.map(token => ({ token, cueIndex: c.index })))
  const reached = entries.filter(e => e.cueIndex <= f.cue.index && e.token.startMs <= f.time)
  const page = Math.floor(Math.max(0, reached.length - 1) / stars.length)
  const visible = reached.slice(Math.max(0, page * stars.length - 2)).map((e, i) => {
    const ordinal = Math.max(0, page * stars.length - 2) + i
    return { ...e, ordinal, star: ordinal % stars.length }
  }).filter((e, i, list) => !list.slice(i + 1).some(n => n.star === e.star))
  return { formation, stars, entries, reached, visible, page, sectionStart:start }
}

export function astronomicalConstellation(f: Frame) {
  const { p } = f
  p.root.rotation.set(0, 0, 0)
  p.root.position.set(0, 0, 0)
  const plan = astronomicalPlan(f)
  const { stars, formation } = plan
  if(!f.quiet && plan.sectionStart===f.cue.index && f.previous && f.cue.startMs-f.previous.endMs<=2600 && f.time-f.start<320) {
    const previous=astronomicalPlan(new Frame(f.p,f.atlas,f.options,f.cues,f.previous,f.previous.endMs-.001,'constellation'))
    if(previous.formation.id!==formation.id) {
      const alpha=(1-smooth((f.time-f.start)/320))*.27
      for(const [a,b] of previous.formation.edges)p.path([[previous.stars[a].x,previous.stars[a].y],[previous.stars[b].x,previous.stars[b].y]],f.muted,.7*f.unit,{opacity:alpha})
      for(const star of previous.stars)p.card(star.x,star.y,9*f.unit,9*f.unit,f.foreground,{glint:true,opacity:alpha})
    }
  }
  const lit = new Map(plan.reached.map((e, i) => [i % stars.length, e.token.startMs]))
  // Only ambient backdrop parallax; genuine stellar proportions stay registered.
  if (!f.overlay && !f.low) for (let i = 0; i < 17; i++) {
    const x = Math.sin(i * 47.31) * f.lane * .49
    const y = f.y + Math.cos(i * 21.7) * f.h * .28
    const dx = f.quiet ? 0 : Math.sin(f.time * .00014 + i) * 1.3 * f.unit * f.motion
    f.circle(x + dx, y, (.5 + i % 3 * .25) * f.unit, f.muted, { opacity: .12 })
  }
  for (const [ai, bi] of formation.edges) {
    const a = stars[ai], b = stars[bi]
    p.path([[a.x, a.y], [b.x, b.y]], f.muted, .7 * f.unit, { opacity: .15 })
    if (!lit.has(ai) || !lit.has(bi)) continue
    const onset = Math.max(lit.get(ai)!, lit.get(bi)!)
    const u = f.quiet ? 1 : smooth(f.advance(190, onset))
    p.path([[a.x, a.y], [b.x, b.y]], '#bed0f6', 1.1 * f.unit, { opacity: .52 }, u)
  }
  // Graph stays complete in dim context; ignition never reveals future lyric labels.
  for (let i = 0; i < stars.length; i++) {
    const star = stars[i], on = lit.has(i)
    const live = plan.visible.some(n => n.star === i && n.token === f.token)
    const u = f.quiet || !on ? 1 : smooth(f.advance(180, lit.get(i)))
    const r = starRadius(star.magnitude, f.unit) * (live ? 1.6 + (1 - u) * .3 * f.motion : 1)
    f.circle(star.x, star.y, r * 2.7, '#d4e5ff', { opacity: on ? live ? .16 : .055 : .018 })
    p.card(star.x, star.y, r * 3, r * 3, '#f0f5ff', { glint: true, opacity: on ? .9 : .23, border: 0 })
    if (live) p.path(ellipse(r * 2.65, r * 2.65, 28, star.x, star.y), f.active, 1.1 * f.unit, { opacity: .78 })
  }
  const recent = plan.visible.slice(-6)
  const obstacles: Rect[] = stars.map(s => ({ x: s.x, y: s.y, w: 18 * f.unit, h: 18 * f.unit }))
  const requests: LabelRequest[] = recent.map((n, idx) => {
    const s = stars[n.star], live = n.token === f.token
    const focal = live || (!f.cue.timed && n.token===f.cue.tokens[f.ti])
    const fontSize = f.em(focal ? 34 : idx >= recent.length - 3 ? 22 : 17)
    const w = Math.min(f.lane * (live ? .44 : .28), f.atlas.width(n.token.text, fontSize, live ? f.heavy : f.medium))
    const h = fontSize * 1.22
    const side = s.y < f.y ? -1 : 1
    return {
      id: n.token.id, anchorX: s.x, anchorY: s.y, w, h, priority: focal ? 10 : 1 + idx * .1,
      candidates: [
        { dx: 0, dy: side * (h * .65 + 8 * f.unit) },
        { dx: 0, dy: -side * (h * .65 + 8 * f.unit), penalty: 3 },
        { dx: w * .5 + 12 * f.unit, dy: 0, penalty: 5 },
        { dx: -w * .5 - 12 * f.unit, dy: 0, penalty: 5 },
        { dx: w * .4, dy: side * h * 1.5, penalty: 9 },
        { dx: -w * .4, dy: -side * h * 1.5, penalty: 10 },
      ], allowShrink: !focal,
    }
  })
  const placed = placeLabels(requests, obstacles, { x: 0, y: f.y, w: f.lane * .98, h: f.h * .66 }, 5 * f.unit)
  recent.forEach((n, idx) => {
    const label = placed[idx], live = n.token === f.token
    const focal = live || (!f.cue.timed && n.token===f.cue.tokens[f.ti])
    if (!label.visible || (!focal && label.overlapArea > 1)) return
    const star = stars[n.star], age = recent.length - 1 - idx
    const size = f.em(focal ? 34 : idx >= recent.length - 3 ? 22 : 17) * label.scale
    const alpha = focal ? 1 : age < 3 ? .68 : .30
    p.path([[star.x, star.y], [label.x, label.y]], f.muted, .6 * f.unit, { opacity: .16 })
    f.word(n.token.text, label.x, label.y, size, live ? f.active : f.foreground,
      { opacity: alpha * clamp(f.quiet ? 1 : .3 + .7 * f.advance(100, n.token.startMs)) },
      live ? f.heavy : f.medium, requests[idx].w)
  })
}
