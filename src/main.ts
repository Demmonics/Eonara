import { MAX_LYRIC_BYTES, LYRIC_SIZE_ERROR } from './lyrics/parse';
import '@fontsource-variable/inter';
import '@fontsource-variable/playfair-display';
import './style.css';
import { WebGLRenderer } from 'three';
import { demoDuration, demoLines, DemoTone } from './demo';
import { allFixtureIds, fixtureSpecs, getFixtureSpec } from './fixture';
import { demoBackdrop, galleryDemoTime } from './color/demoPresentation';
import type { FixtureSpec } from './fixture';
import { defaults, emit, isTauri, listen, loadSettings, native, onSettingsChange, PlaybackClock, saveSettings, trackKey } from './model';
import type { Artwork, BackgroundMode, CueLine, IllustrationMode, LiveCaptionSegment, LiveCaptionStatus, MediaSession, MediaSnapshot, Settings } from './model';
import { readLocal, writeLocal } from './storage';
import { WorkspaceUi } from './ui';
import type { MonitorInfo } from './ui';
import { MotionScene, styles } from './motion';
import type { EchoesParams, LyricLine } from './motion/types';
import { buildLiveCaptionDocument, estimateLyrics, GENERATED_CAPTION_BADGE, lookupLyrics, parseLyrics, shouldActivateLiveCaptions, timingCoverage } from './lyrics';
import type { LyricsResult } from './lyrics';
import { BackgroundScene, defaultPalette, demoStylePalette, manualPalette, PaletteTransition, paletteFromArtwork } from './color';
import type { DynamicPalette } from './color';
import { deriveMaterials, readableInk } from './color/materials';
import { normalizePoints, parseBlend, parseRotation } from './color/gradientState';
import { projectTransport } from './transport';
import { sceneVariantCases } from './motion/sceneVariants';
import { mapWorlds } from './motion/mapWorlds';
import { astronomicalFormations } from './motion/astronomy';
import { ImmersiveController } from './immersive';
import { artCacheStats, waitForArt } from './illustrations/runtime';

const root = document.getElementById('app')!;
const searchParams = new URLSearchParams(location.search);
const fixtureParam = searchParams.get('fixture');
const fixtureMode = fixtureParam !== null;
const overlay = searchParams.has('overlay') || (isTauri() && location.hash === '#overlay');
document.documentElement.classList.toggle('overlay', overlay);
if (fixtureMode && searchParams.get('stageOnly') === '1') {
  document.documentElement.classList.add('fixture-stage-only');
}
let settings = loadSettings();
const requestedStyle = fixtureMode ? searchParams.get('style') : null;
let preview = requestedStyle && styles.some(s => s.id === requestedStyle)
  ? requestedStyle
  : styles.some(s => s.id === settings.activeStyle) ? settings.activeStyle : styles[0].id;
if (fixtureMode) {
  const modeParam = searchParams.get('mode') as BackgroundMode | null;
  if (modeParam) settings = { ...settings, mode: modeParam };
}
let sessions: MediaSession[] = [];
let session: MediaSession | undefined;
let error = '';
let monitors: MonitorInfo[] = [];
let generation = 0;
let artworkRequest = 0;
let key = '';
let offset = 0;
let loading = false;
let lyrics: LyricsResult | undefined;
let localLyrics: LyricsResult | undefined;
let standaloneImport: LyricsResult | undefined;
let captionStatus: LiveCaptionStatus | undefined;
let liveCaptionSegments: LiveCaptionSegment[] = [];
let liveCaptionDoc: LyricsResult | undefined;
let abort: AbortController | undefined;
let artwork: Artwork | null = null;
let automaticPalette = defaultPalette;
let locked: DynamicPalette | undefined;
let selectedPalette = defaultPalette;
let palette = defaultPalette;
const transition = new PaletteTransition(defaultPalette);
const clock = new PlaybackClock();
let demo = true;
let paused = fixtureMode;
let fixtureContinuous = false;
let demoAnchor = performance.now();
const initialFixtureTime = fixtureMode ? Number(searchParams.get('time')) : NaN;
let demoPosition = Number.isFinite(initialFixtureTime) ? Math.max(0, initialFixtureTime) : 0;
let fixtureSpec: FixtureSpec = getFixtureSpec(fixtureParam);
let fixtureCustomLines: readonly LyricLine[] | undefined;
let fixtureDurationMs: number | undefined;
let fixtureReducedOverride: boolean | undefined = fixtureMode && searchParams.get('reduced') === '1' ? true : undefined;
let fixtureOverlayOverride: boolean | undefined;
let fixtureBgTimeMs: number | undefined;
let fixtureEchoesOverride: Partial<EchoesParams> | undefined;
const fixtureEchoesTrace: import('./motion/echoesEvents').EchoesTelemetry[] = [];
let fixturePalettePinned = false;
let fixtureSyntaxMotion: Partial<import('./motion/syntaxMotion').SyntaxMotion> | undefined;
let fixtureSyntaxEntry: Partial<import('./motion/syntaxEntry').SyntaxEntry> | undefined;
let fixtureSyntaxFreeze: number | undefined;
let stage!: HTMLElement;
let overlayCaptionBadge: HTMLElement | undefined;
let ui: WorkspaceUi | undefined;
let immersive: ImmersiveController | undefined;
let renderer: WebGLRenderer | undefined;
let motion: MotionScene | undefined;
let background: BackgroundScene | undefined;
let developer: import('./developer/inspector').DeveloperInspector | undefined;
let developerRevision=0;
async function syncDeveloper() {
  const revision=++developerRevision;
  if(!settings.developerMode||overlay){
    developer?.dispose();developer=undefined;invalidate();return;
  }
  if(developer)return;
  try {
    const {DeveloperInspector}=await import('./developer/inspector');
    if(revision!==developerRevision||!settings.developerMode||overlay)return;
    developer=new DeveloperInspector(stage,invalidate,()=>updateSetting('developerMode',false));
    invalidate();
  }catch(ex){notify(`Motion Inspector could not open: ${String(ex)}`)}
}
let frameRequest = 0;
let watchdog = 0;
let mediaLoading = false;
let refreshQueued = false;
let nextFrame = 0;
let lastTheme = 0;
let lastPaletteForDom: DynamicPalette | undefined;
let lastMaterialControls = '';
let width = 0, height = 0;
let galleryDirty = true;
let galleryAt = -Infinity;
let galleryIndex = 0;
let galleryWork = 0;
let currentFont = '';
let showing = !overlay;
const ownedFonts = new Set<string>();
const tone = new DemoTone();
const estimatedDocuments = new WeakMap<LyricsResult, LyricsResult>();
function authenticDocument(): LyricsResult | undefined {
  return lyrics ?? (!session ? standaloneImport : undefined);
}
function activeLiveCaptionDoc(): LyricsResult | undefined {
  const auth = authenticDocument();
  if (!shouldActivateLiveCaptions({
    liveCaptionsEnabled: settings.liveCaptions,
    demo,
    rehearsal: !demo && !session && !!standaloneImport,
    playing: !!session?.playing,
    authenticQuality: auth?.quality,
  })) return undefined;
  return liveCaptionDoc;
}
function presentationDocument(): LyricsResult | undefined {
  const raw = activeLiveCaptionDoc() ?? authenticDocument();
  if (!raw || !settings.estimated) return raw;
  let prepared = estimatedDocuments.get(raw);
  if (!prepared) { prepared = estimateLyrics(raw); estimatedDocuments.set(raw, prepared); }
  return prepared;
}
/** Read-only, content-redacted self diagnostics for local native qualification.
 * No metadata, lyric text, artwork, paths or listening history.
 */
function playbackDiagnostics() {
  const inspection = motion?.inspect();
  const units = inspection?.presentationUnits ?? [];
  return {
    demo, generation, loading, clockValid: clock.valid,
    playbackMs: clock.valid ? clock.at() : undefined,
    sourceQuality: (activeLiveCaptionDoc() ?? lyrics ?? standaloneImport)?.quality,
    presentedQuality: presentationDocument()?.quality,
    estimatedEnabled: settings.estimated,
    liveCaptionsEnabled: settings.liveCaptions,
    captionState: captionStatus?.state,
    style: inspection?.styleId, presence: inspection?.presence,
    cueIndex: inspection?.cueIndex, timingQuality: inspection?.timingQuality,
    activeWord: !!inspection?.activeTokenText,
    unitCount: units.length,
    maxUnitWords: Math.max(0, ...units.map(u => u.text.trim().split(/\s+/u).length)),
    origins: units.map(u => u.origin), glyphCount: inspection?.glyphs.length ?? 0,
    surfaceCount: inspection?.surfaces.length ?? 0,
    coverage: presentationDocument() ? timingCoverage(presentationDocument()!) : undefined,
  };
}
Object.defineProperty(window, '__eonaraPlaybackDiagnostics', { value: playbackDiagnostics, writable: false });
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

function activeDemoLines(): readonly CueLine[] {
  return fixtureMode ? (fixtureCustomLines ?? fixtureSpec.lines) as readonly CueLine[] : demoLines;
}
function activeDemoDuration(): number {
  return fixtureMode ? (fixtureDurationMs ?? fixtureSpec.durationMs) : demoDuration;
}
function uiData() {
  const doc = presentationDocument();
  const coverage = doc ? timingCoverage(doc) : undefined;
  const mixedMessage = doc?.quality === 'word' && coverage
    && (coverage.lineOnlyLines || coverage.partialLines || coverage.estimatedWords)
    ? `Mixed timing: ${coverage.sourceWordSpans} source word spans, ${coverage.estimatedWords} estimated words, ${coverage.lineOnlyLines} line-only lines, ${coverage.partialLines} partially timed lines.` : undefined;
  return {
    settings, style: preview, demo, rehearsal: !demo && !session && !!standaloneImport, paused, sound: tone.enabled, sessions, media: session,
    quality: doc?.quality, message: mixedMessage ?? doc?.message,
    provider: doc?.quality === 'generated-asr' ? doc.source : lyrics?.source, loading, error, offset,
    captionStatus,
    palette: [palette.background, palette.primary, palette.secondary, palette.accent, palette.surface],
    monitors,
  };
}
function updateUi() {
  ui?.update(uiData());
  const doc = presentationDocument();
  const captionActive = !demo && doc?.quality === 'generated-asr' && doc.lines.length > 0;
  ui?.displayCaptionBadge(captionActive);
  if (overlayCaptionBadge) overlayCaptionBadge.hidden = !captionActive || !showing;
  const captionFallbackNote = settings.liveCaptions && session?.playing && captionStatus?.enabled && captionStatus.message && captionStatus.state !== 'idle'
    ? captionStatus.message : '';
  const message = demo ? '' : error && !session ? 'Windows media sessions are unavailable.' :
    !session && !standaloneImport ? 'Start music in a compatible player.' :
    captionActive ? '' :
    loading ? 'Looking up lyrics…' :
    lyrics?.quality === 'instrumental' ? 'Instrumental track' :
    captionFallbackNote ? captionFallbackNote :
    lyrics?.quality === 'unavailable' ? lyrics.message || 'Lyrics unavailable for this track.' :
    !doc ? (!settings.autoLookup ? 'Online lookup is off. Import lyrics from player diagnostics.' :
      !session?.artist ? 'Waiting for title and artist from the player.' : 'Lyrics unavailable for this track.') :
    session && !clock.valid ? 'This player has not shared playback position.' : '';
  const plain = !demo && doc && (doc.quality === 'plain' || (session && !clock.valid && doc.quality !== 'generated-asr'))
    ? doc.lines.map(x => x.text).join('\n') : '';
  ui?.displayEmpty(message, plain);
  if (!demo && (session || !standaloneImport)) ui?.tick(projectTransport(clock.valid ? clock.at() : undefined, session?.durationMs), true);
}
function notify(message: string) { ui?.notice(message); }
function rehearsalDuration() {
  return standaloneImport?.lines.reduce((end, cue) => Math.max(end, cue.endMs), 1000) ?? demoDuration;
}
function demoAt(now = performance.now(), duration = demo ? activeDemoDuration() : !session ? rehearsalDuration() : demoDuration) {
  if (fixtureMode && demo && paused) return clamp(demoPosition, 0, Math.max(0, duration));
  return (demoPosition + (paused ? 0 : Math.max(0, now - demoAnchor))) % duration;
}
function seek(ms: number) {
  const duration = !demo && !session && standaloneImport ? rehearsalDuration() : activeDemoDuration();
  demoPosition = clamp(ms, 0, Math.max(0, duration - 1)); demoAnchor = performance.now(); tone.silence(); invalidate();
}
function previewStyle(id: string) {
  if (styles.some(x => x.id === id) && preview !== id) {
    preview = id; galleryDirty = true;
    if (demo && settings.matchArt && !settings.paletteLocked && !overlay && !fixturePalettePinned) pickPalette();
    if (!reduced.matches && !overlay && !fixtureMode) stage.animate([{opacity: .7, transform: 'scale(1.012)'}, {opacity: 1, transform: 'none'}], {duration: 240, easing: 'cubic-bezier(.22,.65,.23,1)'});
  }
}
function markGallery() { galleryDirty = true; galleryIndex = 0; galleryAt = -Infinity; requestGallery(); invalidate(); }
function pickPalette(target = settings.paletteLocked && locked ? locked :
  settings.matchArt && settings.mode !== 'manual'
    ? (!overlay && demo && !fixturePalettePinned ? demoStylePalette(preview) : automaticPalette)
    : manualPalette(settings.primary, settings.secondary, settings.accent)) {
  selectedPalette = target;
  const duration = fixtureMode || reduced.matches ? 0 : settings.transition;
  transition.setTarget(target, performance.now(), duration);
  if (duration === 0) palette = target;
  galleryDirty = true; invalidate();
}
function themeToDom(p: DynamicPalette) {
  if (overlay) return;
  const css = document.documentElement.style;
  const materials = deriveMaterials(p, settings.tint / 100, settings.glass / 100);
  css.setProperty('--env-fg', p.foreground);
  css.setProperty('--env-muted', materials.muted);
  css.setProperty('--env-accent', p.accent);
  css.setProperty('--env-on-accent', materials.accentInk);
  css.setProperty('--env-glass', materials.toolbar);
  css.setProperty('--env-popover', materials.popover);
  css.setProperty('--env-gallery', materials.gallery);
  css.setProperty('--env-edge', materials.border);
  css.setProperty('--env-specular', materials.specular);
  css.setProperty('--env-shadow', materials.shadow);
  css.setProperty('--glass-opacity', `${materials.opacity * 100}%`);
  ui?.updateSwatches();
}
function savedPalette(id: string): DynamicPalette | undefined {
  try { return JSON.parse(localStorage.getItem(`lyricmotion.palette.${id}`) ?? 'null') ?? undefined; }
  catch { return undefined; }
}
function savePalette(id: string, value: DynamicPalette | undefined) {
  try { value ? localStorage.setItem(`lyricmotion.palette.${id}`, JSON.stringify(value)) : localStorage.removeItem(`lyricmotion.palette.${id}`); }
  catch { /* optional local store */ }
}
locked = savedPalette('locked');
const loadedFonts = new Set<string>();
async function ensureFont(family: string) {
  const keyTag = `${family}:${settings.weight}:${settings.visualWeight}`;
  if (family === currentFont && loadedFonts.has(keyTag)) return;
  currentFont = family;
  loadedFonts.add(keyTag);
  try {
    if ((family.startsWith('Eonara Imported ') || family.startsWith('LyricMotion Imported ')) && !ownedFonts.has(family)) {
      const data = await readLocal<ArrayBuffer>(`font:${family}`);
      if (!data) return;
      const face = await new FontFace(family, data).load();
      document.fonts.add(face); ownedFonts.add(family);
    } else { await document.fonts.load(`${settings.weight} 28px "${family.replaceAll('"','')}"`); }
  } catch { /* fallback to system font */ }
  (motion as (MotionScene & {invalidateText?: () => void}) | undefined)?.invalidateText?.();
  markGallery();
}
let overlayUpdate = 0;
interface NativeOverlayState { visible: boolean; clickThrough: boolean; monitors: MonitorInfo[]; error?: string }
const overlayKeys = new Set(['overlay','clickThrough','monitor','placement','overlaySize','hideFullscreen','hidePaused','fullscreen','keepAwake','desktopOnly']);
function onOverlayState(state: NativeOverlayState) {
  monitors = state.monitors;
  if (overlay) {
    showing = state.visible;
    settings = {...settings, overlay:state.visible, clickThrough:state.clickThrough};
    if (showing) { void refresh(); invalidate(); }
    return;
  }
  if (!overlaySyncInFlight && (settings.overlay !== state.visible || settings.clickThrough !== state.clickThrough)) {
    settings = {...settings, overlay:state.visible, clickThrough:state.clickThrough};
    saveAndUpdate();
    ui?.refreshPanel();
  } else updateUi();
}
let overlaySyncInFlight = false;
function syncOverlay(showChanged = false) {
  if (!isTauri() || overlay) return;
  clearTimeout(overlayUpdate);
  overlayUpdate = window.setTimeout(async () => {
    try {
      overlaySyncInFlight = true;
      const state = await native<NativeOverlayState>('overlay_state');
      if (!settings.overlay) { if (showChanged) onOverlayState(await native('overlay_hide')); return; }
      const display = state.monitors.find(m => m.id === settings.monitor) ?? state.monitors.find(m => (m as MonitorInfo & {primary?:boolean}).primary);
      const available = display as (MonitorInfo & {width?:number;height?:number;scaleFactor?:number}) | undefined;
      const factor = settings.overlaySize / 100;
      const scale = available?.scaleFactor || 1;
      await native('overlay_configure', {
        monitor: settings.monitor || 'primary',
        position: settings.placement === 'left' || settings.placement === 'right' ?
          {x:settings.placement === 'left' ? 0 : 1,y:.5} : settings.placement,
        size: settings.fullscreen ? 'fullscreen' : {
          width:Math.max(120,(available?.width ?? 1600)*factor/scale), height:Math.max(60,(available?.height ?? 900)*factor*.58/scale),
        },
      });
      await native('overlay_click_through',{enabled:settings.clickThrough});
      if (showChanged) onOverlayState(await native('overlay_show'));
    } catch (ex) { notify(String(ex)); }
    finally { overlaySyncInFlight = false; }
  }, showChanged ? 0 : 100);
}
function saveAndUpdate() {
  saveSettings(settings); updateUi(); invalidate();
}
function updateSetting<K extends keyof Settings>(k: K, value: Settings[K]) {
  if (settings[k] === value) return;
  if (k === 'zenPoints') {
    const points = normalizePoints(value);
    if (!points.length) return;
    value = points as Settings[K];
  } else if (k === 'zenBlendMode') value = parseBlend(value) as Settings[K];
  else if (k === 'zenRotation') value = parseRotation(value) as Settings[K];
  settings = { ...settings, [k]: value };
  if(k==='developerMode')void syncDeveloper();
  if (k === 'font' || k === 'weight' || k === 'visualFont' || k === 'visualWeight') {
    currentFont = '';
    void ensureFont(settings.font); if (settings.visualFont) void ensureFont(settings.visualFont);
    if (settings.visualFont) void ensureFont(settings.visualFont);
    markGallery();
  }
  if (k === 'mode' || k === 'matchArt' || ['primary','secondary','accent'].includes(k)) {
    if (['primary','secondary','accent'].includes(k)) settings = { ...settings, matchArt:false, paletteLocked:false };
    else if (k === 'matchArt' && settings.matchArt && settings.mode === 'manual') settings.mode = 'atmospheric';
    pickPalette();
  }
  if (k === 'autoLookup') void refreshLyrics();
  if (k === 'liveCaptions') {
    if (!value) { liveCaptionSegments = []; liveCaptionDoc = undefined; }
    if (isTauri()) {
      void native<LiveCaptionStatus>('set_live_captions_enabled', {
        enabled: Boolean(value),
        targetSource: session?.source ?? null,
      }).then(s => { captionStatus = s; updateUi(); invalidate(); }).catch(ex => notify(String(ex)));
    }
  }
  if (k === 'sourceId' && isTauri()) void native('media_select',{id:settings.sourceId || null}).then(refresh).catch(ex => notify(String(ex)));
  if (overlayKeys.has(k)) syncOverlay(k === 'overlay');
  saveAndUpdate();
  if (k === 'matchArt' || k === 'mode' || k === 'zenAuto' || k === 'liveCaptions') ui?.refreshPanel();
}
function changeOffset(delta: number, absolute = false) {
  if (!key) { notify('Start a song before adjusting timing.'); return; }
  offset = absolute ? 0 : clamp(offset + delta, -10000, 10000);
  if (settings.rememberOffset) settings = { ...settings, offsets: { ...settings.offsets, [key]: offset } };
  if (isTauri()) void emit('lyricmotion-offset', {key, offset}).catch(console.warn);
  saveAndUpdate();
}
async function action(name: string, value?: string) {
  switch (name) {
    case 'gallery-changed': markGallery(); return;
    case 'immersive': await immersive?.set(!immersive.active); return;
    case 'preview': if (value) previewStyle(value); break;
    case 'select-tile': if (value) previewStyle(value); settings = {...settings,activeStyle:preview}; saveAndUpdate(); return;
    case 'select': settings = {...settings,activeStyle:preview}; saveAndUpdate(); return;
    case 'pin':
      settings = {...settings,pins:settings.pins.includes(preview) ? settings.pins.filter(id => id !== preview) : [...settings.pins,preview]}; saveAndUpdate(); return;
    case 'previous': case 'next': {
      const i = styles.findIndex(s => s.id === preview);
      previewStyle(styles[(i + (name === 'next' ? 1 : -1) + styles.length) % styles.length].id); break;
    }
    case 'pause': demoPosition = demoAt(); demoAnchor = performance.now(); paused = !paused; tone.silence(); break;
    case 'restart': seek(0); break;
    case 'sound': await tone.toggle().catch(ex => notify(String(ex))); break;
    case 'demo': if (!demo) { demo = true; demoPosition = 0; demoAnchor = performance.now(); pickPalette(); } break;
    case 'live': demoPosition = demoAt(); demo = false; tone.silence(); pickPalette(); break;
    case 'refresh': if (!isTauri()) notify('Live media detection is available in the Windows build.'); else { await native('media_refresh'); await refresh(); } return;
    case 'retry-lyrics': await refreshLyrics(true); return;
    case 'reset-size': ui?.resetSize(); return;
    case 'reset-offset': changeOffset(0,true); return;
    case 'offset': changeOffset(Number(value)); return;
    case 'lock-palette':
      if (!settings.paletteLocked) { locked = { ...palette }; savePalette('locked', locked); }
      else { locked = undefined; savePalette('locked', undefined); }
      settings = {...settings,paletteLocked:!settings.paletteLocked}; pickPalette(); saveAndUpdate(); ui?.refreshPanel(); return;
    case 'save-palette':
      savePalette('preset', palette); notify('Palette preset saved locally.');
      if (!ui?.host.querySelector('[data-action="load-palette"]')) ui?.refreshPanel();
      return;
    case 'load-palette': {
      const preset = savedPalette('preset');
      if (!preset) { notify('Save a palette first.'); return; }
      locked = preset; savePalette('locked', preset);
      settings = {...settings,paletteLocked:true}; pickPalette(); saveAndUpdate(); ui?.refreshPanel(); return;
    }
    case 'reset-palette':
      locked = undefined; savePalette('locked', undefined);
      settings = {...settings,matchArt:true,paletteLocked:false,mode:'atmospheric',primary:defaults.primary,secondary:defaults.secondary,accent:defaults.accent,
        activeColor:'',inactiveColor:'',textColor:'',saturation:defaults.saturation,vibrance:defaults.vibrance,highlightShoulder:defaults.highlightShoulder,brightness:defaults.brightness,darkness:defaults.darkness,
        glass:defaults.glass,tint:defaults.tint,backgroundMotion:defaults.backgroundMotion,grain:defaults.grain,blur:defaults.blur,
         transition:defaults.transition,contrast:defaults.contrast,backdrop:defaults.backdrop, vignette:defaults.vignette};
      pickPalette(); saveAndUpdate(); ui?.refreshPanel(); return;
    case 'system-fonts':
      try { const families = await native<string[]>('font_families'); ui?.setFonts(families); notify(`${families.length} installed font families found.`); }
      catch { notify('System font listing is not available; choose a curated family or import a font.'); } return;
    case 'copy-diagnostics': {
      const result = { sessions: sessions.length, source: session?.source, metadata: !!session?.title,
        artist: !!session?.artist, position: !!session?.timelineValid, artwork: !!artwork,
        lyrics: presentationDocument()?.quality, sourceQuality: lyrics?.quality, estimatedEnabled: settings.estimated,
        liveCaptionsEnabled: settings.liveCaptions, captionState: captionStatus?.state,
        timingCoverage: presentationDocument() ? timingCoverage(presentationDocument()!) : undefined, error: !!error };
      await navigator.clipboard.writeText(JSON.stringify(result, null, 2)).then(() => notify('Redacted diagnostics copied.')).catch(() => notify('Could not write to the clipboard.'));
      return;
    }
  }
  updateUi(); invalidate();
}
async function importFile(file: File, target: 'font'|'lyrics') {
  try {
    if (target === 'font') {
      if (file.size > 16_000_000 || !/\.(ttf|otf)$/i.test(file.name)) throw new Error('Choose a .ttf or .otf file under 16 MB.');
      const buffer = await file.arrayBuffer();
      const magic = new DataView(buffer).getUint32(0);
      if (![0x00010000,0x4f54544f,0x74727565].includes(magic)) throw new Error('This is not a supported TTF or OTF file.');
      const family = `Eonara Imported ${file.name.slice(0,-4).replace(/[^\p{L}\p{N} -]/gu,' ').slice(0,70)}`;
      const face = await new FontFace(family, buffer).load();
      document.fonts.add(face); ownedFonts.add(family);
      await writeLocal(`font:${family}`,buffer);
      updateSetting('font',family); ui?.refreshPanel(); notify('Font imported locally.');
    } else {
      if (file.size > MAX_LYRIC_BYTES) throw new Error(LYRIC_SIZE_ERROR);
      if (!/\.(lrc|ttml|xml|ya?ml|txt)$/i.test(file.name)) throw new Error('Unsupported lyric format. Use LRC, TTML, XML, YAML or TXT.');
      const format = /\.lrc$/i.test(file.name) ? 'lrc' : /\.(ttml|xml)$/i.test(file.name) ? 'ttml' : /\.ya?ml$/i.test(file.name) ? 'lyricsfile' : 'plain';
      const importKey = key, importGeneration = generation;
      const result = parseLyrics(await file.text(), format);
      if (!result.lines.length) throw new Error(result.message || 'No lyrics in the file.');
      if (importKey) {
        await writeLocal(`lyrics:${importKey}`, result);
        if (importGeneration !== generation) { notify('Lyrics saved for the previous recording.'); return; }
        localLyrics = result; lyrics = result;
        abort?.abort(); loading = false;
        if (isTauri()) void emit('lyricmotion-lyrics-changed', { key: importKey }).catch(console.warn);
      } else if (importGeneration === generation) { standaloneImport = result; seek(0); }
      else { notify('The session changed while opening the file. Import again for the new recording.'); return; }
      demo = false; pickPalette(); updateUi(); invalidate();
      notify(key ? 'Local lyrics attached to this recording.' : 'Lyrics opened in local rehearsal.');
    }
  } catch (ex) { notify(ex instanceof Error ? ex.message : String(ex)); }
}
async function refreshLyrics(force = false) {
  if (!session?.title || !key) return;
  abort?.abort();
  const controller = new AbortController(); abort = controller;
  const token = generation, current = session, currentKey = key;
  loading = true; updateUi();
  try {
    const stored = await readLocal<LyricsResult>(`lyrics:${currentKey}`).catch(() => undefined);
    if (controller.signal.aborted || token !== generation) return;
    localLyrics = stored;
    if (localLyrics) lyrics = localLyrics;
    else if (!settings.autoLookup) lyrics = undefined;
    else if (!current.artist) lyrics = undefined;
    else {
      const found = await lookupLyrics(current, {signal:controller.signal, force});
      if (!controller.signal.aborted && token === generation) lyrics = found;
    }
  } catch (ex) {
    if (!controller.signal.aborted && token === generation) {
      lyrics = {lines:[],quality:'unavailable',message: ex instanceof Error ? ex.message : String(ex)};
    }
  } finally {
    if (!controller.signal.aborted && token === generation) { loading = false; updateUi(); invalidate(); }
  }
}
async function refreshArtwork(id: string, token: number) {
  const request = ++artworkRequest;
  const current = () => token === generation && request === artworkRequest;
  try {
    const next = await native<Artwork | null>('media_artwork', {id});
    if (!current()) return;
    if (!next?.dataUrl) { artwork = null; automaticPalette = defaultPalette; pickPalette(); return; }
    if (artwork?.hash === next.hash) return;
    const nextPalette = await paletteFromArtwork(next.dataUrl,next.hash);
    if (!current()) return;
    artwork = next;
    automaticPalette = nextPalette;
    pickPalette();
  } catch {
    if (current()) { artwork = null; automaticPalette = defaultPalette; pickPalette(); }
  }
}
function receive(snapshot: MediaSnapshot) {
  sessions = snapshot.sessions ?? [];
  const next = sessions.find(x => x.id === settings.sourceId) ?? sessions.find(x => x.id === snapshot.activeId) ??
    sessions.find(x => x.playing && x.timelineValid) ?? sessions.find(x => x.playing) ?? sessions[0];
  const nextKey = trackKey(next);
  const changed = nextKey !== key || next?.id !== session?.id || next?.generation !== session?.generation;
  const artworkChanged = next?.artworkRevision !== session?.artworkRevision;
  const playChanged = next?.playing !== session?.playing || next?.timelineValid !== session?.timelineValid ||
    (!next?.playing && next?.positionMs !== session?.positionMs);
  error = snapshot.error ?? '';
  session = next;
  clock.update(next, changed);
  if (changed) {
    generation++; key = nextKey;
    abort?.abort(); lyrics = undefined; localLyrics = undefined; loading = false;
    liveCaptionSegments = []; liveCaptionDoc = undefined;
    offset = settings.rememberOffset ? settings.offsets[key] || 0 : 0;
    if (isTauri() && settings.liveCaptions && !overlay) {
      void native<LiveCaptionStatus>('set_live_captions_enabled', { enabled: true, targetSource: next?.source ?? null })
        .then(s => { captionStatus = s; updateUi(); }).catch(() => {});
    }
    if (next?.title) {
      void refreshLyrics();
      void refreshArtwork(next.id, generation);
    } else { artwork = null; automaticPalette = defaultPalette; pickPalette(); }
  } else if (next && artworkChanged) void refreshArtwork(next.id, generation);
  if (changed || playChanged) invalidate();
  updateUi();
}
async function refresh() {
  if (!isTauri()) return;
  if (mediaLoading) { refreshQueued = true; return; }
  mediaLoading = true;
  try { receive(await native<MediaSnapshot>('media_snapshot')); }
  catch (ex) { error = String(ex); updateUi(); }
  finally {
    mediaLoading = false;
    clearTimeout(watchdog);
    if (refreshQueued) { refreshQueued = false; void refresh(); }
    else watchdog = window.setTimeout(refresh, session?.playing ? 1000 : 2200);
  }
}
const PARALLAX_DEMO_QUAD = ['#3b5a8c', '#a21559', '#684078', '#9e5a38'] as const;
const PARALLAX_VISUAL_DEMO_QUAD = ['#77716a', '#c49a32', '#a67a26', '#49351c'] as const;

function motionOptions(p: DynamicPalette, w: number, h: number, styleId = preview) {
  const defaultParallaxPlate = styleId === 'fisheye'
    && !settings.activeColor
    && !settings.paletteLocked
    && settings.matchArt
    && settings.mode !== 'manual'
    && !fixturePalettePinned;
  return {
    ...(fixtureMode ? {syntaxMotion:fixtureSyntaxMotion,syntaxEntry:fixtureSyntaxEntry,syntaxFreezeMs:fixtureSyntaxFreeze} : {}),
    width:w,height:h,foreground:settings.textColor || p.foreground,
    active:settings.activeColor || p.foreground,muted:settings.inactiveColor || p.mutedForeground,
    highlightBackground:defaultParallaxPlate ? '#f8f8fc' : p.accent,
    highlightForeground:defaultParallaxPlate ? '#11131a' : readableInk(p.accent),
    primary:p.primary,secondary:p.secondary,surface:p.surface,echoes:fixtureEchoesOverride,
    echoesTelemetry:fixtureMode ? (sample: import('./motion/echoesEvents').EchoesTelemetry) => {
      if(fixtureEchoesTrace.length>=5)fixtureEchoesTrace.shift();
      fixtureEchoesTrace.push(sample);
    } : undefined,
    font:settings.font,weight:settings.weight,size:settings.size/100,
    intensity:settings.intensity/100,speed:settings.motionSpeed/100,
    reducedMotion:fixtureReducedOverride ?? reduced.matches,
    contrast:settings.contrast/100,motionBlur:settings.motionBlur/100,
    constellationMode:settings.constellationMode,constellation:settings.constellation,
    branchFamily:settings.branchFamily,webSpider:settings.webSpider,
    mapWorld:settings.mapWorld,mapVariation:settings.mapVariation,mapWorldLocked:settings.mapWorldLocked,mapSemantic:settings.mapSemantic,
    notificationVariant:settings.notificationVariant,paymentVariant:settings.paymentVariant,
    opticalCurvature:settings.opticalCurvature/100,
    motionImpact:settings.motionImpact/100,
    accentIntensity:settings.accentIntensity/100,
    illustrationDensity:settings.illustrationDensity/100,
    illustrationMode:settings.illustrationMode,
    ambientIllustrationMode:settings.ambientIllustrationMode,
    illustrationSize:settings.illustrationSize/100,
    illustrationOpacity:settings.illustrationOpacity/100,
    illustrationPlacement:settings.illustrationPlacement,
    ambientSilhouettes:settings.ambientSilhouettes,
    silhouetteOpacity:settings.silhouetteOpacity/100,
    silhouetteSize:settings.silhouetteSize/100,
    visualFont:settings.visualFont,
    visualWeight:settings.visualWeight,
    overlay:fixtureOverlayOverride ?? overlay,
    pixelRatio:renderer?.getPixelRatio() ?? Math.min(devicePixelRatio, 1.5),
  };
}
function backdropSettings(curated = false) {
  const isReduced = fixtureReducedOverride ?? reduced.matches;
  const demoQuad = curated && settings.mode === 'atmospheric'
    ? (preview === 'fisheye'
        ? PARALLAX_DEMO_QUAD
        : preview === 'fisheye-visual'
          ? PARALLAX_VISUAL_DEMO_QUAD
          : undefined)
    : undefined;
  return {
    mode:settings.mode, saturation:settings.saturation/100, vibrance:settings.vibrance/100, highlightShoulder:settings.highlightShoulder/100, brightness:settings.brightness/100,
    darkVeil:settings.darkness/100, motion:isReduced ? 0 : settings.mode === 'liquid-orbit' ? 1 : settings.backgroundMotion/100, grain:settings.grain/100,
    blur:settings.blur/100, glass:settings.glass/100, tint:settings.tint/100, artworkDataUrl:artwork?.dataUrl,
    contrast:settings.contrast/100, reducedMotion:isReduced, vignette:settings.vignette/100,
    demoQuad,
    zenPoints:settings.zenPoints, zenBlendMode:settings.zenBlendMode, zenAuto:settings.zenAuto, zenRotation:settings.zenRotation,
    liquidOrbit:settings.liquidOrbit, paused:demo ? paused : !session?.playing,
  };
}
function curatedDemo() {
  return !overlay && demo && settings.matchArt && !settings.paletteLocked &&
    settings.mode !== 'manual' && !fixturePalettePinned;
}
function invalidate() {
  if (!frameRequest && showing && !document.hidden && renderer) frameRequest = requestAnimationFrame(draw);
}
window.addEventListener('eonara-illustrations-ready', () => { invalidate(); galleryDirty = true; requestGallery(); });
function renderFrame(now: number, force = false) {
  if (!renderer || !background || !motion || (!force && document.hidden) || !showing) return;
  const nextPalette = transition.sample(now);
  const fading = nextPalette !== selectedPalette && transition.isActive(now);
  palette = nextPalette;
  const materialControls = `${settings.glass}/${settings.tint}`;
  if (lastMaterialControls !== materialControls || (lastPaletteForDom !== palette && (now - lastTheme > 40 || !fading))) {
    if (ui) ui.data.palette = uiData().palette;
    themeToDom(palette); lastTheme = now; lastPaletteForDom = palette; lastMaterialControls = materialControls;
  }
  const doc = presentationDocument();
  const timed = doc && !['instrumental','unavailable','plain'].includes(doc.quality);
  const useDemo = !overlay && demo;
  const usable = useDemo || (timed && (!session || clock.valid));
  const effectiveOverlay = fixtureOverlayOverride ?? overlay;
  const onOverlay = effectiveOverlay && (!settings.hidePaused || !!session?.playing) && settings.overlay;
  const rehearsal = !useDemo && !overlay && !session && !!standaloneImport;
  const rehearsalEnd = rehearsal ? rehearsalDuration() : 0;
  const transport = useDemo ? projectTransport(demoAt(now), activeDemoDuration()) :
    rehearsal ? projectTransport(demoAt(now, rehearsalEnd), rehearsalEnd) :
    projectTransport(clock.valid ? clock.at(now) : undefined, session?.durationMs, offset);
  const sourcePosition = fixtureMode && useDemo && paused ? demoPosition : (transport.cueTime ?? 0);
  let position=sourcePosition;
  let lines: readonly LyricLine[] = useDemo ? activeDemoLines() : usable && (!effectiveOverlay || onOverlay) ? doc!.lines : [];
  const captionActive = !useDemo && doc?.quality === 'generated-asr' && lines.length > 0 && (!effectiveOverlay || onOverlay);
  ui?.displayCaptionBadge(captionActive);
  if (overlayCaptionBadge && overlayCaptionBadge.hidden !== !captionActive) overlayCaptionBadge.hidden = !captionActive;
  const w = stage.clientWidth, h = stage.clientHeight;
  if (w < 10 || h < 10) return;
  if (w !== width || h !== height) {
    width = w; height = h; renderer.setSize(w,h,false);
  }
   const curated = curatedDemo();
   document.documentElement.classList.toggle('curated-demo', curated);
   // Catalog previews belong to the Demo, not the hero's manual/locked grade.
   document.documentElement.classList.toggle('curated-gallery', !overlay && demo);
   const s = demoBackdrop(backdropSettings(curated), curated);
  renderer.setClearColor(effectiveOverlay ? 0x0a0c13 : 0x0b101a, effectiveOverlay ? settings.backdrop/100 : 1);
  renderer.clear();
  if (!effectiveOverlay) {
    const bgTime = fixtureMode && !fixtureContinuous ? (fixtureBgTimeMs ?? 1200 + position * 0.5) : now;
    background.update(w, h, bgTime, palette, s, renderer.getPixelRatio());
    background.prepare(renderer);
    renderer.render(background.scene, background.camera);
    renderer.clearDepth();
  }
  let options:import('./motion/types').MotionOptions=motionOptions(palette,w,h,overlay?settings.activeStyle:preview);
  if(developer&&!overlay&&settings.developerMode){
    const sampled=developer.sample(preview,options,now,lines,position,
      useDemo?activeDemoDuration():session?.durationMs??rehearsalEnd,activeDemoLines(),activeDemoDuration());
    options=sampled.options;lines=sampled.lines;position=sampled.time;
  }
  if (motion.sample(overlay ? settings.activeStyle : preview,lines,Math.max(0,position),options)) {
    renderer.render(motion.scene, motion.camera);
  }
  ui?.tick(transport, !useDemo && !rehearsal);
  if (useDemo) { tone.tick(sourcePosition,!paused&&!developer?.independent); }
  if (!overlay && (!fixtureMode || fixtureContinuous)) requestGallery(now);
  if (developer?.needsFrame||((!fixtureMode || fixtureContinuous) && (fading ||
    (!effectiveOverlay && settings.mode === 'liquid-orbit' && background.isAnimated(s)) ||
    (!overlay && !developer?.independent && ((useDemo || rehearsal) ? !paused : !!session?.playing)) ||
    (overlay && onOverlay && lines.length > 0 && session?.playing)))) invalidate();
}
function draw(now: number) {
  frameRequest = 0;
  if (!renderer || !background || !motion || document.hidden || !showing) return;
  const interval = 1000 / 60;
  if ((!fixtureMode || fixtureContinuous) && now + 0.5 < nextFrame) { invalidate(); return; }
  nextFrame = Math.max(now - interval, nextFrame || now) + interval;
  renderFrame(now);
}
let thumbRenderer: WebGLRenderer | undefined, thumbScene: MotionScene | undefined;
let galleryReleaseTimer = 0;
/** Keep copied, full-DPR card canvases; release the unused WebGL owner. */
function releaseGallery() {
  if (galleryWork) window.clearTimeout(galleryWork);
  galleryWork = 0;
  thumbScene?.dispose();
  thumbScene = undefined;
  thumbRenderer?.dispose();
  thumbRenderer?.forceContextLoss();
  thumbRenderer = undefined;
  galleryDirty = true;
  galleryIndex = 0;
}
function deferGalleryRelease() {
  if (galleryWork) window.clearTimeout(galleryWork);
  galleryWork = 0;
  if (!galleryReleaseTimer && thumbRenderer) galleryReleaseTimer = window.setTimeout(() => {
    galleryReleaseTimer = 0;
    releaseGallery();
  }, 30_000);
}
window.addEventListener('beforeunload', releaseGallery);
function requestGallery(now = performance.now()) {
  if (!ui || document.hidden || !showing || galleryWork || (!galleryDirty && (paused || now - galleryAt < 300))) return;
  galleryWork = window.setTimeout(() => {
    galleryWork = 0;
    if (!ui || document.hidden || !showing) return;
    const visible = Array.from(root.querySelectorAll<HTMLElement>('.tile')).filter(n => {
      const r = n.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0 && r.right > 0 && r.left < innerWidth;
    });
    if (!visible.length) { deferGalleryRelease(); return; }
    if (galleryReleaseTimer) window.clearTimeout(galleryReleaseTimer);
    galleryReleaseTimer = 0;
    try {
      if (!thumbRenderer) {
        thumbRenderer = new WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});
        thumbScene = new MotionScene();
      }
      const tile = visible[galleryIndex++ % visible.length];
      const tileId = tile.dataset.style!;
      const curated = !overlay && demo;
      const tilePalette = curated ? demoStylePalette(tileId) : palette;
      const c = tile.querySelector('canvas')!, ctx = c.getContext('2d')!;
      const tw = curated ? Math.max(180, Math.round(tile.clientWidth)) : 180;
      const th = curated ? Math.max(88, Math.round(tile.clientHeight)) : 88;
      // The immersive sphere needs a contained hero aspect, not a wide-card
      // crop that pushes its focal phrase outside the thumbnail. Main camera unchanged.
      const contained = curated && (tileId === 'orbit-360' || tileId === 'fisheye' || tileId === 'fisheye-visual');
      const renderHeight = tileId === 'orbit-360'
        ? Math.round(tw * .625)
        : contained
          ? Math.round(tw * .56)
          : th;
      const dpr = curated ? Math.min(devicePixelRatio, 2) : 1;
      thumbRenderer.setPixelRatio(dpr);
      thumbRenderer.setSize(tw,renderHeight,false);
      if (c.width !== Math.round(tw*dpr) || c.height !== Math.round(th*dpr)) {
        c.width = Math.round(tw*dpr); c.height = Math.round(th*dpr);
      }
      const opts = motionOptions(tilePalette,tw,renderHeight,tileId);
      opts.pixelRatio = dpr;
      thumbScene!.sample(tileId,demoLines,curated ? galleryDemoTime(demoAt()) : Math.max(250, demoAt()),opts);
      thumbRenderer.setClearColor(0x20263a, 0); thumbRenderer.render(thumbScene!.scene,thumbScene!.camera);
      ctx.clearRect(0,0,c.width,c.height);
      if (!curated) {
        ctx.fillStyle = tilePalette.background; ctx.fillRect(0,0,180,88);
        const light = ctx.createRadialGradient(119,10,0,110,40,154);
        light.addColorStop(0,tilePalette.primary); light.addColorStop(1,'#00000000');
        ctx.fillStyle = light; ctx.fillRect(0,0,180,88);
      }
      if (contained) {
        const dw = c.height * tw / renderHeight;
        ctx.drawImage(thumbRenderer.domElement,(c.width-dw)/2,0,dw,c.height);
      } else ctx.drawImage(thumbRenderer.domElement,0,0);
      if (fixtureMode) c.dataset.gallerySample = String(curated ? galleryDemoTime(demoAt()) : Math.max(250,demoAt()));
      galleryAt = performance.now();
      if (galleryDirty && galleryIndex % visible.length > 0) requestGallery();
      else galleryDirty = false;
    } catch (ex) { console.warn('Style gallery renderer unavailable',ex); }
  }, galleryDirty ? 20 : 80);
}
if (overlay) {
  stage = document.createElement('div'); stage.className = 'stage'; root.append(stage);
  overlayCaptionBadge = document.createElement('div');
  overlayCaptionBadge.className = 'generated-caption-pill';
  overlayCaptionBadge.setAttribute('role', 'status');
  overlayCaptionBadge.textContent = GENERATED_CAPTION_BADGE;
  overlayCaptionBadge.hidden = true;
  root.append(overlayCaptionBadge);
} else {
  ui = new WorkspaceUi(root,styles,uiData(),{ action:(name,value) => { void action(name,value).catch(ex => notify(String(ex))); },
    setting:updateSetting,seek,importFile:(file,target) => void importFile(file,target) });
  stage = ui.stage;
  immersive = new ImmersiveController(root, async enabled => {
    if(isTauri()) return native<boolean>('main_fullscreen',{enabled,monitor:settings.immersiveMonitor || null});
    if(fixtureMode)return enabled; // Layout/keyboard fixture only, not native fullscreen proof.
    if(enabled)await root.requestFullscreen();
    else if(document.fullscreenElement)await document.exitFullscreen();
    return !!document.fullscreenElement;
  }, () => { invalidate(); markGallery(); });
  if(isTauri())void listen<boolean>('main_fullscreen_changed',e=>immersive?.sync(e.payload)).catch(console.warn);
  else document.addEventListener('fullscreenchange',()=>{ if(!fixtureMode)immersive?.sync(!!document.fullscreenElement); });
  window.addEventListener('beforeunload',()=>immersive?.dispose());
  root.querySelector('.tiles')?.addEventListener('scroll', markGallery, {passive:true});
  window.addEventListener('scroll',markGallery,{passive:true});
}
try {
  const dprParam = fixtureMode ? Number(searchParams.get('dpr')) : NaN;
  const initialDpr = fixtureMode
    ? clamp(Number.isFinite(dprParam) ? dprParam : devicePixelRatio, 1, 2.5)
    : Math.min(devicePixelRatio, 1.5);
  renderer = new WebGLRenderer({alpha:overlay,antialias:true,premultipliedAlpha:true,powerPreference:'low-power',preserveDrawingBuffer:fixtureMode});
  renderer.setPixelRatio(initialDpr); renderer.autoClear = false;
  stage.append(renderer.domElement);
  motion = new MotionScene();
  background = new BackgroundScene(invalidate);
  renderer.domElement.addEventListener('webglcontextlost',event => {event.preventDefault(); ui?.error('Graphics device reset. Waiting to recover.');});
  renderer.domElement.addEventListener('webglcontextrestored', () => { background?.contextRestored(); ui?.error(''); invalidate(); });
  new ResizeObserver(() => { invalidate(); markGallery(); }).observe(stage);
} catch (ex) {
  console.error(ex); ui?.error('GPU rendering could not start. An accelerated WebGL 2 device is required.');
}
if(settings.developerMode&&!overlay)void syncDeveloper();
window.addEventListener('beforeunload',()=>developer?.dispose());
onSettingsChange(next => {
  const old = settings; settings = next;
  if(old.developerMode!==next.developerMode)void syncDeveloper();
  if (overlay) settings = {...next,overlay:showing};
  if (old.font !== next.font || old.weight !== next.weight || old.visualFont !== next.visualFont || old.visualWeight !== next.visualWeight) {
    void ensureFont(next.font);
    if (next.visualFont) void ensureFont(next.visualFont);
  }
  if (old.autoLookup !== next.autoLookup) void refreshLyrics();
  if (!next.liveCaptions) { liveCaptionSegments = []; liveCaptionDoc = undefined; }
  if (old.sourceId !== next.sourceId) void refresh();
  if (key && next.rememberOffset) offset = next.offsets[key] || 0;
  locked = savedPalette('locked'); pickPalette(); updateUi(); invalidate();
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { invalidate(); if (isTauri()) void refresh(); }
  else { tone.silence(); deferGalleryRelease(); }
});
reduced.addEventListener('change', () => { pickPalette(); invalidate(); });
if (isTauri()) {
  if (!overlay) {
    // Native hide/minimize is not consistently reflected by WebView2's Page
    // Visibility API. Use the host's own window state as an additional guard.
    let visibilityRevision = 0;
    const applyNativeVisibility = (visible: boolean) => {
      showing = visible;
      if (!visible) {
        deferGalleryRelease();
        if (frameRequest) cancelAnimationFrame(frameRequest);
        frameRequest = 0;
        tone.silence();
      } else {
        invalidate();
        markGallery();
      }
    };
    void listen<boolean>('native_visibility', e => {
      visibilityRevision++;
      applyNativeVisibility(e.payload);
    }).then(async () => {
      const revision = visibilityRevision;
      const visible = await native<boolean>('native_window_visible');
      if (typeof visible === 'boolean' && revision === visibilityRevision) applyNativeVisibility(visible);
    }).catch(console.warn);
  }
  void listen('media_changed', () => { void refresh(); }).catch(console.warn);
  void listen<{key:string}>('lyricmotion-lyrics-changed', e => {
    if (e.payload.key === key) void refreshLyrics();
  }).catch(console.warn);
  void listen<NativeOverlayState>('overlay_state', e => onOverlayState(e.payload)).catch(console.warn);
  void listen<{key:string;offset:number}>('lyricmotion-offset', e => {
    if (overlay && e.payload.key === key) { offset = e.payload.offset; invalidate(); }
  }).catch(console.warn);
  void listen<LiveCaptionStatus>('captions_status', e => {
    captionStatus = e.payload;
    if (!e.payload.enabled || e.payload.drmSilenceDetected) {
      liveCaptionSegments = []; liveCaptionDoc = undefined;
    }
    updateUi(); invalidate();
  }).catch(console.warn);
  void listen<LiveCaptionSegment>('captions_segment', e => {
    if (!settings.liveCaptions) return;
    liveCaptionSegments = [...liveCaptionSegments.filter(x => x.id !== e.payload.id), e.payload];
    liveCaptionDoc = buildLiveCaptionDocument(liveCaptionSegments);
    updateUi(); invalidate();
  }).catch(console.warn);
  void native<LiveCaptionStatus>('get_caption_status').then(s => { captionStatus = s; updateUi(); }).catch(() => {});
  void refresh();
  void native<NativeOverlayState>('overlay_state').then(onOverlayState).catch(() => {});
}

if (fixtureMode) {
  interface FixturePatch {
    sceneSettings?: Partial<Pick<Settings,'constellationMode'|'constellation'|'branchFamily'|'webSpider'|'mapWorld'|'mapVariation'|'mapWorldLocked'|'mapSemantic'|'notificationVariant'|'paymentVariant'>>
    styleId?: string
    fixtureId?: string
    customLines?: LyricLine[]
    durationMs?: number
    mode?: BackgroundMode
    reducedMotion?: boolean
    stageOnly?: boolean
    overlay?: boolean
    dpr?: number
    size?: number
    intensity?: number
    speed?: number
    contrast?: number
    saturation?: number
    vibrance?: number
    highlightShoulder?: number
    opticalCurvature?: number
    motionImpact?: number
    accentIntensity?: number
    illustrationDensity?: number
    illustrationMode?: IllustrationMode
    ambientIllustrationMode?: IllustrationMode
    illustrationSize?: number
    illustrationOpacity?: number
    illustrationPlacement?: import('./illustrations/registry').IllustrationPlacement
    ambientSilhouettes?: boolean
    silhouetteOpacity?: number
    silhouetteSize?: number
    visualFont?: string
    visualWeight?: number
    grain?: number
    darkness?: number
    font?: string
    weight?: number
    bgTimeMs?: number
    palette?: { primary: string; secondary: string; accent: string }
    matchArt?: boolean
    syntaxMotion?: Partial<import('./motion/syntaxMotion').SyntaxMotion>
    syntaxEntry?: Partial<import('./motion/syntaxEntry').SyntaxEntry>
    syntaxFreezeMs?: number | null
    echoes?: Partial<EchoesParams>
  }
  const applyPatch = (patch?: FixturePatch) => {
    if (!patch) return;
    if (patch.syntaxMotion) fixtureSyntaxMotion = patch.syntaxMotion;
    if (patch.syntaxEntry) fixtureSyntaxEntry = patch.syntaxEntry;
    if (patch.syntaxFreezeMs !== undefined) fixtureSyntaxFreeze = patch.syntaxFreezeMs===null?undefined:Math.max(0,patch.syntaxFreezeMs);
    let styleChanged = false;
    if (patch.styleId && styles.some(s => s.id === patch.styleId)) {
      if (preview !== patch.styleId) styleChanged = true;
      preview = patch.styleId;
    }
    if (patch.fixtureId) {
      fixtureSpec = getFixtureSpec(patch.fixtureId);
      fixtureCustomLines = undefined;
      fixtureDurationMs = undefined;
    }
    if (patch.customLines) fixtureCustomLines = patch.customLines;
    if (patch.durationMs !== undefined) fixtureDurationMs = patch.durationMs;
    if (patch.stageOnly !== undefined) document.documentElement.classList.toggle('fixture-stage-only', patch.stageOnly);
    if (patch.reducedMotion !== undefined) fixtureReducedOverride = patch.reducedMotion;
    if (patch.overlay !== undefined) fixtureOverlayOverride = patch.overlay;
    if (patch.bgTimeMs !== undefined) fixtureBgTimeMs = patch.bgTimeMs;
    if (patch.echoes !== undefined) fixtureEchoesOverride = patch.echoes;
    if (patch.dpr !== undefined && renderer) renderer.setPixelRatio(clamp(patch.dpr, 1, 2.5));
    const nextSettings = { ...settings };
    if(patch.sceneSettings)Object.assign(nextSettings,patch.sceneSettings);
    if (patch.mode !== undefined) nextSettings.mode = patch.mode;
    if (patch.size !== undefined) nextSettings.size = patch.size;
    if (patch.intensity !== undefined) nextSettings.intensity = patch.intensity;
    if (patch.speed !== undefined) nextSettings.motionSpeed = patch.speed;
    if (patch.contrast !== undefined) nextSettings.contrast = patch.contrast;
    if (patch.saturation !== undefined) nextSettings.saturation = patch.saturation;
    if (patch.vibrance !== undefined) nextSettings.vibrance = patch.vibrance;
    if (patch.highlightShoulder !== undefined) nextSettings.highlightShoulder = patch.highlightShoulder;
    if (patch.opticalCurvature !== undefined) nextSettings.opticalCurvature = patch.opticalCurvature;
    if (patch.motionImpact !== undefined) nextSettings.motionImpact = patch.motionImpact;
    if (patch.accentIntensity !== undefined) nextSettings.accentIntensity = patch.accentIntensity;
    if (patch.illustrationDensity !== undefined) nextSettings.illustrationDensity = patch.illustrationDensity;
    if (patch.illustrationMode !== undefined) nextSettings.illustrationMode = patch.illustrationMode;
    if (patch.ambientIllustrationMode !== undefined) nextSettings.ambientIllustrationMode = patch.ambientIllustrationMode;
    if (patch.illustrationSize !== undefined) nextSettings.illustrationSize = patch.illustrationSize;
    if (patch.illustrationOpacity !== undefined) nextSettings.illustrationOpacity = patch.illustrationOpacity;
    if (patch.illustrationPlacement !== undefined) nextSettings.illustrationPlacement = patch.illustrationPlacement;
    if (patch.ambientSilhouettes !== undefined) nextSettings.ambientSilhouettes = patch.ambientSilhouettes;
    if (patch.silhouetteOpacity !== undefined) nextSettings.silhouetteOpacity = patch.silhouetteOpacity;
    if (patch.silhouetteSize !== undefined) nextSettings.silhouetteSize = patch.silhouetteSize;
    if (patch.visualFont !== undefined) { nextSettings.visualFont = patch.visualFont; if (patch.visualFont) void ensureFont(patch.visualFont); }
    if (patch.visualWeight !== undefined) nextSettings.visualWeight = patch.visualWeight;
    if (patch.grain !== undefined) nextSettings.grain = patch.grain;
    if (patch.darkness !== undefined) nextSettings.darkness = patch.darkness;
    if (patch.weight !== undefined) nextSettings.weight = patch.weight;
    if (patch.font !== undefined) { nextSettings.font = patch.font; currentFont = ''; void ensureFont(patch.font); }
    if (patch.matchArt !== undefined) {
      nextSettings.matchArt = patch.matchArt;
      if (!patch.matchArt) fixturePalettePinned = true;
    }
    settings = nextSettings;
    if (patch.palette) {
      fixturePalettePinned = true;
      const target = manualPalette(patch.palette.primary, patch.palette.secondary, patch.palette.accent);
      selectedPalette = target;
      palette = target;
      transition.setTarget(target, 0, 0);
    } else if (styleChanged && !fixturePalettePinned && nextSettings.matchArt && nextSettings.mode !== 'manual' && !nextSettings.paletteLocked) {
      const target = demoStylePalette(preview);
      selectedPalette = target;
      palette = target;
      transition.setTarget(target, 0, 0);
    }
    updateUi();
  };
  (window as unknown as { __lyricFixture: unknown }).__lyricFixture = {
    setContinuous: (enabled: boolean) => {
      fixtureContinuous = Boolean(enabled);
      invalidate();
    },
    // Explicit local QA hook. Only exists behind ?fixture=; never patches IPC.
    setArtwork: async (dataUrl: string | null) => {
      if (dataUrl !== null && (!/^data:image\/(png|jpeg|webp);base64,/.test(dataUrl) || dataUrl.length > 2_800_000))
        throw new Error('Fixture artwork must be a bounded local PNG, JPEG or WebP data URL.');
      artwork = dataUrl === null ? null : { dataUrl, hash: `fixture:${dataUrl}` };
      invalidate();
    },
    sceneCases: () => ({
      variants:sceneVariantCases,
      worlds:mapWorlds.map(w=>({id:w.id,name:w.name})),
      constellations:astronomicalFormations.map(g=>({id:g.id,name:g.name})),
      branchFamilies:['willow','coral','roots'],
    }),
    prepareLyrics: (result: LyricsResult, estimate = true) => estimate ? estimateLyrics(result) : result,
    parseLyrics: (text: string, format: Parameters<typeof parseLyrics>[1]) => parseLyrics(text, format),
    styles: () => styles.map(s => s.id),
    specs: () => allFixtureIds.map(id => {
      const s = fixtureSpecs[id];
      return { id: s.id, label: s.label, durationMs: s.durationMs, sampleTimesMs: s.sampleTimesMs, lineCount: s.lines.length };
    }),
    waitFonts: () => document.fonts.ready,
    setDeveloperMode: async (enabled:boolean) => {
      settings={...settings,developerMode:enabled};
      await syncDeveloper();
      updateUi();renderFrame(performance.now(),true);
    },
    waitIllustrations: waitForArt,
    illustrationCache: artCacheStats,
    illustrationGpu: () => motion?.resourceStats(),
    resources: () => ({
      main: motion?.resourceStats(), gallery: thumbScene?.resourceStats(),
      renderer: renderer && { memory: { ...renderer.info.memory }, programs: renderer.info.programs?.length,
        contextLost: renderer.getContext().isContextLost() },
      galleryRenderer: thumbRenderer && { memory: { ...thumbRenderer.info.memory }, programs: thumbRenderer.info.programs?.length,
        contextLost: thumbRenderer.getContext().isContextLost() },
      illustrations: artCacheStats(),
    }),
    // Controlled native qualification only: sample the real source and gallery
    // without replacing native transport data with a synthetic media clock.
    renderSource: () => {
      demo = false;
      renderFrame(performance.now(), true);
      requestGallery();
    },
    renderAt: (timeMs: number, patch?: FixturePatch) => {
      fixtureEchoesTrace.length = 0;
      demo = true;
      paused = true;
      demoPosition = Math.max(0, timeMs);
      applyPatch(patch);
      renderFrame(performance.now(), true);
      return {
        fixtureId: fixtureCustomLines ? 'custom' : fixtureSpec.id,
        styleId: preview,
        timeMs: demoPosition,
        dpr: renderer?.getPixelRatio() ?? 1,
        viewport: [stage.clientWidth, stage.clientHeight] as const,
        palette,
        inspection: motion?.inspect(),
        echoesTelemetry: [...fixtureEchoesTrace],
      };
    },
    inspect: () => motion?.inspect(),
    sourceState: () => ({demo,paused,demoPosition,clockValid:clock.valid}),
  };
}

void ensureFont(settings.font);
pickPalette();
updateUi();
if (!overlay) {
  if (searchParams.get('splash') === '1') ui?.showSplash(true);
  else if (!fixtureMode && !reduced.matches) ui?.showSplash(false);
}
if (fixtureMode) renderFrame(performance.now(), true);
else invalidate();
