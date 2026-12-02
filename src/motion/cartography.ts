import { CanvasTexture, LinearFilter, SRGBColorSpace, Vector2, Vector4 } from 'three'
import { Frame } from './frame'
import type { GlyphPaint, Point } from './painter'
import { clamp, hash, mix, rand, smooth, type Cue } from './timeline'
import { bakeWorld, generateWorld, selectWorld, worldCamera, worldRoute, worldRoutePoint } from './mapWorlds'

/** Original fictional coastal city. World coordinates are metres-like design
 * units, not geographic coordinates. Shared topology is the route authority. */
const xs = [40, 130, 225, 340, 440, 550, 655, 755, 865, 970]
const ys = [35, 115, 210, 300, 400, 495, 595, 695]
export const cityNode = (col: number, row: number): Point => [
  xs[col] + 23 * Math.sin(row * .62) + row * 8,
  ys[row] + 16 * Math.sin(col * .68) - col * 5,
]
export const routeNodes = [[0, 2], [1, 2], [2, 2], [2, 3], [3, 3], [4, 3], [4, 4],
  [5, 4], [6, 4], [6, 3], [7, 3], [8, 3], [8, 4], [8, 5], [7, 5],
  [6, 5], [5, 5], [4, 5], [3, 5], [3, 4], [2, 4], [1, 4]] as const
export const cityRoute = routeNodes.map(([x, y]) => cityNode(x, y))
const routeVectors = cityRoute.map(([x, y]) => new Vector2(x, y))
export const cityEdges: readonly (readonly [Point, Point])[] = ys.flatMap((_, r) =>
  xs.flatMap((_, c): (readonly [Point, Point])[] => [
    ...(c < xs.length - 1 ? [[cityNode(c, r), cityNode(c + 1, r)] as const] : []),
    ...(r < ys.length - 1 ? [[cityNode(c, r), cityNode(c, r + 1)] as const] : []),
  ]))
const lengths = [0]
for (let i = 1; i < cityRoute.length; i++) lengths.push(lengths[i - 1] + Math.hypot(
  cityRoute[i][0] - cityRoute[i - 1][0], cityRoute[i][1] - cityRoute[i - 1][1]))
export const routeLength = lengths.at(-1)!

export function routePoint(progress: number): Point {
  const distance = clamp(progress) * routeLength
  let i = 1
  while (i < lengths.length - 1 && lengths[i] < distance) i++
  const t = clamp((distance - lengths[i - 1]) / (lengths[i] - lengths[i - 1]))
  return [mix(cityRoute[i - 1][0], cityRoute[i][0], t), mix(cityRoute[i - 1][1], cityRoute[i][1], t)]
}

/** Position follows source onset intervals, not animation speed. Tokenless
 * line timing uses line progress; this is navigation animation, NOT word sync. */
export function cueTravel(cue: Cue, time: number): number {
  if (!cue.timed) return smooth((time - cue.startMs) / Math.max(1, cue.endMs - cue.startMs))
  const n = cue.tokens.length
  let i = 0
  while (i + 1 < n && cue.tokens[i + 1].startMs <= time) i++
  const token = cue.tokens[i]
  const end = cue.tokens[i + 1]?.startMs ?? token.endMs
  return clamp((i + smooth((time - token.startMs) / Math.max(1, end - token.startMs))) / n)
}

/** A global track journey never resets at a cue boundary or depends on prior
 * rendered frames. Short gaps hold the last endpoint exactly. */
export function journeyProgress(cues: readonly Cue[], cue: Cue, time: number): number {
  return (cue.index + cueTravel(cue, time)) / Math.max(1, cues.length)
}

export function mapCamera(progress: number, quiet: boolean, compact: boolean) {
  const focus = routePoint(progress)
  const look = routePoint(Math.min(1, progress + .045))
  return {
    x: compact || quiet ? 540 : clamp(mix(focus[0], look[0], .28), 400, 780),
    y: compact || quiet ? 395 : clamp(mix(focus[1], look[1], .28), 320, 430),
    span: compact || quiet ? 1120 : 880 + 45 * Math.cos(progress * Math.PI * 2),
    yaw: quiet ? -.10 : -.16 + .07 * Math.sin(progress * Math.PI * 2),
    pitch: compact ? .90 : .76,
  }
}

function polygon(ctx: CanvasRenderingContext2D, points: readonly Point[], fill: string, stroke?: string) {
  ctx.beginPath()
  points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill()
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = .7; ctx.stroke() }
}
function line(ctx: CanvasRenderingContext2D, points: readonly Point[], color: string, width: number) {
  ctx.beginPath()
  points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke()
}
function block(c: number, r: number, u: number, v: number): Point {
  const a = cityNode(c, r), b = cityNode(c + 1, r), d = cityNode(c, r + 1), e = cityNode(c + 1, r + 1)
  return [mix(mix(a[0], b[0], u), mix(d[0], e[0], u), v), mix(mix(a[1], b[1], u), mix(d[1], e[1], u), v)]
}

/** Rasterize original vector cartography ONCE. The GPU samples this atlas with
 * an inverse perspective camera. Roof elevation/shadows are authored 2.5D,
 * deliberately avoiding hundreds of meshes and a second render target. */
function cityTexture(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 2304; canvas.height = 1728
  const ctx = canvas.getContext('2d')!
  ctx.scale(2, 2)
  ctx.fillStyle = '#242d38'; ctx.fillRect(0, 0, 1152, 864)
  // Bay, coastal promenade, ferry piers, and ripples.
  const shore: Point[] = Array.from({ length: 37 }, (_, i) => [i * 32, 620 + 50 * Math.sin(i * .14) + i * 1.1])
  polygon(ctx, [...shore, [1152, 864], [0, 864]], '#112b3e')
  line(ctx, shore, '#63808b', 3)
  line(ctx, shore.map(([x, y]) => [x, y - 8]), '#3c4a54', 6)
  for (let i = 0; i < 6; i++) {
    const x = 170 + i * 144, y = 620 + 50 * Math.sin(x / 32 * .14) + x / 32 * 1.1
    polygon(ctx, [[x, y], [x + 17, y], [x + 17, y + 48], [x, y + 48]], '#45515c', '#647481')
    line(ctx, [[x + 5, y + 8], [x + 5, y + 40]], '#78848b', 1)
  }
  for (let i = 0; i < 22; i++) {
    const x = rand(501, i) * 1152, y = 735 + rand(909, i) * 120
    line(ctx, [[x, y], [x + 12, y - 1]], '#284353', .7)
  }
  // Connected roads: exactly the same nodes/edges used by route and parcels.
  for (let r = 0; r < ys.length; r++) for (let c = 0; c < xs.length; c++) {
    const a = cityNode(c, r)
    const draw = (b: Point, major: boolean) => {
      if (r === 7) return
      line(ctx, [a, b], major ? '#626774' : '#414c5b', major ? 16 : 9)
      line(ctx, [a, b], major ? '#454b59' : '#303b49', major ? 12 : 6)
      if (major) line(ctx, [a, b], '#7f7e83', .65)
    }
    if (c < xs.length - 1) draw(cityNode(c + 1, r), r === 3 || r === 5)
    if (r < ys.length - 2) draw(cityNode(c, r + 1), c === 4 || c === 8)
  }
  // Distinct parcel regions: garden squares, low-rise courtyards, dense centre.
  for (let r = 0; r < 6; r++) for (let c = 0; c < 9; c++) {
    const seed = r * 91 + c * 317
    const park = (c === 3 && r === 1) || (c === 6 && r === 4) || (c === 1 && r === 4)
    if (park) {
      polygon(ctx, [block(c, r, .10, .1), block(c, r, .90, .1), block(c, r, .9, .9), block(c, r, .1, .9)], '#304c43', '#486157')
      line(ctx, [block(c, r, .15, .82), block(c, r, .52, .45), block(c, r, .85, .17)], '#7a8070', 2)
      for (let k = 0; k < 22; k++) {
        const [x, y] = block(c, r, .16 + rand(seed, k) * .68, .16 + rand(seed, k + 50) * .68)
        ctx.beginPath(); ctx.ellipse(x, y, 3.4, 2.9, 0, 0, Math.PI * 2)
        ctx.fillStyle = k % 3 ? '#426354' : '#557460'; ctx.fill()
      }
      const [cx, cy] = block(c, r, .52, .5)
      ctx.beginPath(); ctx.ellipse(cx, cy, 13, 8, -.3, 0, Math.PI * 2)
      ctx.fillStyle = '#284f5c'; ctx.fill()
      ctx.strokeStyle = '#748b82'; ctx.lineWidth = 1.2; ctx.stroke()
      continue
    }
    const dense = c >= 3 && c <= 6 && r <= 3
    // A station concourse with glass roof bays and a paved forecourt.
    if (c === 5 && r === 2) {
      polygon(ctx, [block(c, r, .12, .12), block(c, r, .88, .12), block(c, r, .88, .88), block(c, r, .12, .88)], '#5c6169')
      for (let k = 0; k < 4; k++) {
        const u = .23 + k * .14
        polygon(ctx, [block(c, r, u, .2), block(c, r, u + .1, .2), block(c, r, u + .1, .73), block(c, r, u, .73)], k % 2 ? '#617f8e' : '#77909a', '#a4b6bb')
        line(ctx, [block(c, r, u + .05, .2), block(c, r, u + .05, .73)], '#b6c6c9', 1.1)
      }
      line(ctx, [block(c, r, .18, .82), block(c, r, .84, .82)], '#b9b4a5', 4)
      continue
    }
    // Civic rotunda with stepped wings in an open square.
    if (c === 4 && r === 0) {
      const [cx, cy] = block(c, r, .5, .52)
      polygon(ctx, [block(c, r, .13, .16), block(c, r, .86, .16), block(c, r, .86, .86), block(c, r, .13, .86)], '#555967')
      polygon(ctx, [block(c, r, .2, .3), block(c, r, .8, .3), block(c, r, .8, .7), block(c, r, .2, .7)], '#798295', '#aab3c0')
      ctx.beginPath(); ctx.ellipse(cx + 2, cy + 5, 17, 13, 0, 0, Math.PI * 2)
      ctx.fillStyle = '#303a49'; ctx.fill()
      ctx.beginPath(); ctx.ellipse(cx - 3, cy - 8, 17, 13, 0, 0, Math.PI * 2)
      ctx.fillStyle = '#8e98a8'; ctx.fill()
      ctx.strokeStyle = '#c3cbd1'; ctx.lineWidth = 1; ctx.stroke()
      continue
    }
    const warehouse = c >= 7 && r >= 4
    const cols = dense ? 2 + c % 2 : warehouse ? 2 : 4
    const rows = dense ? 2 : warehouse ? 2 : 3
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const k = i + j * cols
      if (rand(seed, k + 800) < .08) continue
      const u = .12 + i * .78 / cols, v = .14 + j * .72 / rows
      const w = (.78 / cols) * (.68 + rand(seed, k + 99) * .21)
      const h = (.72 / rows) * (.64 + rand(seed, k + 29) * .25)
      // Notched corner wings leave a real courtyard, inside street setbacks.
      const corner = (k + c + r) % 3 === 0
      const footprint = corner
        ? [block(c, r, u, v), block(c, r, u + w, v), block(c, r, u + w, v + h * .43),
          block(c, r, u + w * .48, v + h * .43), block(c, r, u + w * .48, v + h), block(c, r, u, v + h)]
        : [block(c, r, u, v), block(c, r, u + w, v), block(c, r, u + w, v + h), block(c, r, u, v + h)]
      const elevation = dense ? 6 + rand(seed, k + 45) ** 2 * 32 : 2 + rand(seed, k + 45) * 7
      const roof = footprint.map(([x, y]): Point => [x - elevation * .36, y - elevation * .72])
      polygon(ctx, footprint.map(([x, y]) => [x + elevation * .65, y + elevation * .35]), '#1b2430')
      for (let edge = 0; edge < footprint.length; edge++) {
        const next = (edge + 1) % footprint.length
        const a = footprint[edge], b = footprint[next]
        if (b[1] > a[1] || b[0] < a[0]) polygon(ctx, [a, b, roof[next], roof[edge]], b[0] < a[0] ? '#4a5365' : '#354255')
      }
      polygon(ctx, roof, dense ? ['#66718a', '#72758d', '#53657e'][k % 3]
        : warehouse ? '#736c73' : ['#586576', '#6a6878', '#555f72', '#786c71'][(k + r) % 4], '#85909f')
      // Recessed rooftop plant / skylight, not random floating rectangles.
      if (dense) {
        const [x, y] = roof[0]
        ctx.fillStyle = '#3e4b5f'; ctx.fillRect(x + 3, y + 3, 5, 4)
        line(ctx, [[x + 3, y + 3], [x + 8, y + 3]], '#8a95a6', .6)
      } else if (warehouse) {
        line(ctx, [roof[0], roof[1]], '#a6a0a1', 1.4)
        const a = block(c, r, u, v + h * .5), b = block(c, r, u + w, v + h * .5)
        line(ctx, [[a[0] - elevation * .36, a[1] - elevation * .72], [b[0] - elevation * .36, b[1] - elevation * .72]], '#aaa4a1', 1)
      }
    }
  }
  // Crosswalks make the street hierarchy and intersections legible.
  for (let c = 1; c < 9; c++) for (const r of [3, 5]) {
    const [x, y] = cityNode(c, r)
    for (let k = -2; k <= 2; k++) line(ctx, [[x + k * 2.3, y + 8], [x + k * 2.3, y + 13]], '#90949b', 1)
  }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.font = '500 9px "Segoe UI", sans-serif'
  for (const [label, c, r] of [['Harbor Boulevard', 3, 3], ['Crescent Avenue', 6, 5], ['Beacon Street', 7, 1], ['Alder Walk', 1, 1]] as const) {
    const [x, y] = cityNode(c, r)
    ctx.strokeStyle = '#293442'; ctx.lineWidth = 3; ctx.strokeText(label, x + 35, y - 1)
    ctx.fillStyle = '#c0c6d0'; ctx.fillText(label, x + 35, y - 1)
  }
  ctx.font = '600 12px "Segoe UI", sans-serif'; ctx.fillStyle = '#9da9b8'
  ctx.fillText('N O R T H   Q U A R T E R', 330, 43)
  ctx.fillText('O L D   H A R B O R', 800, 538)
  ctx.font = 'italic 13px Georgia, serif'; ctx.fillStyle = '#6f98a9'
  ctx.fillText('C r e s c e n t   B a y', 530, 772)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.minFilter = LinearFilter
  texture.generateMipmaps = false
  return texture
}

// Perspective is evaluated in map-local pixel coordinates, so every layer,
// route and marker shares one transform and one rounded attachment clip.
const fragment = `
uniform sampler2D uCity;
uniform vec2 uSize;
uniform vec4 uCamera;
uniform vec4 uJourney;
uniform vec4 uShape;
uniform vec2 uDestination;
uniform float uSmear;
uniform vec2 uRoute[64];
uniform vec2 uRouteInfo;
uniform float uWorldKind;
uniform vec2 uClip;
uniform float uOpacity;
varying vec2 vUv;
varying vec2 vScreen;
float segment(vec2 p, vec2 a, vec2 b) {
  vec2 d=b-a; return length(p-a-d*clamp(dot(p-a,d)/max(.00001,dot(d,d)),0.,1.));
}
vec2 project(vec2 world) {
  vec2 d=world-uCamera.xy;
  float c=cos(uCamera.w), s=sin(uCamera.w);
  vec2 r=vec2(c*d.x-s*d.y,s*d.x+c*d.y);
  float depth=1.+r.y*.00065;
  return vec2(r.x,-r.y*uJourney.w)/depth * (uSize.x/uCamera.z);
}
void main() {
  vec2 pixel=(vUv-.5)*uSize;
  float radius=uShape.x;
  vec2 q=abs(pixel)-(.5*uSize-radius);
  float sdf=length(max(q,0.))+min(max(q.x,q.y),0.)-radius;
  float alpha=1.-smoothstep(-.8,.8,sdf);
  // Invert the same perspective mapping used by the route/markers.
  vec2 screen=pixel*(uCamera.z/uSize.x);
  float ry=-screen.y/(uJourney.w+screen.y*.00065);
  float rx=screen.x*(1.+ry*.00065);
  float c=cos(uCamera.w), s=sin(uCamera.w);
  vec2 world=uCamera.xy+vec2(c*rx+s*ry,-s*rx+c*ry);
  vec2 uv=vec2(world.x/1152.,1.-world.y/864.);
  vec2 blur=vec2(0.,uSmear*uCamera.z/uSize.x/864.);
  vec3 color=texture2D(uCity,uv).rgb*.5
    +texture2D(uCity,uv+blur).rgb*.25+texture2D(uCity,uv-blur).rgb*.25;
  float distance=1e5, traveled=1e5, cumulative=0.;
  float target=uJourney.x*uRouteInfo.y;
  for(int i=1;i<64;i++) {
    if(float(i)>=uRouteInfo.x) break;
    vec2 a=uRoute[i-1], b=uRoute[i];
    float len=length(b-a);
    vec2 pa=project(a), pb=project(b);
    distance=min(distance,segment(pixel,pa,pb));
    if(target>cumulative) {
      vec2 end=project(mix(a,b,clamp((target-cumulative)/max(.001,len),0.,1.)));
      traveled=min(traveled,segment(pixel,pa,end));
    }
    cumulative+=len;
  }
  float rw=uShape.y;
  float planned=rw*.45;
  color=mix(color,vec3(.08,.14,.25),.8*(1.-smoothstep(planned+.5,planned+1.5,distance)));
  color=mix(color,vec3(.30,.46,.66),.50*(1.-smoothstep(planned-.5,planned+.3,distance)));
  color=mix(color,vec3(.06,.25,.60),1.-smoothstep(rw+.3,rw+1.2,traveled));
  color=mix(color,vec3(.17,.52,1.),1.-smoothstep(rw-1.3,rw-.3,traveled));
  color=mix(color,vec3(.40,.73,1.),.7*(1.-smoothstep(.5,1.2,traveled)));
  vec2 current=project(vec2(uJourney.y,uJourney.z));
  float dotD=length(pixel-current);
  float pulse=uShape.z;
  color=mix(color,vec3(.22,.53,1.),.18*(1.-smoothstep(10.,19.+pulse*6.,dotD)));
  if(uShape.w>.001) {
    float ring=abs(dotD-(12.+pulse*18.));
    color=mix(color,vec3(.42,.75,.94),uShape.w*.6*(1.-pulse)*(1.-smoothstep(.4,1.4,ring)));
    float secondary=fract(pulse+.48);
    float echo=abs(dotD-(12.+secondary*18.));
    color=mix(color,vec3(.42,.75,.94),uShape.w*.28*(1.-secondary)*(1.-smoothstep(.4,1.2,echo)));
  }
  color=mix(color,vec3(.90,.96,1.),1.-smoothstep(4.5,5.7,dotD));
  color=mix(color,vec3(.12,.53,1.),1.-smoothstep(2.5,3.5,dotD));
  vec2 dest=project(uDestination);
  // Pin is a raised round head plus tapered pointer and a grounded shadow.
  float shadow=length((pixel-dest)*vec2(1.,2.));
  color=mix(color,vec3(.04,.07,.12),.5*(1.-smoothstep(2.,8.,shadow)));
  vec2 pin=pixel-dest-vec2(0.,12.);
  float head=length(pin)-7.;
  float stem=abs(pin.x)*1.5-((pin.y+12.)*.48);
  float body=min(head,max(stem,max(-pin.y-12.,pin.y+1.)));
  color=mix(color,vec3(.96,.32,.36),1.-smoothstep(-.6,.6,body));
  color=mix(color,vec3(1.,.90,.88),1.-smoothstep(1.7,2.8,length(pin)));
  float arrival=smoothstep(.82,1.,uJourney.x);
  vec2 e=pixel-dest;
  float eventMask=0.;
  if(uWorldKind<.5) { // station platform resolves in stepped bars
    eventMask=(1.-smoothstep(1.,2.,abs(abs(e.x)-13.)))*(1.-smoothstep(5.,17.,abs(e.y)));
  } else if(uWorldKind<1.5) { // harbor lantern / bounded radial beam
    eventMask=(1.-smoothstep(.6,1.7,abs(e.y-.33*abs(e.x))))*(1.-smoothstep(8.,35.,length(e)));
  } else if(uWorldKind<2.5) { // summit contour crest
    eventMask=1.-smoothstep(.8,2.,abs(abs(e.x)+e.y-16.));
    eventMask*=1.-smoothstep(15.,24.,abs(e.x));
  } else if(uWorldKind<3.5) { // forest clearing bloom
    eventMask=(1.-smoothstep(.7,2.,abs(length(e)-(17.+sin(atan(e.y,e.x)*5.)*3.))));
  } else if(uWorldKind<4.5) { // gate uprights
    eventMask=(1.-smoothstep(.7,2.,abs(abs(e.x)-12.)))*(1.-smoothstep(12.,20.,abs(e.y)));
  } else if(uWorldKind<5.5) { // observatory orbital light
    eventMask=1.-smoothstep(.6,1.8,abs(length(e*vec2(.7,1.))-19.));
  } else if(uWorldKind<6.5) { // communal hearth
    eventMask=(1.-smoothstep(6.,26.,length(e)))*(.65+.35*sin(e.y*.5+uShape.z*6.));
  } else if(uWorldKind<7.5) { // compass crossing
    eventMask=(1.-smoothstep(.8,2.,min(abs(e.x),abs(e.y))))*(1.-smoothstep(12.,26.,length(e)));
  } else { // transit deck signal
    eventMask=(1.-smoothstep(.7,1.8,abs(abs(e.y)-13.)))*(1.-smoothstep(10.,22.,abs(e.x)));
  }
  color=mix(color,vec3(.85,.94,.72),eventMask*arrival*.75);
  // Quiet edge shade gives the typography an integrated cartographic plate.
  color*=1.-.16*pow(abs(vUv.x-.5)*2.,4.);
  alpha*=smoothstep(uClip.x,uClip.x+8.,vScreen.y)*(1.-smoothstep(uClip.y-8.,uClip.y,vScreen.y));
  gl_FragColor=vec4(color,alpha*uOpacity);
  #include <colorspace_fragment>
}`

export function drawCity(f: Frame, x: number, y: number, width: number, height: number,
  progress: number, compact: boolean, paint: GlyphPaint = {}, radar = false, destination = 1,
  eventStartMs = f.cue.startMs) {
  const world = frameWorld(f)
  const route = worldRoute(world.plan, world.routeIndex)
  // Path nodes are authoritative. Resampling may add points only within graph
  // edges, never shortcut a turn. Cached arrays: no per-frame geometry/texture creation.
  let renderData = routeRenderCache.get(route)
  if (!renderData) {
    renderData = {
      length: route.slice(1).reduce((sum, b, i) => sum + Math.hypot(b[0]-route[i][0], b[1]-route[i][1]), 0),
      vectors: Array.from({length:64}, (_,i) => new Vector2(...route[Math.min(i, route.length-1)])),
    }
    routeRenderCache.set(route, renderData)
  }
  const camera = worldCamera(world.plan, route, progress, f.quiet, compact)
  const point = worldRoutePoint(route, progress)
  // A beacon starts with its card, not at an arbitrary global-track phase.
  const age = Math.max(0, f.time - eventStartMs)
  const pulse = f.quiet ? .35 : age % 1700 / 1700
  const beacon = f.quiet ? 1 : smooth(clamp((age - 140) / 150))
  f.p.surface(x, y, width, height, fragment, {
    uCity: { value: f.p.cachedTexture(`world:v1:${world.plan.manifest.id}:${world.seed}`, () => bakeWorld(world.plan), 2) },
    uSize: { value: new Vector2(width, height) },
    uCamera: { value: new Vector4(camera.x, camera.y, camera.span, camera.yaw) },
    uJourney: { value: new Vector4(progress, point[0], point[1], camera.pitch) },
    uShape: { value: new Vector4(14 * f.unit, compact ? 2.7 * f.unit : 4.3 * f.unit, pulse, radar ? beacon : 0) },
    uDestination: { value: new Vector2(...worldRoutePoint(route, destination)) },
    uSmear: { value: (paint.blurY ?? 0) * 9 },
    uRoute: { value: renderData.vectors },
    uRouteInfo: { value: new Vector2(route.length, renderData.length) },
    uWorldKind: { value: ['metropolitan','coastal','mountain','forest','medieval','castle','camp','continent','future'].indexOf(world.plan.manifest.id) },
  }, paint)
}
const routeRenderCache = new WeakMap<readonly Point[], { length: number; vectors: Vector2[] }>()

export function frameWorld(f: Frame) {
  const variation = Math.max(0, Math.floor(f.options.mapVariation ?? 0))
  const text = f.cues[0]?.text ?? ''
  const seed = hash(`world:v1:${f.options.mapWorldLocked ? 'locked' : text}:${variation}`)
  const manifest = selectWorld(text, f.options.mapWorld, variation, f.options.mapWorldLocked, f.options.mapSemantic !== false)
  return { plan: generateWorld(manifest, seed), seed, routeIndex: seed % 3 }
}
