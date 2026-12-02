import { CanvasTexture, LinearFilter, SRGBColorSpace } from 'three'
import type { Point } from './painter'
import { clamp, hash, mix, rand } from './timeline'

export interface WorldManifest {
  id: string; name: string; geography: string; destination: string
  land: string; detail: string; road: string; water: string; ink: string
  camera: { span: number; pitch: number; yaw: number; anticipation: number }
  semantic: RegExp
}
const world = (id: string, name: string, geography: string, destination: string, colors: string[],
  span: number, pitch: number, yaw: number, semantic: RegExp): WorldManifest => ({
  id, name, geography, destination, land: colors[0], detail: colors[1], road: colors[2], water: colors[3], ink: colors[4],
  camera: { span, pitch, yaw, anticipation: id === 'mountain' ? .018 : .04 }, semantic,
})
/** Original geography/landmarks. No real routes, franchise names, maps or assets. */
export const mapWorlds: readonly WorldManifest[] = [
  world('metropolitan', 'Meridian', 'Metropolitan city', 'Central station', ['#26303c','#5e697c','#a9a4a0','#17354a','#dae1e6'], 830,.76,-.12,/city|street|clock|train/iu),
  world('coastal', 'Tidehaven', 'Coastal town', 'Harbor lantern', ['#3e514d','#a2a18c','#cab78e','#163f55','#ecdfbf'], 1100,.72,.08,/ocean|tide|harbor|sea|समुद्र/iu),
  world('mountain', 'Aster Pass', 'Mountain settlement', 'Summit cairn', ['#354349','#7d8991','#d1c2a2','#20394b','#e9e8dc'], 770,.62,-.22,/mountain|climb|snow|high|पहाड़/iu),
  world('forest', 'Fernwake', 'Forest trails', 'Moonlit clearing', ['#203d32','#4c7350','#b0aa7e','#1c4848','#e3e3c0'], 800,.90,.13,/forest|tree|rain|leaf|वन/iu),
  world('medieval', 'Ember Marches', 'Medieval kingdom', 'Western gate', ['#4a4540','#8c7969','#d2bd8e','#233b4b','#f0dfbb'], 940,.70,-.16,/king|queen|crown|winter|राज/iu),
  world('castle', 'Lantern Collegium', 'Magical castle', 'Astral observatory', ['#34334c','#80768d','#c4b8ab','#202b48','#eee4db'], 780,.63,.18,/magic|spell|school|star|जादू/iu),
  world('camp', 'Bronze Laurel', 'Mythological camp', 'Hearth glade', ['#3d5038','#918d60','#d1bb8a','#214e61','#f1dfb6'], 920,.86,-.08,/camp|fire|friend|hero|साथ/iu),
  world('continent', 'Mossroad Atlas', 'Fantasy continent', 'Ancient crossing', ['#505446','#849366','#bdb48b','#1b3e56','#e7dbb6'], 1500,.65,.02,/journey|world|dream|far|सफ़र/iu),
  world('future', 'Lumen Reach', 'Futuristic city', 'Sky platform', ['#182a3c','#4b6a86','#65c6d2','#142047','#d2f4f4'], 900,.69,-.25,/neon|electric|future|light|रोशनी/iu),
]
export interface WorldPlan {
  manifest: WorldManifest; seed: number; nodes: readonly Point[]
  edges: readonly (readonly [number, number])[]; routes: readonly (readonly number[])[]
  landmarks: readonly number[]
}
export function selectWorld(text: string, manual = 'automatic', variation = 0, locked = false, semantic = true) {
  const fixed = mapWorlds.find(w => w.id === manual)
  if (fixed) return fixed
  const candidates = !locked && semantic ? mapWorlds.filter(w => w.semantic.test(text.normalize('NFC'))) : []
  const pool = candidates.length ? candidates : mapWorlds
  return pool[hash(`world:v1:${locked ? 'locked' : text}:${variation}`) % pool.length]
}
const plans = new Map<string, WorldPlan>()
export function generateWorld(manifest: WorldManifest, seed: number): WorldPlan {
  const key = `${manifest.id}:${seed}`
  const old = plans.get(key)
  if (old) return old
  const nodes: Point[] = [], edges: [number, number][] = []
  const add = (x: number, y: number) => { nodes.push([x, y]); return nodes.length - 1 }
  const edge = (a: number, b: number) => edges.push([a, b])
  const jitter = (i: number, amount: number) => (rand(seed, i) - .5) * amount
  const kind = manifest.id
  if (kind === 'metropolitan' || kind === 'coastal' || kind === 'future') {
    const cols = kind === 'future' ? 7 : kind === 'coastal' ? 7 : 9
    const rows = kind === 'coastal' ? 5 : 7
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = 130 + c * (850 / (cols - 1)) + (kind === 'future' ? (r % 2) * 42 : Math.sin(r * .7) * 18)
      const y = 120 + r * (kind === 'coastal' ? 88 : 90) + (kind === 'coastal' ? Math.sin(c * .7) * 26 : 0)
      add(x + jitter(r * 17 + c, kind === 'metropolitan' ? 8 : 18), y)
      const n = r * cols + c
      if (c) edge(n - 1, n)
      if (r) edge(n - cols, n)
      if (kind === 'future' && r && c) edge(n - cols - 1, n)
    }
  } else if (kind === 'mountain') {
    // Connected switchbacks on four terraces, with spur hamlets.
    for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) {
      const x = 180 + (r % 2 ? 4 - c : c) * 190 + jitter(r * 5 + c, 40)
      const n = add(x, 145 + r * 125 + Math.sin(c) * 25)
      if (n) edge(n - 1, n)
      if (c === 2) { const spur = add(x + 48, 115 + r * 125); edge(n, spur) }
    }
  } else if (kind === 'forest') {
    const trunk: number[] = []
    for (let i = 0; i < 12; i++) {
      const n = add(150 + i * 75, 420 + Math.sin(i * .68) * 120 + jitter(i, 28))
      if (i) edge(trunk[i - 1], n)
      trunk.push(n)
      if (i % 2) {
        const spur = add(nodes[n][0] - 35, nodes[n][1] + (i % 4 === 1 ? -1 : 1) * (140 + rand(seed, i + 42) * 60))
        edge(n, spur)
        const leaf = add(nodes[spur][0] + 70, nodes[spur][1] + 28); edge(spur, leaf)
      }
    }
  } else if (kind === 'medieval' || kind === 'camp') {
    const center = add(576, 420), rings = kind === 'medieval' ? 3 : 2, count = kind === 'medieval' ? 10 : 9
    for (let r = 1; r <= rings; r++) for (let i = 0; i < count; i++) {
      const a = i / count * Math.PI * 2 + (r % 2) * .06
      const n = add(576 + Math.cos(a) * r * 118, 420 + Math.sin(a) * r * 87)
      edge(n, i ? n - 1 : n + count - 1)
      edge(n, r === 1 ? center : n - count)
    }
  } else if (kind === 'castle') {
    for (let r = 0; r < 6; r++) for (let c = 0; c < 5; c++) {
      const n = add(285 + c * 132 + (r % 2) * 30, 120 + r * 115)
      if (c) edge(n - 1, n)
      if (r && (c === 0 || c === 4 || (r % 2 === 0 && c === 2))) edge(n - 5, n)
    }
  } else {
    // Continental settlements on two winding inland roads with crossings.
    for (let r = 0; r < 3; r++) for (let c = 0; c < 7; c++) {
      const n = add(215 + c * 120 + Math.sin(r * 1.7 + c * .6) * 25,
        220 + r * 175 + Math.sin(c * .9 + r) * 50)
      if (c) edge(n - 1, n)
      if (r && (c === 1 || c === 5)) edge(n - 7, n)
    }
  }
  const shortest = (from: number, to: number) => {
    const queue = [from], parent = new Map<number, number>([[from, -1]])
    for (let i = 0; i < queue.length && !parent.has(to); i++) {
      for (const [a, b] of edges) {
        const next = a === queue[i] ? b : b === queue[i] ? a : -1
        if (next >= 0 && !parent.has(next)) { parent.set(next, queue[i]); queue.push(next) }
      }
    }
    const route = [to]
    while (route[0] !== from && parent.has(route[0])) route.unshift(parent.get(route[0])!)
    return route
  }
  const landmarks = [0, Math.floor(nodes.length * .31), Math.floor(nodes.length * .67), nodes.length - 1]
  const routes = [[0,3],[1,2],[3,1]].map(([a,b]) => shortest(landmarks[a], landmarks[b]))
  const plan = { manifest, seed, nodes, edges, routes, landmarks }
  if (plans.size >= 24) plans.delete(plans.keys().next().value!)
  plans.set(key, plan)
  return plan
}
const routeCache = new WeakMap<WorldPlan, Map<number, readonly Point[]>>()
export function worldRoute(plan: WorldPlan, index: number): readonly Point[] {
  let routes = routeCache.get(plan)
  if (!routes) routeCache.set(plan, routes = new Map())
  const key = Math.abs(index) % plan.routes.length
  let route = routes.get(key)
  if (!route) routes.set(key, route = plan.routes[key].map(n => plan.nodes[n]))
  return route
}
export function worldRoutePoint(route: readonly Point[], progress: number): Point {
  if (progress <= 0) return route[0]
  if (progress >= 1) return route.at(-1)!
  const lengths = [0]
  for (let i = 1; i < route.length; i++) lengths.push(lengths.at(-1)! + Math.hypot(route[i][0] - route[i - 1][0], route[i][1] - route[i - 1][1]))
  const d = clamp(progress) * lengths.at(-1)!
  let i = 1
  while (i < lengths.length - 1 && lengths[i] < d) i++
  const u = clamp((d - lengths[i - 1]) / Math.max(.001, lengths[i] - lengths[i - 1]))
  return [mix(route[i - 1][0], route[i][0], u), mix(route[i - 1][1], route[i][1], u)]
}
export function worldCamera(plan: WorldPlan, route: readonly Point[], progress: number, quiet: boolean, compact: boolean) {
  const m = plan.manifest, point = worldRoutePoint(route, progress)
  const look = worldRoutePoint(route, Math.min(1, progress + m.camera.anticipation))
  const span = compact ? 1140 : quiet ? 1080 : m.camera.span + Math.sin(progress * Math.PI) * (m.id === 'continent' ? -70 : 35)
  const followX=clamp(mix(point[0],look[0],.25),Math.min(576,span*.47),Math.max(576,1152-span*.47))
  return {
    x: quiet || compact ? 576 : m.id==='continent'?mix(576,followX,.15):m.id==='coastal'?mix(576,followX,.35):followX,
    y: quiet || compact ? 420 : m.id==='continent'?420:m.id==='coastal'?450+progress*55:m.id==='camp'?470:clamp(mix(point[1], look[1], .25), 260, 590),
    span,
    yaw: quiet ? m.camera.yaw : m.camera.yaw + Math.sin(progress * Math.PI * 2) * (m.id === 'forest' ? .11 : .04),
    pitch: m.camera.pitch,
  }
}

/** Authored vector/height grammar baked once per cached world. Not live 3D extrusion. */
export function bakeWorld(plan: WorldPlan): CanvasTexture {
  // Geometry-only unit harnesses do not provide a DOM; browser/native captures
  // separately qualify actual rasterization and shaders.
  if (typeof document === 'undefined') return new CanvasTexture({ width: 1, height: 1 } as HTMLCanvasElement)
  const canvas = document.createElement('canvas')
  canvas.width = 1536; canvas.height = 1152
  const ctx = canvas.getContext('2d')!
  ctx.scale(4 / 3, 4 / 3)
  const m = plan.manifest, kind = m.id
  ctx.fillStyle = m.land; ctx.fillRect(0, 0, 1152, 864)
  const line = (pts: readonly Point[], color: string, width: number) => {
    ctx.beginPath(); pts.forEach(([x,y], i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y))
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke()
  }
  const polygon = (pts: readonly Point[], color: string) => {
    ctx.beginPath(); pts.forEach(([x,y], i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y))
    ctx.closePath(); ctx.fillStyle = color; ctx.fill()
  }
  const disk = (x: number, y: number, r: number, color: string) => { ctx.fillStyle=color; ctx.beginPath(); ctx.ellipse(x,y,r,r*.74,0,0,Math.PI*2); ctx.fill() }
  // Terrain is structural: island/coast, ridges, canopy, terraces, moats or transit decks.
  if (kind === 'coastal' || kind === 'camp') {
    polygon([[0,650],[180,610],[360,650],[530,615],[760,665],[990,625],[1152,650],[1152,864],[0,864]], m.water)
    for (let i=0;i<8;i++) line([[120+i*130,650],[120+i*130,725]],m.detail,10)
  }
  if (kind === 'continent') {
    ctx.fillStyle=m.water; ctx.fillRect(0,0,1152,864)
    polygon([[170,110],[380,70],[570,135],[870,110],[1030,285],[1000,590],[820,740],[540,705],[315,760],[120,560],[100,300]],m.land)
    for(let i=0;i<8;i++) polygon([[300+i*65,260+i*14],[330+i*65,175+i*18],[360+i*65,275+i*15]],m.detail)
    line([[600,290],[560,390],[620,480],[590,590],[650,716]],m.water,13)
    // Explicit causeway at the inland crossing, rather than an unbridged river.
    line([[545,388],[620,405]],m.road,19)
  }
  if (kind === 'mountain' || kind === 'castle') for (let i=0;i<13;i++) {
    const y=65+i*61
    line(Array.from({length:30},(_,k)=>[k*40,y+Math.sin(k*.35+i*.4)*24] as Point),i%2?m.detail:'#52616b',kind==='castle'?5:1.1)
    if(kind==='mountain') {
      const base=190+(i%4)*155
      polygon([[55+i*79,base],[118+i*79,base-125+(i%3)*15],[180+i*79,base+25]],i%2?m.detail:'#53636d')
      polygon([[99+i*79,base-84],[118+i*79,base-125+(i%3)*15],[137+i*79,base-79]],'#c7d0ce')
    }
  }
  // Sparse grass/contour texture, stable seed, no per-frame noise or uploads.
  for(let i=0;i<950;i++) {
    const x=rand(plan.seed,i)*1152,y=rand(plan.seed,i+1100)*864
    ctx.globalAlpha=.11; disk(x,y,1+rand(plan.seed,i+2200)*3,m.detail)
  }
  ctx.globalAlpha=1
  for(const [a,b] of plan.edges) {
    const width=kind==='metropolitan'?13:kind==='future'?9:kind==='medieval'?7:4
    line([plan.nodes[a],plan.nodes[b]], '#18232b',width+3)
    line([plan.nodes[a],plan.nodes[b]],m.road,width)
    if(kind==='future') line([plan.nodes[a],plan.nodes[b]],'#b8faff',1.1)
  }
  const clearance = (x:number,y:number) => plan.edges.every(([a,b])=>{
    const p=plan.nodes[a],q=plan.nodes[b],dx=q[0]-p[0],dy=q[1]-p[1]
    const u=clamp(((x-p[0])*dx+(y-p[1])*dy)/Math.max(1,dx*dx+dy*dy))
    return Math.hypot(x-p[0]-dx*u,y-p[1]-dy*u)>16
  })
  if(kind==='forest' || kind==='camp') for(let i=0;i<380;i++) {
    const x=70+rand(plan.seed,i+3300)*1010,y=80+rand(plan.seed,i+4400)*(kind==='camp'?520:690)
    if(!clearance(x,y))continue
    disk(x+4,y+7,10,'#122b27'); disk(x,y,9+rand(plan.seed,i+5500)*9,i%3?m.detail:'#365b42')
  }
  const building=(x:number,y:number,w:number,h:number,tall:number)=>{
    polygon([[x,y],[x+w,y],[x+w,y+h],[x,y+h]],'#151e28')
    polygon([[x,y-tall],[x+w,y-tall],[x+w,y+h-tall],[x,y+h-tall]],m.detail)
    polygon([[x+w,y-tall],[x+w,y+h-tall],[x+w,y+h],[x+w-3,y+h]],'#34404c')
    line([[x+3,y+3-tall],[x+w-3,y+3-tall]],m.ink,1)
  }
  if(!['forest','continent','camp'].includes(kind)) for(let i=0;i<(kind==='metropolitan'?420:180);i++) {
    const x=100+rand(plan.seed,i+6300)*900,y=90+rand(plan.seed,i+7400)*(kind==='coastal'?470:660)
    if(!clearance(x+10,y+10))continue
    building(x,y,kind==='castle'?30:13+rand(plan.seed,i+7700)*21,14+rand(plan.seed,i+7800)*22,
      kind==='future'?24+rand(plan.seed,i+7900)*32:kind==='metropolitan'?12+rand(plan.seed,i+7900)*29:8)
  }
  if(kind==='medieval') {
    const wall=Array.from({length:41},(_,i)=>[576+Math.cos(i/40*Math.PI*2)*396,420+Math.sin(i/40*Math.PI*2)*294] as Point)
    line(wall,'#1e272c',16);line(wall,m.detail,10)
    for(let i=0;i<10;i++) disk(576+Math.cos(i/10*Math.PI*2)*396,420+Math.sin(i/10*Math.PI*2)*294,13,m.road)
  }
  if(kind==='castle') for(let i=0;i<6;i++) {
    const landmark=plan.nodes[plan.landmarks[3]],x=landmark[0]-180+i*62,y=landmark[1]-45+(i%2)*25
    building(x,y,36,45,70+(i%3)*15)
    polygon([[x-5,y-70],[x+18,y-115],[x+42,y-70]],m.road)
    if(i)line([[x-31,y-8],[x+4,y-8]],m.detail,13)
  }
  if(kind==='camp') for(let i=0;i<9;i++) {
    const a=i/9*Math.PI*2
    polygon([[576+Math.cos(a)*180-15,420+Math.sin(a)*135+12],[576+Math.cos(a)*180,420+Math.sin(a)*135-17],[576+Math.cos(a)*180+15,420+Math.sin(a)*135+12]],m.detail)
  }
  if(kind==='continent') for(let i=0;i<plan.nodes.length;i+=3) {
    const [x,y]=plan.nodes[i]; disk(x,y,8,m.road)
  }
  for (const [i,n] of plan.landmarks.entries()) {
    const [x,y]=plan.nodes[n]; disk(x,y,12,m.ink);disk(x,y,8,m.detail)
    ctx.fillStyle=m.ink;ctx.font='12px sans-serif';ctx.fillText(i===3?m.destination:['Old quarter','Crossing','Outlook'][i],x+17,y-13)
  }
  ctx.fillStyle=m.ink;ctx.font='600 28px Georgia';ctx.fillText(m.name,50,807)
  ctx.font='12px sans-serif';ctx.fillText('ORIGINAL FICTIONAL WORLD',52,829)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace=SRGBColorSpace;texture.minFilter=LinearFilter;texture.magFilter=LinearFilter;texture.generateMipmaps=false
  return texture
}
