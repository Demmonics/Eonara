import '@fontsource-variable/inter';
import { WebGLRenderer } from 'three';
import { BackgroundScene, type BackgroundSettings } from './color/BackgroundScene';
import { defaultPalette } from './color/palette';
import { normalizeOrbit, orbitDefaults, orbitPresets, exportOrbit, decodeOrbit } from './color/liquidOrbit';
import { orbitControls } from './color/liquidOrbitControls';
import { MotionScene, styles } from './motion';
import { demoLines, demoDuration } from './demo';

if (!import.meta.env.DEV) throw new Error('Development-only background lab');
const root = document.querySelector<HTMLDivElement>('#orbit-lab')!;
root.innerHTML = `<main><section class="stage"><canvas aria-label="Actual Eonara renderer comparison"></canvas>
  <div class="captions"><span id="left-label">Static artwork</span><span id="right-label">Liquid Orbit</span></div>
  <footer><button id="play">Pause</button><label>Speed <select id="rate"><option value="1">1×</option><option value=".25">¼×</option></select></label>
  <label class="timeline">Demo time<input id="time" type="range" min="0" max="${demoDuration}" step="10" value="1800" aria-label="Demo time"></label>
  <output id="stats"></output></footer></section>
  <aside><h1>Liquid Orbit</h1><p>Development background comparison · one WebGL context</p>
  <img id="art-preview" alt="Selected synthetic artwork preview" width="96" height="96">
  <label>Artwork fixture<select id="art">${['Warm red / orange','Blue / purple','Black / white','Green / gold','Brown / beige','Saturated','Missing','Corrupt','White'].map((s,i)=>`<option value="${i}">${s}</option>`).join('')}</select></label>
  <label>Local artwork <input id="file" type="file" accept="image/png,image/jpeg,image/webp"></label>
  <button id="next">Simulate track change</button><button id="rapid">Rapid successive changes</button>
  <label>Comparison<select id="comparison"><option value="static">Static / rotating</option><option value="treatments">Orbit / Fluid</option><option value="before">Existing blurred artwork / Liquid Orbit</option></select></label>
  <label>Lyric animation<select id="style"><option value="">Background only</option>${styles.map(s=>`<option value="${s.id}">${s.name}</option>`).join('')}</select></label>
  <label><input id="reduced" type="checkbox">Reduced motion</label>
  <label>Film grain<input id="grain" type="range" min="0" max="1" step=".01" value="0"></label>
  <div id="controls"></div><label>Settings JSON<textarea id="json" aria-label="Settings JSON"></textarea></label>
  <button id="import">Import JSON</button><p id="notice" role="status">Synthetic fixtures; not native playback or an exact Spicetify reproduction.</p>
  </aside></main>`;
const css = document.createElement('style');
css.textContent = `
*{box-sizing:border-box}body{margin:0;background:#101118;color:#eeeef4;font:13px/1.5 "Inter Variable",sans-serif}
main{display:grid;grid-template-columns:minmax(0,1fr) 330px;height:100dvh}
.stage{position:relative;min-width:0;overflow:hidden}.stage canvas{width:100%;height:calc(100% - 52px);display:block}
.captions{position:absolute;top:20px;left:0;right:0;display:flex;justify-content:space-around;pointer-events:none}
.captions span{padding:6px 14px;background:#11131b88;border-radius:20px}
footer{height:52px;display:flex;gap:14px;padding:10px 16px;align-items:center}#stats{font-size:11px}
aside{overflow:auto;padding:24px;border-left:1px solid #ffffff18}h1{font-size:24px;letter-spacing:-.04em;margin:0}
p{color:#a9aab5;font-size:12px}label{display:block;margin:12px 0}select,textarea{width:100%}
input[type=range]{display:block;width:100%}input[type=file]{max-width:100%}
button,select,textarea{font:inherit;color:inherit;background:#22242e;border:1px solid #ffffff20;border-radius:8px;padding:7px}
button{cursor:pointer;margin:3px}button:hover{background:#343642}button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid #b0bddd}
.panel-buttons{display:flex;flex-wrap:wrap}.setting-range output{float:right;font-variant-numeric:tabular-nums;color:#afb6c9}
textarea{height:130px;font:11px/1.4 monospace}details{border-top:1px solid #ffffff18;padding-top:12px}summary{cursor:pointer}
footer label{display:flex;gap:8px;align-items:center}footer select{width:auto}#art-preview{object-fit:cover;border-radius:12px;margin-top:10px}
footer .timeline{flex:1;min-width:100px}footer .timeline input{min-width:40px}
@media(max-width:800px){main{grid-template-columns:1fr;height:auto}.stage{height:65dvh}aside{border-left:0}.captions{font-size:11px}}
`;
document.head.append(css);
const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const input = (id: string) => get<HTMLInputElement>(id);
const select = (id: string) => get<HTMLSelectElement>(id);
let config = normalizeOrbit(orbitDefaults);
let custom: string | null = localStorage.getItem('eonara.lab.liquid-orbit');
let artIndex = 0;
let artwork: string | undefined;
let paused = false, rate = 1, clock = 0, mediaClock = 1800, last = performance.now();
let comparison = 'static', style = '', reduced = false, grain = 0;
let raf = 0, changeGeneration = 0;
const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');
reduced = reducedQuery.matches; input('reduced').checked = reduced;
reducedQuery.addEventListener('change', e => { reduced = e.matches; input('reduced').checked = reduced; wake(); });
const renderer = new WebGLRenderer({ canvas: root.querySelector('canvas')!, antialias: false, preserveDrawingBuffer: true });
renderer.autoClear = false; renderer.setPixelRatio(1);
const left = new BackgroundScene(wake), right = new BackgroundScene(wake), motion = new MotionScene();
const colors = [
  ['#340c14','#e54519','#f7b75c','#702038'], ['#09122e','#174cba','#7435a0','#c4a7df'],
  ['#050505','#626262','#ffffff','#292929'], ['#0d3021','#408052','#e4b747','#193d35'],
  ['#342820','#89664d','#d9c4a1','#655041'], ['#ff114c','#1648ef','#ffe700','#00c785'],
];
function fixture(index: number) {
  if (index === 6) return undefined;
  if (index === 7) return 'data:image/png;base64,AAAA';
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  const palette = index === 8 ? ['#fff','#fff','#fff','#fff'] : colors[index % colors.length];
  const g = ctx.createLinearGradient(0, 0, 256, 230);
  palette.forEach((v, i) => g.addColorStop(i / 3, v)); ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = palette[1]; ctx.beginPath(); ctx.ellipse(72, 80, 58, 80, .6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = palette[2]; ctx.beginPath(); ctx.arc(200, 185, 70, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = palette[0]; ctx.fillRect(105, 135, 23, 100);
  return c.toDataURL();
}
function setArt(url: string | undefined) {
  artwork = url; const preview = get<HTMLImageElement>('art-preview');
  if (url && artIndex !== 7) { preview.src = url; preview.hidden = false; } else { preview.removeAttribute('src'); preview.hidden = true; }
  wake();
}
function changeArt(index: number) { artIndex = index; select('art').value = String(index); setArt(fixture(index)); }
function controls() { get('controls').innerHTML = orbitControls(config, true); get<HTMLTextAreaElement>('json').value = exportOrbit(config); }
controls(); changeArt(0);
const timings: number[] = [];
const frameIntervals: number[] = [];
const gpuTimes: number[] = [];
const gl = renderer.getContext() as WebGL2RenderingContext;
const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
const queries: WebGLQuery[] = [];
function wake() { if (!raf && !document.hidden) raf = requestAnimationFrame(draw); }
function draw(now: number) {
  raf = 0;
  if (document.hidden) return;
  const interval = now - last, elapsed = Math.min(48, interval); last = now;
  clock += elapsed * rate; if (!paused) mediaClock = (mediaClock + elapsed * rate) % demoDuration;
  input('time').value = String(mediaClock);
  const canvas = renderer.domElement, parent = canvas.parentElement!;
  const w = parent.clientWidth, h = Math.max(100, parent.clientHeight - 52), half = Math.floor(w / 2);
  if (canvas.width !== w || canvas.height !== h) renderer.setSize(w, h, false);
  const start = performance.now();
  if (timer && queries.length && gl.getQueryParameter(queries[0], gl.QUERY_RESULT_AVAILABLE)) {
    const query = queries.shift()!;
    if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) {
      gpuTimes.push(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6);
      if (gpuTimes.length > 600) gpuTimes.shift();
    }
    gl.deleteQuery(query);
  }
  const query = timer && queries.length < 4 ? gl.createQuery() : null;
  if (query) gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
  renderer.setScissorTest(false); renderer.setViewport(0, 0, w, h); renderer.clear();
  const base: BackgroundSettings = {
    mode: 'liquid-orbit', artworkDataUrl: artwork, liquidOrbit: config,
    reducedMotion: reduced, paused, grain, motion: 1, intensity: 1, darkVeil: .3,
  };
  renderer.setScissorTest(true);
  for (let i = 0; i < 2; i++) {
    const bg = i ? right : left;
    const mode = !i && comparison === 'before' ? 'artwork' : 'liquid-orbit';
    const treatment = comparison === 'treatments' ? (i ? 'fluid' : 'orbit') : config.treatment;
    const settings = { ...base, mode, liquidOrbit: { ...config, treatment,
      speed: !i && comparison === 'static' ? 0 : config.speed } } as BackgroundSettings;
    bg.update(half, h, clock, defaultPalette, settings);
    bg.prepare(renderer);
    renderer.setViewport(i * half, 0, half, h); renderer.setScissor(i * half, 0, half, h);
    renderer.render(bg.scene, bg.camera); renderer.clearDepth();
    if (style && motion.sample(style, demoLines, mediaClock, {
      width: half, height: h, foreground: '#fff', active: '#fff', muted: '#b5b8c5',
      highlightBackground: '#f4f2ed', highlightForeground: '#14151a', font: 'Inter Variable',
      weight: 600, size: .8, intensity: 1, speed: 1, reducedMotion: reduced, motionBlur: .1,
    })) renderer.render(motion.scene, motion.camera);
  }
  renderer.setScissorTest(false);
  if (query) { gl.endQuery(timer.TIME_ELAPSED_EXT); queries.push(query); }
  timings.push(performance.now() - start); frameIntervals.push(interval);
  if (timings.length > 600) { timings.shift(); frameIntervals.shift(); }
  if (timings.length % 30 === 0) {
    const sorted = [...timings].sort((a,b)=>a-b);
    get('stats').textContent = `CPU submit p95 ${sorted[Math.floor(sorted.length*.95)].toFixed(2)} ms · textures ${renderer.info.memory.textures}`;
  }
  if (!paused || left.isAnimated() || right.isAnimated()) wake();
}
get('play').onclick = () => { paused = !paused; get('play').textContent = paused ? 'Resume' : 'Pause'; wake(); };
select('rate').onchange = e => { rate = Number((e.target as HTMLSelectElement).value); wake(); };
select('comparison').onchange = () => {
  comparison = select('comparison').value;
  get('left-label').textContent = comparison === 'before' ? 'Existing blurred artwork' : comparison === 'treatments' ? 'Orbit' : 'Static artwork';
  get('right-label').textContent = comparison === 'treatments' ? 'Fluid' : 'Liquid Orbit';
  wake();
};
select('style').onchange = () => { style = select('style').value; wake(); };
select('art').onchange = () => { ++changeGeneration; changeArt(Number(select('art').value)); };
input('reduced').onchange = () => { reduced = input('reduced').checked; wake(); };
input('grain').oninput = () => { grain = input('grain').valueAsNumber; wake(); };
input('time').oninput = () => { mediaClock = input('time').valueAsNumber; wake(); };
get('next').onclick = () => { ++changeGeneration; changeArt((artIndex + 1) % 6); };
get('rapid').onclick = () => {
  const generation = ++changeGeneration;
  for (let i = 0; i < 8; i++) setTimeout(() => { if (generation === changeGeneration) changeArt((artIndex + 1) % 6); }, i * 220);
};
input('file').onchange = () => {
  const file = input('file').files?.[0]; if (!file || file.size > 8 * 1024 * 1024) return;
  const generation = ++changeGeneration, reader = new FileReader();
  reader.onload = () => { if (generation === changeGeneration) { artIndex = -1; setArt(String(reader.result)); } };
  reader.readAsDataURL(file);
};
get('controls').addEventListener('input', e => {
  const target = e.target as HTMLInputElement; const key = target.dataset.orbit;
  if (!key) return;
  config = normalizeOrbit({ ...config, [key]: target.type === 'range' ? target.valueAsNumber : target.value });
  const output = root.querySelector<HTMLOutputElement>(`[data-orbit-output="${key}"]`);
  if (output) output.value = target.value;
  get<HTMLTextAreaElement>('json').value = exportOrbit(config); wake();
});
get('controls').addEventListener('click', e => {
  const target = (e.target as Element).closest<HTMLButtonElement>('button'); if (!target) return;
  const action = target.dataset.action;
  if (action === 'orbit-preset') config = normalizeOrbit(orbitPresets[target.dataset.value!]);
  if (action === 'orbit-reset') config = normalizeOrbit(orbitDefaults);
  if (action === 'orbit-save') { custom = exportOrbit(config); localStorage.setItem('eonara.lab.liquid-orbit', custom); }
  if (action === 'orbit-load' && custom) config = decodeOrbit(custom) ?? config;
  if (action === 'orbit-export') {
    const url = URL.createObjectURL(new Blob([exportOrbit(config)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = 'liquid-orbit.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  controls(); wake();
});
get('import').onclick = () => {
  const value = decodeOrbit(get<HTMLTextAreaElement>('json').value);
  if (value) { config = value; controls(); wake(); } else get('notice').textContent = 'Invalid or incompatible Liquid Orbit JSON.';
};
renderer.domElement.addEventListener('webglcontextlost', event => { event.preventDefault(); });
renderer.domElement.addEventListener('webglcontextrestored', () => {
  left.contextRestored(); right.contextRestored(); last = performance.now(); wake();
});
document.addEventListener('visibilitychange', () => { last = performance.now(); if (!document.hidden) wake(); });
window.addEventListener('resize', wake);
window.addEventListener('pagehide', () => {
  cancelAnimationFrame(raf); for (const query of queries) gl.deleteQuery(query);
  left.dispose(); right.dispose(); motion.dispose(); renderer.dispose();
});
// Bounded instrumentation, development-only. No artwork bytes or metadata exported.
Object.assign(window, { orbitLab: {
  stats: () => ({ cpuSubmitMs: [...timings], frameIntervals: [...frameIntervals], gpuMs: [...gpuTimes], memory: { ...renderer.info.memory },
    programs: renderer.info.programs?.length, clock, paused, config: { ...config }, contextLost: renderer.getContext().isContextLost() }),
  fixture: changeArt,
  seek: (time: number) => { mediaClock = Math.max(0, Math.min(demoDuration, time)); wake(); },
  inspect: () => motion.inspect(),
  configure: (value: unknown) => { config = normalizeOrbit(value); controls(); wake(); },
  renderer, left, right,
} });
wake();
