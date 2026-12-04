import { invoke, isTauri } from '@tauri-apps/api/core';
import { emit, listen } from '@tauri-apps/api/event';
import { normalizePoints, parseBlend, parseRotation } from './color/gradientState';
import type { GradientPoint, ZenBlendMode } from './color/gradientState';
import type { IllustrationMode } from './motion/types';
import { parseArtMode, parsePlacement } from './illustrations/registry';
import { normalizeOrbit, orbitDefaults, type LiquidOrbitSettings } from './color/liquidOrbit';

export interface CueWord { startMs: number; endMs: number; text: string; timingOrigin?: 'source-word' | 'estimated' | 'generated-asr' }
export interface CueLine extends CueWord { words?: CueWord[] }
export interface MediaSession {
  id: string;
  source: string;
  title: string;
  artist: string;
  album: string;
  durationMs?: number;
  positionMs: number;
  playing: boolean;
  rate?: number;
  timelineValid: boolean;
  generation?: number;
  artworkRevision?: number;
}
export interface MediaSnapshot { sessions: MediaSession[]; activeId?: string | null; revision?: number; error?: string }
export interface Artwork { dataUrl: string; hash: string }
export type BackgroundMode = 'atmospheric' | 'liquid-glass' | 'artwork' | 'mesh' | 'zen' | 'minimal' | 'manual' | 'liquid-orbit';

export type { GradientPoint, ZenBlendMode } from './color/gradientState';
export type { IllustrationMode } from './motion/types';
export type { CaptionStatusState, LiveCaptionSegment, LiveCaptionStatus } from './lyrics/liveCaptions';

const parseIllustrationMode = (value: unknown): IllustrationMode => parseArtMode(value, 'automatic');

const clampSettingNumber = (value: unknown, fallback: number, min: number, max: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

export const defaults = {
  activeStyle: 'ship',
  pins: [] as string[],
  size: 100, font: 'Inter Variable', weight: 600,
  visualFont: '', visualWeight: 0,
  sourceId: '', estimated: true, autoLookup: true,
  liveCaptions: false,
  developerMode: false,
  overlay: false, clickThrough: true, hidePaused: true,
  fullscreen: false, hideFullscreen: true, keepAwake: false, desktopOnly: false, monitor: '', placement: 'center', overlaySize: 65,
  matchArt: true, paletteLocked: false, mode: 'atmospheric' as BackgroundMode,
  primary: '#254873', secondary: '#17192d', accent: '#efab78',
  saturation: 100, vibrance: 100, highlightShoulder: 100, brightness: 100, darkness: 58, glass: 64, tint: 55,
  backgroundMotion: 52, grain: 23, blur: 70, transition: 980, contrast: 80,
  intensity: 100, motionSpeed: 100, motionBlur: 10, backdrop: 0,
  constellationMode: 'automatic' as 'automatic' | 'astronomical' | 'procedural',
  constellation: 'auto',
  branchFamily: 'automatic', webSpider: true,
  mapWorld: 'automatic', mapVariation: 0, mapWorldLocked: false, mapSemantic: true,
  notificationVariant: 'glass-stack', paymentVariant: 'ledger',
  immersiveMonitor: '',
  opticalCurvature: 100, motionImpact: 100, accentIntensity: 100,
  illustrationDensity: 100, illustrationMode: 'automatic' as IllustrationMode,
  ambientIllustrationMode: 'filled' as IllustrationMode,
  illustrationSize: 100, illustrationOpacity: 100, illustrationPlacement: 'auto' as import('./illustrations/registry').IllustrationPlacement,
  ambientSilhouettes: true, silhouetteOpacity: 100, silhouetteSize: 100,
  activeColor: '', inactiveColor: '', textColor: '',
  offsets: {} as Record<string, number>, rememberOffset: false,
  zenPoints: [
    { id: '1', x: 0.26, y: 0.32, color: '#3b5a8c', spread: 1.6, intensity: 1.0 },
    { id: '2', x: 0.74, y: 0.28, color: '#684078', spread: 1.7, intensity: 0.95 },
    { id: '3', x: 0.32, y: 0.78, color: '#27584e', spread: 1.8, intensity: 0.85 },
    { id: '4', x: 0.78, y: 0.82, color: '#9e5a38', spread: 2.1, intensity: 0.75 },
  ] as GradientPoint[],
  zenBlendMode: 'normal' as ZenBlendMode,
  zenAuto: true,
  zenRotation: 0,
  vignette: 72,
  liquidOrbit: { ...orbitDefaults },
  liquidOrbitCustom: null as LiquidOrbitSettings | null,
};
export type Settings = typeof defaults;
const settingsKey = 'lyricmotion.settings.v1';
let pendingWrite = 0;

export function loadSettings(): Settings {
  try {
    const parsed = JSON.parse(localStorage.getItem(settingsKey) ?? '{}') as Partial<Settings>;
    const points = normalizePoints(parsed.zenPoints);
    const custom = points.length > 0 && JSON.stringify(points) !== JSON.stringify(defaults.zenPoints);
    return { ...defaults, ...parsed, zenPoints: points.length ? points : defaults.zenPoints,
      zenBlendMode:parseBlend(parsed.zenBlendMode), zenRotation:parseRotation(parsed.zenRotation),
      zenAuto:typeof parsed.zenAuto === 'boolean' ? parsed.zenAuto : !custom,
      liveCaptions: typeof parsed.liveCaptions === 'boolean' ? parsed.liveCaptions : false,
      developerMode: typeof parsed.developerMode === 'boolean' ? parsed.developerMode : false,
      liquidOrbit: normalizeOrbit(parsed.liquidOrbit),
      liquidOrbitCustom: parsed.liquidOrbitCustom ? normalizeOrbit(parsed.liquidOrbitCustom) : null,
      illustrationMode: parseIllustrationMode(parsed.illustrationMode),
      ambientIllustrationMode: parseArtMode(parsed.ambientIllustrationMode, 'filled'),
      illustrationPlacement: parsePlacement(parsed.illustrationPlacement),
      illustrationSize: clampSettingNumber(parsed.illustrationSize, defaults.illustrationSize, 50, 150),
      illustrationOpacity: clampSettingNumber(parsed.illustrationOpacity, defaults.illustrationOpacity, 0, 100),
      illustrationDensity: clampSettingNumber(parsed.illustrationDensity, defaults.illustrationDensity, 0, 150),
      ambientSilhouettes: typeof parsed.ambientSilhouettes === 'boolean' ? parsed.ambientSilhouettes : defaults.ambientSilhouettes,
      silhouetteOpacity: clampSettingNumber(parsed.silhouetteOpacity, defaults.silhouetteOpacity, 0, 200),
      silhouetteSize: clampSettingNumber(parsed.silhouetteSize, defaults.silhouetteSize, 50, 175),
      visualFont: typeof parsed.visualFont === 'string' ? parsed.visualFont : defaults.visualFont,
      visualWeight: typeof parsed.visualWeight === 'number' && Number.isFinite(parsed.visualWeight)
        ? (parsed.visualWeight >= 200 ? Math.min(900, Math.max(200, parsed.visualWeight)) : 0)
        : defaults.visualWeight };
  }
  catch { return { ...defaults }; }
}
export function saveSettings(settings: Settings) {
  try { localStorage.setItem(settingsKey, JSON.stringify(settings)); } catch { /* storage unavailable */ }
  if (isTauri()) {
    void emit('lyricmotion-settings', settings).catch(console.warn);
    clearTimeout(pendingWrite);
    pendingWrite = window.setTimeout(() => { void invoke('save_settings', {settings}).catch(console.warn); }, 350);
  }
}
export function onSettingsChange(callback: (settings: Settings) => void) {
  if (isTauri()) void listen<Settings>('lyricmotion-settings', e => callback(e.payload)).catch(console.warn);
  window.addEventListener('storage', e => { if (e.key === settingsKey) callback(loadSettings()); });
}
export async function native<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauri()) throw new Error('Available in the Windows application.');
  return invoke<T>(command, args);
}
export { isTauri, emit, listen };

export class PlaybackClock {
  #base = 0;
  #received = 0;
  #rate = 0;
  #end = Infinity;
  #correction = 0;
  #lastSource = -1;
  #lastWall = 0;
  valid = false;

  get duration(): number {
    return Number.isFinite(this.#end) ? this.#end : 0;
  }
  get rate(): number {
    return this.#rate;
  }

  update(session?: MediaSession, force = false, now = performance.now()) {
    if (!session?.timelineValid || session.positionMs < 0 || !Number.isFinite(session.positionMs)) {
      this.reset(); return;
    }
    const rate = session.playing ? Math.min(4, Math.max(0.05, Number.isFinite(session.rate) ? session.rate || 1 : 1)) : 0;
    const end = session.durationMs && Number.isFinite(session.durationMs) && session.durationMs > 0 ? session.durationMs : Infinity;
    if (!force && this.valid && rate === this.#rate && session.positionMs === this.#lastSource) {
      this.#end = end;
      return;
    }
    const observed = Math.max(0, session.positionMs);
    const delta = this.valid && !force ? observed - this.at(now) : 0;
    const smooth = this.valid && !force && rate === this.#rate && rate > 0 && Math.abs(delta) < 160;
    this.#base = observed - (smooth ? delta : 0);
    this.#correction = smooth ? delta : 0;
    this.#received = now;
    this.#lastWall = now;
    this.#rate = rate;
    this.#end = end;
    this.#lastSource = observed;
    this.valid = true;
  }
  at(now = performance.now()) {
    if (!this.valid) return 0;
    const elapsed = Math.max(0, now - this.#received);
    return Math.min(this.#end, Math.max(0, this.#base + elapsed * this.#rate + this.#correction * Math.min(1, (now - this.#lastWall) / 320)));
  }
  reset() { this.valid = false; this.#lastSource = -1; this.#base = 0; this.#rate = 0; this.#end = Infinity; }
}

export function trackKey(s?: MediaSession) {
  if (!s?.title) return '';
  return [s.source, s.title, s.artist].map(x => x.trim().toLowerCase()).join('::');
}
