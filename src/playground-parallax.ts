import '@fontsource-variable/inter'
import { WebGLRenderer } from 'three'
import { demoDuration, demoLines } from './demo'
import { allFixtureIds, getFixtureSpec } from './fixture'
import { BackgroundScene, demoStylePalette } from './color'
import { hexToLab } from './color/oklab'
import { semanticPalette } from './color/palette'
import { demoBackdrop } from './color/demoPresentation'
import { readableInk } from './color/materials'
import { MotionScene } from './motion'
import { defaultParallaxLensParams } from './motion/heroGeometry'
import { parallaxParamSpecs as sliderSpecs, parallaxPresets as PRESETS } from './motion/parallaxConfig'
import type { ParallaxOverrides } from './motion/types'
import { clamp } from './motion/timeline'

type DemoPalettePresetId = 'parallax-demo' | 'parallax-visual-demo' | 'cobalt-amber' | 'deep-rose'

interface PlaygroundState {
  styleId: 'fisheye' | 'fisheye-visual'
  fixtureId: 'demo' | string
  preset: 'restrained' | 'cinematic' | 'asymmetric' | 'custom'
  rate: 1 | 0.25
  paused: boolean
  timeMs: number
  horizontalCurvature: number
  verticalCurvature: number
  focalExpansion: number
  peripheralCompression: number
  slotSpacing: number
  cameraTilt: number
  lateralDisplacement: number
  typographyWeight: number
  highlightCurvature: number
  highlightCornerRadius: number
  transitionImpact: number
  demoPalette: DemoPalettePresetId
  quad: [string, string, string, string]
  cardBacking: string
  cardInk: string
}

const DEMO_QUADS: Record<DemoPalettePresetId, readonly [string, string, string, string]> = {
  'parallax-demo': ['#3b5a8c', '#a21559', '#684078', '#9e5a38'],
  'parallax-visual-demo': ['#77716a', '#c49a32', '#a67a26', '#49351c'],
  'cobalt-amber': ['#264b8c', '#187c9e', '#364178', '#d47c38'],
  'deep-rose': ['#482864', '#b41e66', '#723c84', '#c86842'],
}

const state: PlaygroundState = {
  styleId: 'fisheye',
  fixtureId: 'demo',
  preset: 'cinematic',
  rate: 1,
  paused: false,
  timeMs: 2450,
  horizontalCurvature: defaultParallaxLensParams.hCurve,
  verticalCurvature: defaultParallaxLensParams.vCurve,
  focalExpansion: defaultParallaxLensParams.focalExp,
  peripheralCompression: defaultParallaxLensParams.periphComp,
  slotSpacing: 1.00,
  cameraTilt: 1.00,
  lateralDisplacement: 1.00,
  typographyWeight: 465,
  highlightCurvature: 1.00,
  highlightCornerRadius: 0.145,
  transitionImpact: 1.00,
  demoPalette: 'parallax-demo',
  quad: [...DEMO_QUADS['parallax-demo']],
  cardBacking: '#f8f8fc',
  cardInk: '#11131a',
}

const styleEl = document.createElement('style')
styleEl.textContent = `
  *, *::before, *::after { box-sizing: border-box; }
  html, body { margin: 0; height: 100%; background: #090b10; color: #f3f5fc; font-family: "Inter Variable", sans-serif; }
  .pg-shell { display: grid; grid-template-columns: minmax(0, 1fr) 360px; height: 100vh; overflow: hidden; }
  .pg-stage-wrap { position: relative; display: flex; flex-direction: column; min-width: 0; background: #090b10; }
  .pg-stage { flex: 1; position: relative; overflow: hidden; }
  .pg-stage canvas { width: 100%; height: 100%; display: block; }
  .pg-hud { position: absolute; top: 14px; left: 16px; display: flex; gap: 8px; align-items: center; pointer-events: none; }
  .pg-badge { background: rgba(12,15,24,.78); border: 1px solid rgba(255,255,255,.16); border-radius: 999px; padding: 5px 11px; font-size: 11px; backdrop-filter: blur(12px); }
  .pg-transport { display: flex; align-items: center; gap: 8px; padding: 10px 14px; background: #10131c; border-top: 1px solid rgba(255,255,255,.10); font-size: 12px; }
  .pg-transport input[type="range"] { flex: 1; min-width: 0; }
  .pg-transport input[type="number"] { width: 82px; background: #181c29; border: 1px solid rgba(255,255,255,.16); color: #fff; border-radius: 6px; padding: 4px 6px; font-size: 11.5px; }
  .pg-panel { min-width: 0; overflow-y: auto; overflow-x: hidden; padding: 14px 16px 24px; background: #0f121b; border-left: 1px solid rgba(255,255,255,.10); display: grid; gap: 11px; align-content: start; font-size: 12px; }
  .pg-panel h1 { font-size: 14px; margin: 0; font-weight: 650; }
  .pg-sub { margin: 2px 0 0; color: #9fa7be; font-size: 11px; }
  .pg-row { display: grid; gap: 4px; min-width: 0; }
  .pg-row-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 11.5px; min-width: 0; }
  .pg-row-head output { color: #b7c0d8; font-variant-numeric: tabular-nums; flex-shrink: 0; }
  .pg-row input[type="range"], .pg-row select { width: 100%; min-width: 0; max-width: 100%; }
  .pg-presets { display: flex; gap: 6px; flex-wrap: wrap; }
  button, select { background: #1a2030; color: #f4f6fd; border: 1px solid rgba(255,255,255,.16); border-radius: 8px; padding: 5px 9px; font: inherit; font-size: 11.5px; cursor: pointer; max-width: 100%; }
  button[data-active="true"] { background: #f4f5fb; color: #11131a; border-color: #f4f5fb; font-weight: 600; }
  .pg-grid-2 { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 8px; min-width: 0; }
  .pg-swatches { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; min-width: 0; }
  .pg-swatches label { display: grid; gap: 3px; font-size: 10px; color: #9fa7be; }
  .pg-swatches input[type="color"] { width: 100%; height: 26px; border: 1px solid rgba(255,255,255,.2); background: transparent; border-radius: 6px; padding: 1px; }
  textarea.pg-json { width: 100%; min-width: 0; height: 136px; background: #0a0d14; color: #cfd6eb; border: 1px solid rgba(255,255,255,.14); border-radius: 8px; padding: 8px; font: 11px/1.45 Consolas, monospace; resize: vertical; }
`
document.head.append(styleEl)

const root = document.getElementById('playground-root')!
root.innerHTML = `
  <div class="pg-shell">
    <section class="pg-stage-wrap">
      <div class="pg-stage" id="pg-stage">
        <div class="pg-hud">
          <span class="pg-badge" id="pg-mode-badge">Parallax · Dev Workbench</span>
          <span class="pg-badge" id="pg-time-badge">2450 ms · 1x</span>
        </div>
      </div>
      <div class="pg-transport">
        <button type="button" id="pg-play">Pause</button>
        <button type="button" id="pg-rate" data-active="false">1x</button>
        <button type="button" id="pg-step-back">-16.7ms</button>
        <button type="button" id="pg-step-fwd">+16.7ms</button>
        <input type="range" id="pg-scrub" min="0" max="${demoDuration}" step="10" value="${state.timeMs}" />
        <input type="number" id="pg-seek-input" min="0" step="10" value="${state.timeMs}" />
        <button type="button" id="pg-seek-btn">Seek</button>
      </div>
    </section>
    <aside class="pg-panel">
      <div>
        <h1>Parallax Optical Workbench</h1>
        <p class="pg-sub">Dev-only inspection harness · separated from production app</p>
      </div>
      <div class="pg-grid-2">
        <label class="pg-row"><span>Style</span>
          <select id="pg-style">
            <option value="fisheye" selected>Parallax</option>
            <option value="fisheye-visual">Parallax Illustrated</option>
          </select>
        </label>
        <label class="pg-row"><span>Phrase fixture</span>
          <select id="pg-fixture">
            <option value="demo" selected>Demo sequence</option>
            ${allFixtureIds.map(id => `<option value="${id}">${id}</option>`).join('')}
          </select>
        </label>
      </div>
      <div class="pg-row">
        <span class="pg-row-head"><span>Presets</span><output id="pg-preset-label">Strong cinematic</output></span>
        <div class="pg-presets">
          <button type="button" data-preset="restrained">Restrained</button>
          <button type="button" data-preset="cinematic" data-active="true">Strong cinematic</button>
          <button type="button" data-preset="asymmetric">Asymmetric</button>
        </div>
      </div>
      <div id="pg-sliders"></div>
      <div class="pg-row">
        <label for="pg-palette">Demo Palette Preset</label>
        <select id="pg-palette">
          <option value="parallax-demo" selected>Parallax (#3b5a8c · #a21559 · #684078 · #9e5a38)</option>
          <option value="parallax-visual-demo">Parallax Illustrated (#77716a · #c49a32 · #a67a26)</option>
          <option value="cobalt-amber">Study · Cobalt & Amber</option>
          <option value="deep-rose">Study · Deep Rose</option>
        </select>
        <div class="pg-swatches">
          <label>Q0 <input type="color" data-quad="0" value="${state.quad[0]}"></label>
          <label>Q1 <input type="color" data-quad="1" value="${state.quad[1]}"></label>
          <label>Q2 <input type="color" data-quad="2" value="${state.quad[2]}"></label>
          <label>Q3 <input type="color" data-quad="3" value="${state.quad[3]}"></label>
        </div>
      </div>
      <div class="pg-grid-2">
        <label class="pg-row"><span>Highlight plate</span><input type="color" id="pg-card-bg" value="${state.cardBacking}"></label>
        <label class="pg-row"><span>Highlight ink</span><input type="color" id="pg-card-fg" value="${state.cardInk}"></label>
      </div>
      <div class="pg-row">
        <div class="pg-row-head"><span>Export JSON</span><button type="button" id="pg-copy">Copy JSON</button></div>
        <textarea class="pg-json" id="pg-json" readonly></textarea>
      </div>
    </aside>
  </div>
`

const slidersHost = document.getElementById('pg-sliders')!
slidersHost.innerHTML = sliderSpecs.map(([k, label, min, max, step]) => `
  <div class="pg-row">
    <label class="pg-row-head" for="s-${k}"><span>${label}</span><output id="o-${k}">${state[k]}</output></label>
    <input id="s-${k}" type="range" data-param="${k}" min="${min}" max="${max}" step="${step}" value="${state[k]}">
  </div>
`).join('')

const stage = document.getElementById('pg-stage')!
const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'low-power', preserveDrawingBuffer: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
renderer.autoClear = false
stage.append(renderer.domElement)
const background = new BackgroundScene()
const motion = new MotionScene()

function activeCueSource() {
  if (state.fixtureId === 'demo') return { lines: demoLines, durationMs: demoDuration }
  const spec = getFixtureSpec(state.fixtureId)
  return { lines: spec.lines, durationMs: spec.durationMs }
}

function buildOverrides(): ParallaxOverrides {
  return {
    horizontalCurvature: state.horizontalCurvature,
    verticalCurvature: state.verticalCurvature,
    focalExpansion: state.focalExpansion,
    peripheralCompression: state.peripheralCompression,
    slotSpacing: state.slotSpacing,
    cameraTilt: state.cameraTilt,
    lateralDisplacement: state.lateralDisplacement,
    typographyWeight: state.typographyWeight,
    highlightCurvature: state.highlightCurvature,
    highlightCornerRadius: state.highlightCornerRadius,
    transitionImpact: state.transitionImpact,
  }
}

let lastJsonText = ''
function syncUi() {
  for (const [k] of sliderSpecs) {
    const input = document.getElementById(`s-${k}`) as HTMLInputElement
    const out = document.getElementById(`o-${k}`) as HTMLOutputElement
    input.value = String(state[k])
    out.textContent = typeof state[k] === 'number' ? Number(state[k]).toFixed(k === 'highlightCornerRadius' ? 3 : k === 'typographyWeight' ? 0 : 2) : String(state[k])
  }
  document.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach(btn => {
    btn.dataset.active = String(btn.dataset.preset === state.preset)
  })
  ;(document.getElementById('pg-preset-label')!).textContent =
    state.preset === 'restrained' ? 'Restrained' : state.preset === 'cinematic' ? 'Strong cinematic' : state.preset === 'asymmetric' ? 'Asymmetric' : 'Custom'
  const scrub = document.getElementById('pg-scrub') as HTMLInputElement
  scrub.max = String(activeCueSource().durationMs)
  if (document.activeElement !== scrub) scrub.value = String(Math.round(state.timeMs))
  const seekInput = document.getElementById('pg-seek-input') as HTMLInputElement
  if (document.activeElement !== seekInput) seekInput.value = String(Math.round(state.timeMs))
  ;(document.getElementById('pg-play')!).textContent = state.paused ? 'Play' : 'Pause'
  const rateBtn = document.getElementById('pg-rate')!
  rateBtn.textContent = `${state.rate}x`
  rateBtn.dataset.active = String(state.rate !== 1)
  ;(document.getElementById('pg-time-badge')!).textContent = `${Math.round(state.timeMs)} ms · ${state.rate}x`
  ;(document.getElementById('pg-mode-badge')!).textContent =
    `${state.styleId === 'fisheye' ? 'Parallax' : 'Parallax Illustrated'} · Dev Workbench`
  const jsonEl = document.getElementById('pg-json') as HTMLTextAreaElement
  const nextJson = JSON.stringify({
    styleId: state.styleId,
    preset: state.preset,
    timeMs: Math.round(state.timeMs * 100) / 100,
    parallaxOverrides: buildOverrides(),
    quad: state.quad,
    highlightBackground: state.cardBacking,
    highlightForeground: state.cardInk,
  }, null, 2)
  if (nextJson !== lastJsonText && document.activeElement !== jsonEl) {
    lastJsonText = nextJson
    jsonEl.value = nextJson
  }
}

let lastNow = performance.now()
function draw(now = performance.now()) {
  const dt = clamp(now - lastNow, 0, 48)
  lastNow = now
  const { lines, durationMs } = activeCueSource()
  if (!state.paused) {
    state.timeMs = (state.timeMs + dt * state.rate) % durationMs
  }
  const w = Math.max(100, stage.clientWidth)
  const h = Math.max(100, stage.clientHeight)
  renderer.setSize(w, h, false)
  const basePalette = state.styleId === 'fisheye' && state.demoPalette === 'parallax-demo'
    ? demoStylePalette('fisheye')
    : state.styleId === 'fisheye-visual' && state.demoPalette === 'parallax-visual-demo'
      ? demoStylePalette('fisheye-visual')
      : semanticPalette(hexToLab(state.quad[0]), hexToLab(state.quad[1]), hexToLab(state.quad[3]), true)
  const bgOpts = demoBackdrop({
    mode: 'atmospheric',
    grain: 0.23,
    intensity: 0.78,
    darkVeil: 0.36,
    brightness: 1,
    saturation: 1,
    vibrance: 1,
    highlightShoulder: 1,
    vignette: 0.72,
    demoQuad: state.quad,
  }, true)
  renderer.setClearColor(0x090b10, 1)
  renderer.clear()
  background.update(w, h, 1200 + state.timeMs * 0.5, basePalette, bgOpts, renderer.getPixelRatio())
  renderer.render(background.scene, background.camera)
  renderer.clearDepth()

  motion.sample(state.styleId, lines, state.timeMs, {
    width: w,
    height: h,
    size: 1,
    intensity: 1,
    speed: 1,
    reducedMotion: false,
    font: 'Inter Variable',
    foreground: basePalette.foreground,
    active: basePalette.foreground,
    muted: basePalette.mutedForeground,
    highlightBackground: state.styleId === 'fisheye' ? state.cardBacking : basePalette.accent,
    highlightForeground: state.styleId === 'fisheye' ? state.cardInk : readableInk(basePalette.accent),
    parallaxOverrides: state.styleId === 'fisheye' ? buildOverrides() : undefined,
    pixelRatio: renderer.getPixelRatio(),
  })
  renderer.render(motion.scene, motion.camera)
  syncUi()
  requestAnimationFrame(draw)
}

document.addEventListener('input', e => {
  const target = e.target
  if (!(target instanceof HTMLInputElement)) return
  if (target.id === 'pg-scrub') {
    state.paused = true
    state.timeMs = target.valueAsNumber
    syncUi()
    return
  }
  const param = target.dataset.param as keyof PlaygroundState | undefined
  if (param) {
    ;(state as unknown as Record<string, unknown>)[param] = target.valueAsNumber
    state.preset = 'custom'
    syncUi()
    return
  }
  const q = target.dataset.quad
  if (q !== undefined) {
    state.quad[Number(q)] = target.value
    syncUi()
    return
  }
  if (target.id === 'pg-card-bg') { state.cardBacking = target.value; syncUi() }
  if (target.id === 'pg-card-fg') { state.cardInk = target.value; syncUi() }
})

document.addEventListener('change', e => {
  const target = e.target
  if (!(target instanceof HTMLSelectElement)) return
  if (target.id === 'pg-style') {
    state.styleId = target.value as 'fisheye' | 'fisheye-visual'
    state.demoPalette = state.styleId === 'fisheye' ? 'parallax-demo' : 'parallax-visual-demo'
    state.quad = [...DEMO_QUADS[state.demoPalette]]
    ;(document.getElementById('pg-palette') as HTMLSelectElement).value = state.demoPalette
    syncUi()
  } else if (target.id === 'pg-fixture') {
    state.fixtureId = target.value
    state.timeMs = Math.min(state.timeMs, activeCueSource().durationMs - 1)
    syncUi()
  } else if (target.id === 'pg-palette') {
    state.demoPalette = target.value as DemoPalettePresetId
    state.quad = [...DEMO_QUADS[state.demoPalette]]
    document.querySelectorAll<HTMLInputElement>('[data-quad]').forEach(inp => {
      inp.value = state.quad[Number(inp.dataset.quad)]
    })
    syncUi()
  }
})

document.addEventListener('click', e => {
  const btn = e.target instanceof Element ? e.target.closest('button') : null
  if (!btn) return
  if (btn.id === 'pg-play') state.paused = !state.paused
  else if (btn.id === 'pg-rate') state.rate = state.rate === 1 ? 0.25 : 1
  else if (btn.id === 'pg-step-back') { state.paused = true; state.timeMs = Math.max(0, state.timeMs - 1000 / 60) }
  else if (btn.id === 'pg-step-fwd') { state.paused = true; state.timeMs = (state.timeMs + 1000 / 60) % activeCueSource().durationMs }
  else if (btn.id === 'pg-seek-btn') {
    state.paused = true
    const val = (document.getElementById('pg-seek-input') as HTMLInputElement).valueAsNumber
    if (Number.isFinite(val)) state.timeMs = clamp(val, 0, activeCueSource().durationMs - 1)
  } else if (btn.id === 'pg-copy') {
    void navigator.clipboard?.writeText((document.getElementById('pg-json') as HTMLTextAreaElement).value)
  } else if (btn.dataset.preset && btn.dataset.preset in PRESETS) {
    Object.assign(state, PRESETS[btn.dataset.preset as 'restrained' | 'cinematic' | 'asymmetric'])
  }
  syncUi()
})

;(window as unknown as { __parallaxPlayground: unknown }).__parallaxPlayground = {
  getState: () => ({ ...state, parallaxOverrides: buildOverrides() }),
  seek: (ms: number) => { state.paused = true; state.timeMs = clamp(ms, 0, activeCueSource().durationMs - 1); syncUi() },
  applyPreset: (p: 'restrained' | 'cinematic' | 'asymmetric') => { Object.assign(state, PRESETS[p]); syncUi() },
}

syncUi()
requestAnimationFrame(draw)
