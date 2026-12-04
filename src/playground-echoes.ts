import '@fontsource-variable/inter'
import { WebGLRenderer } from 'three'
import { BackgroundScene, defaultBackgroundSettings, manualPalette } from './color'
import { demoDuration, demoLines } from './demo'
import { MotionScene } from './motion'
import {
  defaultEchoesParams,
  echoesBooleanSpecs,
  echoesControlSpecs,
  echoesParamSpecs,
  echoesPresets,
  echoesSelectSpecs,
  echoesTextSpecs,
  parseEchoesConfig,
  resolveEchoesParams,
  serializeEchoesConfig,
  type EchoesBooleanKey,
  type EchoesControlGroup,
  type EchoesEnumKey,
  type EchoesMotionProfile,
  type EchoesNumericKey,
  type EchoesParams,
} from './motion/echoesConfig'
import type { LyricLine, MotionOptions } from './motion/types'
import { BaselineEchoesScene } from './playground-echoes-baseline'

type CompareMode = 'candidate' | 'baseline' | 'split'
type PresetKey = EchoesMotionProfile
type MutableEchoesParams = { -readonly [K in keyof EchoesParams]: EchoesParams[K] }

interface SampleConversation {
  id: string
  label: string
  durationMs: number
  lines: LyricLine[]
}

function makeLine(text: string, startMs: number, durMs: number): LyricLine {
  const words = text.split(' ')
  const weights = words.map(w => Math.sqrt(w.length + 2))
  const total = weights.reduce((a, b) => a + b, 0)
  let t = startMs
  return {
    text,
    startMs,
    endMs: startMs + durMs,
    words: words.map((w, i) => {
      const next = t + (durMs * weights[i]) / total
      const out = { text: w, startMs: Math.round(t), endMs: Math.round(next) }
      t = next
      return out
    }),
  }
}

const CONVERSATIONS: SampleConversation[] = [
  {
    id: 'verci',
    label: 'Verci 4-Line',
    durationMs: 7400,
    lines: [
      makeLine('Streetlights hum when you walk in', 100, 1300),
      makeLine('Every clock in the city slows down', 1480, 1420),
      makeLine('I keep your name like a lucky coin', 3000, 1450),
      makeLine('Dance with me till the morning sun', 4560, 1900),
    ],
  },
  {
    id: 'demo',
    label: 'Demo + Maps',
    durationMs: demoDuration,
    lines: demoLines as LyricLine[],
  },
  {
    id: 'multiline',
    label: 'Long Multiline',
    durationMs: 7800,
    lines: [
      makeLine('Lanterns silently reflect through amber windows along the harbor', 120, 1750),
      makeLine('Wait here by the quiet corner until the rain clears', 1980, 1650),
      makeLine('We followed every paper sign across the empty silver avenue', 3760, 1850),
      makeLine('Stay right there', 5740, 1400),
    ],
  },
  {
    id: 'rapid',
    label: 'Rapid Alternating',
    durationMs: 5200,
    lines: [
      makeLine('Are you awake', 80, 560),
      makeLine('Almost', 660, 420),
      makeLine('Come outside right now', 1100, 620),
      makeLine('Give me two minutes', 1740, 540),
      makeLine('Hurry the sky is turning gold', 2300, 780),
      makeLine('On the stairs already', 3100, 900),
    ],
  },
]

const PALETTES = [
  { id: 'blue', label: 'Track Blue', primary: '#2d7ef7', secondary: '#5aa7ff', accent: '#79b8ff', surface: '#17233b', bg: '#0c1629' },
  { id: 'warm', label: 'Warm Coral', primary: '#d95f36', secondary: '#e8a258', accent: '#f6ba78', surface: '#321a14', bg: '#1e100c' },
  { id: 'violet', label: 'Midnight Violet', primary: '#784cd0', secondary: '#b078ef', accent: '#d1a6ff', surface: '#22153a', bg: '#130b24' },
  { id: 'mono', label: 'Monochrome Slate', primary: '#6b6e78', secondary: '#555862', accent: '#a8acb8', surface: '#25262a', bg: '#121316' },
]

const style = document.createElement('style')
style.textContent = `
  :root {
    color-scheme: dark;
    font-family: 'Inter Variable', 'Inter', system-ui, sans-serif;
    background: #080a10;
    color: #eef1f8;
  }
  * { box-sizing: border-box; }
  body { margin: 0; height: 100vh; overflow: hidden; background: #080a10; }
  .lab { display: grid; grid-template-columns: 1fr 390px; height: 100vh; }
  .stage-col { display: flex; flex-direction: column; min-width: 0; background: #07090f; }
  .topbar {
    display: flex; align-items: center; gap: 8px; padding: 9px 14px;
    background: rgba(16, 20, 30, 0.92); border-bottom: 1px solid rgba(255,255,255,0.08);
    flex-wrap: wrap;
  }
  .brand { font-size: 13px; font-weight: 600; letter-spacing: 0.04em; color: #dbe4ff; margin-right: 6px; }
  .seg { display: inline-flex; background: rgba(255,255,255,0.06); border-radius: 9px; padding: 2px; gap: 2px; }
  .seg button, .btn {
    border: 0; border-radius: 7px; padding: 6px 10px; font-size: 12px; font-weight: 500;
    color: #b7c2da; background: transparent; cursor: pointer; font-family: inherit;
  }
  .seg button.active { background: #2663eb; color: #fff; }
  .btn { background: rgba(255,255,255,0.08); color: #edf1fc; }
  .btn:hover, .seg button:hover:not(.active) { background: rgba(255,255,255,0.13); }
  select, input[type="text"] {
    background: rgba(255,255,255,0.08); color: #eef1f8; border: 1px solid rgba(255,255,255,0.14);
    border-radius: 7px; padding: 5px 8px; font-size: 12px; font-family: inherit;
  }
  .sidebar select, .sidebar input[type="text"] { width: 100%; margin-top: 3px; }
  .viewports { position: relative; flex: 1; display: grid; grid-template-columns: 1fr; min-height: 0; }
  .viewports.split { grid-template-columns: 1fr 1fr; gap: 2px; background: rgba(255,255,255,0.12); }
  .pane { position: relative; width: 100%; height: 100%; overflow: hidden; }
  .pane canvas { width: 100%; height: 100%; display: block; }
  .pane-tag {
    position: absolute; top: 12px; left: 12px; padding: 4px 10px; border-radius: 999px;
    background: rgba(10, 14, 24, 0.72); border: 1px solid rgba(255,255,255,0.14);
    font-size: 11px; font-weight: 600; color: #e2e8f8; backdrop-filter: blur(8px); pointer-events: none;
  }
  .transport {
    display: flex; align-items: center; gap: 8px; padding: 10px 14px;
    background: rgba(16, 20, 30, 0.92); border-top: 1px solid rgba(255,255,255,0.08);
  }
  .transport input[type="range"] { flex: 1; accent-color: #3b82f6; }
  .time-readout { font-variant-numeric: tabular-nums; font-size: 12px; color: #b7c2da; min-width: 108px; text-align: right; }
  .sidebar {
    border-left: 1px solid rgba(255,255,255,0.08); background: #0d1018;
    display: flex; flex-direction: column; min-height: 0;
  }
  .sidebar-head {
    padding: 12px 14px; border-bottom: 1px solid rgba(255,255,255,0.08);
    display: flex; align-items: center; justify-content: space-between; gap: 8px;
  }
  .sliders { flex: 1; overflow-y: auto; padding: 10px 14px 18px; }
  .group-title {
    margin: 14px 0 8px; font-size: 10.5px; font-weight: 700; text-transform: uppercase;
    letter-spacing: 0.08em; color: #7e8aa6;
  }
  .group-title:first-child { margin-top: 2px; }
  .control { margin-bottom: 10px; }
  .control-top { display: flex; justify-content: space-between; align-items: center; font-size: 12px; margin-bottom: 3px; }
  .control-val { font-variant-numeric: tabular-nums; color: #8fb4ff; }
  .control input[type="range"] { width: 100%; accent-color: #3b82f6; margin: 0; }
  .control-toggle { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; cursor: pointer; }
  .control-desc { font-size: 10.5px; color: #707b96; margin-top: 2px; line-height: 1.3; }
  .json-box {
    border-top: 1px solid rgba(255,255,255,0.08); padding: 10px 14px; background: #090c13;
  }
  .json-box pre {
    margin: 8px 0 0; max-height: 120px; overflow: auto; font-size: 10.5px; line-height: 1.35;
    color: #9cb2dc; background: rgba(255,255,255,0.03); padding: 8px; border-radius: 6px;
  }
`
document.head.append(style)

const root = document.getElementById('lab-root')!
root.innerHTML = `
  <div class="lab">
    <div class="stage-col">
      <div class="topbar">
        <span class="brand">ECHOES MOTION LAB <small style="opacity:.6">DEV ONLY</small></span>
        <div class="seg" role="group" aria-label="Comparison view">
          <button data-view="candidate" class="active">Candidate</button>
          <button data-view="baseline">Baseline (c6b0f6c)</button>
          <button data-view="split">Split</button>
        </div>
        <div class="seg" role="group" aria-label="Motion Profile">
          <button data-preset="Expressive" class="active">Expressive</button>
          <button data-preset="Natural">Natural</button>
          <button data-preset="Fluid">Fluid</button>
        </div>
        <select id="pattern-quick" aria-label="Conversation pattern"></select>
        <select id="maps-quick" aria-label="Map attachments"></select>
        <select id="conv-select" aria-label="Conversation fixture"></select>
        <select id="pal-select" aria-label="Album palette"></select>
        <label style="font-size:12px;display:inline-flex;align-items:center;gap:5px;color:#b7c2da;cursor:pointer">
          <input id="overlay-toggle" type="checkbox" /> Overlay
        </label>
      </div>
      <div id="viewports" class="viewports">
        <div id="pane-main" class="pane">
          <span id="tag-main" class="pane-tag">Candidate (Current)</span>
        </div>
        <div id="pane-split" class="pane" hidden>
          <span class="pane-tag">Baseline (c6b0f6c)</span>
        </div>
      </div>
      <div class="transport">
        <button id="play-btn" class="btn">Pause</button>
        <div class="seg" role="group" aria-label="Playback speed">
          <button data-rate="1" class="active">1x</button>
          <button data-rate="0.25">0.25x</button>
        </div>
        <button id="step-back" class="btn" title="Step back 16.7ms">-1f</button>
        <button id="step-fwd" class="btn" title="Step forward 16.7ms">+1f</button>
        <input id="scrub" type="range" min="0" max="7400" step="1" value="1850" aria-label="Timeline scrub" />
        <span id="time-readout" class="time-readout">1850 / 7400 ms</span>
      </div>
    </div>
    <aside class="sidebar">
      <div class="sidebar-head">
        <strong style="font-size:13px">${echoesControlSpecs.length} Echoes Controls</strong>
        <div style="display:flex;gap:6px">
          <button id="reset-btn" class="btn">Reset</button>
          <button id="copy-btn" class="btn">Copy JSON</button>
        </div>
      </div>
      <div id="sliders" class="sliders"></div>
      <div class="json-box">
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;color:#8a96b2">
          <span>Active Config JSON</span>
          <span id="copy-status"></span>
        </div>
        <pre id="json-out"></pre>
      </div>
    </aside>
  </div>
`

let viewMode: CompareMode = 'candidate'
let activePreset: PresetKey = 'Expressive'
let params: MutableEchoesParams = { ...defaultEchoesParams }
let conversation = CONVERSATIONS[0]
let palSpec = PALETTES[0]
let overlayMode = false
let playing = true
let playbackRate = 1
let timeMs = 4600
let lastTick = performance.now()

const paneMain = document.getElementById('pane-main')!
const paneSplit = document.getElementById('pane-split')!
const viewports = document.getElementById('viewports')!
const tagMain = document.getElementById('tag-main')!
const scrub = document.getElementById('scrub') as HTMLInputElement
const timeReadout = document.getElementById('time-readout')!
const playBtn = document.getElementById('play-btn')!
const jsonOut = document.getElementById('json-out')!
const copyStatus = document.getElementById('copy-status')!

const convSelect = document.getElementById('conv-select') as HTMLSelectElement
for (const c of CONVERSATIONS) {
  const o = document.createElement('option')
  o.value = c.id
  o.textContent = c.label
  convSelect.append(o)
}
const palSelect = document.getElementById('pal-select') as HTMLSelectElement
for (const p of PALETTES) {
  const o = document.createElement('option')
  o.value = p.id
  o.textContent = p.label
  palSelect.append(o)
}

const patternQuick = document.getElementById('pattern-quick') as HTMLSelectElement
for (const opt of echoesSelectSpecs.find(s => s.id === 'conversationPattern')!.options) {
  const o = document.createElement('option')
  o.value = opt.value
  o.textContent = opt.label
  patternQuick.append(o)
}
const mapsQuick = document.getElementById('maps-quick') as HTMLSelectElement
for (const opt of echoesSelectSpecs.find(s => s.id === 'mapAttachments')!.options) {
  const o = document.createElement('option')
  o.value = opt.value
  o.textContent = `Maps: ${opt.label}`
  mapsQuick.append(o)
}

const slidersEl = document.getElementById('sliders')!
const sliderInputs = new Map<EchoesNumericKey, { input: HTMLInputElement; val: HTMLElement; unit: string; step: number }>()
const selectInputs = new Map<EchoesEnumKey, HTMLSelectElement>()
const booleanInputs = new Map<EchoesBooleanKey, HTMLInputElement>()
const textInputs = new Map<'timestampHeader', HTMLInputElement>()

const groups: Array<{ id: EchoesControlGroup; title: string }> = [
  { id: 'modes', title: 'Runtime Modes' },
  { id: 'layout', title: 'Typography & Layout' },
  { id: 'color', title: 'Color & Bubble Luminance' },
  { id: 'bubble', title: 'Capsule & Tail' },
  { id: 'outline', title: 'Arrival Outline' },
  { id: 'entry', title: 'Cohesive Entry' },
  { id: 'words', title: 'Word Writing' },
  { id: 'history', title: 'Connected History' },
  { id: 'header', title: 'Conversation Header' },
]

for (const g of groups) {
  const h = document.createElement('div')
  h.className = 'group-title'
  h.textContent = g.title
  slidersEl.append(h)

  for (const spec of echoesSelectSpecs.filter(s => s.group === g.id)) {
    const wrap = document.createElement('div')
    wrap.className = 'control'
    wrap.innerHTML = `
      <div class="control-top">
        <label for="param-${spec.id}">${spec.label}</label>
      </div>
      <select id="param-${spec.id}" data-select="${spec.id}"></select>
      <div class="control-desc">${spec.description}</div>
    `
    slidersEl.append(wrap)
    const sel = wrap.querySelector('select')!
    for (const opt of spec.options) {
      const o = document.createElement('option')
      o.value = opt.value
      o.textContent = opt.label
      sel.append(o)
    }
    selectInputs.set(spec.id, sel)
    sel.addEventListener('change', () => {
      if (spec.id === 'motionProfile') {
        setPreset(sel.value as PresetKey)
        return
      }
      ;(params as Record<string, unknown>)[spec.id] = sel.value
      syncParamUi()
    })
  }

  for (const spec of echoesBooleanSpecs.filter(s => s.group === g.id)) {
    const wrap = document.createElement('div')
    wrap.className = 'control'
    wrap.innerHTML = `
      <label class="control-toggle" for="param-${spec.id}">
        <span>${spec.label}</span>
        <input id="param-${spec.id}" data-bool="${spec.id}" type="checkbox" />
      </label>
      <div class="control-desc">${spec.description}</div>
    `
    slidersEl.append(wrap)
    const cb = wrap.querySelector('input')!
    booleanInputs.set(spec.id, cb)
    cb.addEventListener('change', () => {
      params[spec.id] = cb.checked
      syncParamUi()
    })
  }

  for (const spec of echoesTextSpecs.filter(s => s.group === g.id)) {
    const wrap = document.createElement('div')
    wrap.className = 'control'
    wrap.innerHTML = `
      <div class="control-top">
        <label for="param-${spec.id}">${spec.label}</label>
      </div>
      <input id="param-${spec.id}" data-text="${spec.id}" type="text" maxlength="${spec.maxLength}" />
      <div class="control-desc">${spec.description}</div>
    `
    slidersEl.append(wrap)
    const inp = wrap.querySelector('input')!
    textInputs.set(spec.id, inp)
    inp.addEventListener('input', () => {
      params[spec.id] = inp.value
      syncParamUi()
    })
  }

  for (const spec of echoesParamSpecs.filter(s => s.group === g.id)) {
    const wrap = document.createElement('div')
    wrap.className = 'control'
    wrap.innerHTML = `
      <div class="control-top">
        <label for="param-${spec.id}">${spec.label}</label>
        <span class="control-val" id="val-${spec.id}"></span>
      </div>
      <input id="param-${spec.id}" data-param="${spec.id}" type="range" min="${spec.min}" max="${spec.max}" step="${spec.step}" value="${params[spec.id]}" />
      <div class="control-desc">${spec.description}</div>
    `
    slidersEl.append(wrap)
    const input = wrap.querySelector('input')!
    const val = wrap.querySelector('.control-val')! as HTMLElement
    sliderInputs.set(spec.id, { input, val, unit: spec.unit, step: spec.step })
    input.addEventListener('input', () => {
      params[spec.id] = Number(input.value)
      syncParamUi()
    })
  }
}

function syncParamUi() {
  for (const spec of echoesParamSpecs) {
    const entry = sliderInputs.get(spec.id)!
    const v = params[spec.id]
    entry.input.value = String(v)
    entry.val.textContent = `${Number.isInteger(spec.step) ? v.toFixed(0) : v.toFixed(spec.step < 0.01 ? 3 : 2)} ${entry.unit}`
  }
  for (const [key, sel] of selectInputs) sel.value = String(params[key])
  for (const [key, cb] of booleanInputs) cb.checked = Boolean(params[key])
  for (const [key, inp] of textInputs) inp.value = String(params[key])
  patternQuick.value = params.conversationPattern
  mapsQuick.value = params.mapAttachments
  document.querySelectorAll<HTMLElement>('[data-preset]').forEach(b => b.classList.toggle('active', b.dataset.preset === activePreset))
  jsonOut.textContent = serializeEchoesConfig(params)
}

function setPreset(key: PresetKey) {
  activePreset = key
  // Preserve independent runtime mode selectors when switching motion profile
  const { conversationPattern, mapAttachments, timestampMode, timestampHeader, arrivalOutlineEnabled } = params
  params = {
    ...echoesPresets[key],
    motionProfile: key,
    conversationPattern,
    mapAttachments,
    timestampMode,
    timestampHeader,
    arrivalOutlineEnabled,
  }
  syncParamUi()
}

function setViewMode(mode: CompareMode) {
  viewMode = mode
  document.querySelectorAll<HTMLElement>('[data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === mode))
  viewports.classList.toggle('split', mode === 'split')
  paneSplit.hidden = mode !== 'split'
  tagMain.textContent = mode === 'baseline' ? 'Baseline (c6b0f6c)' : 'Candidate (Current)'
}

document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(btn => {
  btn.addEventListener('click', () => setViewMode(btn.dataset.view as CompareMode))
})
document.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach(btn => {
  btn.addEventListener('click', () => setPreset(btn.dataset.preset as PresetKey))
})
document.querySelectorAll<HTMLButtonElement>('[data-rate]').forEach(btn => {
  btn.addEventListener('click', () => {
    playbackRate = Number(btn.dataset.rate)
    document.querySelectorAll<HTMLElement>('[data-rate]').forEach(b => b.classList.toggle('active', b === btn))
  })
})
patternQuick.addEventListener('change', () => {
  params.conversationPattern = patternQuick.value as EchoesParams['conversationPattern']
  syncParamUi()
})
mapsQuick.addEventListener('change', () => {
  params.mapAttachments = mapsQuick.value as EchoesParams['mapAttachments']
  syncParamUi()
})
convSelect.addEventListener('change', () => {
  conversation = CONVERSATIONS.find(c => c.id === convSelect.value) ?? CONVERSATIONS[0]
  scrub.max = String(conversation.durationMs)
  timeMs = Math.min(timeMs, conversation.durationMs - 1)
  scrub.value = String(Math.round(timeMs))
})
palSelect.addEventListener('change', () => {
  palSpec = PALETTES.find(p => p.id === palSelect.value) ?? PALETTES[0]
})
;(document.getElementById('overlay-toggle') as HTMLInputElement).addEventListener('change', e => {
  overlayMode = (e.target as HTMLInputElement).checked
})
playBtn.addEventListener('click', () => {
  playing = !playing
  playBtn.textContent = playing ? 'Pause' : 'Play'
  lastTick = performance.now()
})
document.getElementById('step-back')!.addEventListener('click', () => {
  playing = false
  playBtn.textContent = 'Play'
  timeMs = (timeMs - 16.67 + conversation.durationMs) % conversation.durationMs
})
document.getElementById('step-fwd')!.addEventListener('click', () => {
  playing = false
  playBtn.textContent = 'Play'
  timeMs = (timeMs + 16.67) % conversation.durationMs
})
scrub.addEventListener('input', () => {
  playing = false
  playBtn.textContent = 'Play'
  timeMs = Number(scrub.value)
})
document.getElementById('reset-btn')!.addEventListener('click', () => {
  activePreset = defaultEchoesParams.motionProfile
  params = { ...defaultEchoesParams }
  syncParamUi()
})
document.getElementById('copy-btn')!.addEventListener('click', async () => {
  const txt = serializeEchoesConfig(params)
  try {
    await navigator.clipboard.writeText(txt)
    copyStatus.textContent = 'Copied!'
    setTimeout(() => { copyStatus.textContent = '' }, 1600)
  } catch {
    copyStatus.textContent = 'Ready below'
  }
})

function makeRenderer(host: HTMLElement) {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.autoClear = false
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
  host.prepend(renderer.domElement)
  const bg = new BackgroundScene()
  const candidate = new MotionScene()
  const baseline = new BaselineEchoesScene()
  return { renderer, bg, candidate, baseline, w: 0, h: 0 }
}

const mainView = makeRenderer(paneMain)
let splitView: ReturnType<typeof makeRenderer> | undefined

function currentMotionOptions(w: number, h: number, includeEchoes: boolean): MotionOptions {
  return {
    width: w,
    height: h,
    size: 1,
    intensity: 1,
    speed: 1,
    font: "'Inter Variable', 'Inter', system-ui, sans-serif",
    reducedMotion: false,
    foreground: '#f7f8fc',
    active: '#ffffff',
    muted: '#b5bed4',
    highlightBackground: palSpec.primary,
    highlightForeground: '#f8fafc',
    primary: palSpec.primary,
    secondary: palSpec.secondary,
    surface: palSpec.surface,
    overlay: overlayMode,
    pixelRatio: Math.min(devicePixelRatio, 1.5),
    ...(includeEchoes ? { echoes: params } : {}),
  }
}

function drawView(view: ReturnType<typeof makeRenderer>, host: HTMLElement, useBaseline: boolean) {
  const w = host.clientWidth
  const h = host.clientHeight
  if (w < 10 || h < 10) return
  if (w !== view.w || h !== view.h) {
    view.w = w
    view.h = h
    view.renderer.setSize(w, h, false)
  }
  const palette = {
    ...manualPalette(palSpec.primary, palSpec.secondary, palSpec.accent),
    background: palSpec.bg,
    surface: palSpec.surface,
  }
  view.renderer.setClearColor(overlayMode ? 0x0b0f18 : 0x090d16, overlayMode ? 0.35 : 1)
  view.renderer.clear()
  if (!overlayMode) {
    view.bg.update(w, h, 1200 + timeMs * 0.5, palette, { ...defaultBackgroundSettings, grain: 0.14 }, view.renderer.getPixelRatio())
    view.renderer.render(view.bg.scene, view.bg.camera)
    view.renderer.clearDepth()
  }
  const opts = currentMotionOptions(w, h, !useBaseline)
  if (useBaseline) {
    if (view.baseline.sample(conversation.lines, timeMs, opts)) {
      view.renderer.render(view.baseline.scene, view.baseline.camera)
    }
  } else if (view.candidate.sample('message-thread', conversation.lines, timeMs, opts)) {
    view.renderer.render(view.candidate.scene, view.candidate.camera)
  }
}

function tick(now: number) {
  const dt = Math.min(100, Math.max(0, now - lastTick))
  lastTick = now
  if (playing) {
    timeMs = (timeMs + dt * playbackRate) % conversation.durationMs
    scrub.value = String(Math.round(timeMs))
  }
  timeReadout.textContent = `${Math.round(timeMs)} / ${conversation.durationMs} ms`

  if (viewMode === 'split') {
    if (!splitView) splitView = makeRenderer(paneSplit)
    drawView(mainView, paneMain, false)
    drawView(splitView, paneSplit, true)
  } else {
    drawView(mainView, paneMain, viewMode === 'baseline')
  }
  requestAnimationFrame(tick)
}

Object.defineProperty(window, '__echoesLab', {
  value: {
    getParams: () => ({ ...params }),
    setParam: <K extends keyof EchoesParams>(k: K, v: EchoesParams[K]) => {
      if (k === 'motionProfile') {
        setPreset(v as PresetKey)
        return
      }
      params = { ...resolveEchoesParams({ ...params, [k]: v }) }
      syncParamUi()
    },
    importJson: (raw: string) => {
      params = { ...parseEchoesConfig(raw) }
      activePreset = params.motionProfile
      syncParamUi()
    },
    setPreset,
    setViewMode,
    seek: (ms: number) => {
      playing = false
      playBtn.textContent = 'Play'
      timeMs = Math.max(0, Math.min(conversation.durationMs - 1, ms))
      scrub.value = String(Math.round(timeMs))
    },
  },
})

syncParamUi()
requestAnimationFrame(tick)
