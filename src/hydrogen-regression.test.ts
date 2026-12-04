import { describe, expect, it } from 'vitest';
import { parseLyrics } from './lyrics/parse';
import { buildTimeline, displayCue, activeToken } from './motion/timeline';
import { estimateLyrics, timingCoverage, timedResult } from './lyrics/timing';
import { segmentWords } from './lyrics/segmentation';
import { cacheKey, getCached, setCached, clearLyricsCache } from './lyrics/cache';
import { MotionPresetStore, developerStorageKey, parsePreset } from './developer/store';
import { editParameter, parametersFor, validateValues } from './developer/registry';
import { loadSettings } from './model';

function memStore(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v); },
    raw: () => map,
  };
}

describe('Adversarial QA — Lyrics & Timing Torture', () => {
  it('accepts very long 300-char single line and single-word lines', () => {
    const longWordLine = 'Word '.repeat(60).trim(); // 299 chars
    const lrc = `[00:01.00]Still\n[00:03.00]${longWordLine}\n[00:10.00]Done`;
    const parsed = parseLyrics(lrc, 'lrc');
    expect(parsed.quality).toBe('line');
    expect(parsed.lines).toHaveLength(3);
    const cues = buildTimeline(parsed.lines);
    expect(cues[1]!.tokens.length).toBe(60);
    expect(cues[0]!.tokens.length).toBe(1);
  });

  it('handles rapid-fire 10ms tokens and simultaneous same-frame timestamps safely', () => {
    const cues = buildTimeline([
      {
        startMs: 1000,
        endMs: 1200,
        text: 'a b c d e f',
        words: [
          { startMs: 1000, endMs: 1010, text: 'a' },
          { startMs: 1010, endMs: 1020, text: 'b' },
          { startMs: 1020, endMs: 1030, text: 'c' },
          { startMs: 1030, endMs: 1040, text: 'd' },
          { startMs: 1040, endMs: 1050, text: 'e' },
          { startMs: 1050, endMs: 1200, text: 'f' },
        ],
      },
      {
        startMs: 2000,
        endMs: 2500,
        text: 'one two',
        words: [
          { startMs: 2000, endMs: 2000, text: 'one' }, // zero-duration!
          { startMs: 2000, endMs: 2500, text: 'two' },
        ],
      },
    ]);
    expect(cues[0]!.tokens.length).toBe(6);
    expect(activeToken(cues[0]!, 1025)?.text).toBe('c');
    // Zero-duration word 'one' should not crash or corrupt 'two'
    expect(cues[1]!.tokens.some(t => t.text === 'two' && t.origin === 'source-word')).toBe(true);
  });

  it('respects 2600ms bridge vs 5000ms / 90s instrumental gaps with zero future lyric leakage', () => {
    const cues = buildTimeline([
      { startMs: 1000, endMs: 2000, text: 'First line' },
      { startMs: 4200, endMs: 6000, text: 'Short bridge after 2200ms' },
      { startMs: 96_000, endMs: 100_000, text: 'After 90 second break' },
    ]);
    // Within 2200ms (< 2600ms) gap after cue 0: holds cue 0, NEVER future cue 1
    expect(displayCue(cues, 3000)?.index).toBe(0);
    // Mid 90s gap: must return undefined (instrumental-idle), no cue 2 leakage!
    expect(displayCue(cues, 10_000)).toBeUndefined();
    expect(displayCue(cues, 95_999)).toBeUndefined();
    expect(displayCue(cues, 96_000)?.index).toBe(2);
  });

  it('BUG-005 oracle: rejects NaN / negative-duration cues in timedResult without mutating raw input', () => {
    const raw = [
      { startMs: 5000, text: 'Second chronologically' },
      { startMs: 1000, endMs: 6000, text: 'Overlaps into second' },
      { startMs: 5000, endMs: 7000, text: 'Duplicate timestamp' },
      { startMs: Number.NaN, text: 'NaN cue should be dropped' },
      { startMs: 8000, endMs: 7000, text: 'Negative duration' },
    ];
    const snapshot = raw.map(c => c.text);
    const res = timedResult(raw);
    expect(res.quality).toBe('line');
    expect(res.lines.some(l => l.text.includes('NaN'))).toBe(false);
    expect(res.lines.some(l => l.text.includes('Negative duration'))).toBe(false);
    expect(raw.map(c => c.text)).toEqual(snapshot);
  });

  it('preserves partial word timing without replacing source spans with estimates', () => {
    const partial = {
      quality: 'word' as const,
      lines: [
        {
          startMs: 0,
          endMs: 4000,
          text: 'one two three four',
          words: [
            { startMs: 100, endMs: 500, text: 'one' },
            { startMs: 2000, endMs: 2500, text: 'four' },
          ],
        },
        {
          startMs: 5000,
          endMs: 8000,
          text: 'untimed second line',
        },
      ],
    };
    const covBefore = timingCoverage(partial);
    expect(covBefore.partialLines).toBe(1);
    expect(covBefore.lineOnlyLines).toBe(1);

    const est = estimateLyrics(partial);
    // Partial word line 0 already has words?.length so estimateLyrics must NOT rewrite line 0!
    expect(est.lines[0]!.words).toHaveLength(2);
    expect(est.lines[1]!.words?.every(w => w.timingOrigin === 'estimated')).toBe(true);
    expect(est.quality).toBe('word');
    expect(est.message).toContain('Mixed timing');
    // Second-line untimed words vs source-word tokens on first line in timeline
    const cues = buildTimeline(est.lines);
    expect(cues[0]!.tokens.filter(t => t.origin === 'source-word')).toHaveLength(2);
    expect(cues[0]!.tokens.filter(t => t.origin === 'presentation')).toHaveLength(2);
    expect(cues[1]!.tokens.every(t => t.origin === 'estimated')).toBe(true);
  });

  it('checks LRC size limit boundary (256 KB vs >256 KB)', () => {
    const line = '[00:01.00]Alpha beta gamma delta epsilon zeta\n';
    const under = line.repeat(Math.floor(250_000 / line.length));
    const over = line.repeat(Math.ceil(265_000 / line.length));
    expect(parseLyrics(under, 'lrc').quality).toBe('line');
    const overRes = parseLyrics(over, 'lrc');
    expect(overRes.quality).toBe('unavailable');
    expect(overRes.message).toContain('exceeds the supported size');
  });

  it('handles multilingual segmentation: Devanagari, RTL Arabic/Hebrew, CJK, mixed bidi, emoji ZWJ, ligatures', () => {
    const devanagari = 'सूरज और चाँदनी रात में चमकते हैं';
    const rtl = 'الليل يفتح نافذة للضوء الهادئ';
    const hebrew = 'שלום עולם מוסיקה';
    const cjk = '夜明けの光が静かに揺れる';
    const mixed = 'Night ليل 光 और صبح dawn';
    const emoji = 'Moonlight ✨ family 👨‍👩‍👧‍👦 rainy 🌧️🪟';
    const lig = 'different waffle offline ﬁre ﬂow لا';

    for (const sample of [devanagari, rtl, hebrew, cjk, mixed, emoji, lig]) {
      const segs = segmentWords(sample);
      expect(segs.length).toBeGreaterThan(0);
    }
    const cues = buildTimeline([
      { startMs: 0, endMs: 2000, text: rtl },
      { startMs: 2100, endMs: 4000, text: mixed },
      { startMs: 4100, endMs: 6000, text: devanagari },
    ]);
    expect(cues[0]!.rtl).toBe(true);
    expect(cues[0]!.mixed).toBe(false);
    expect(cues[1]!.rtl).toBe(true);
    expect(cues[1]!.mixed).toBe(true);
    expect(cues[2]!.rtl).toBe(false);
  });

  it('returns honest unavailable message for TTML in Node without DOMParser (full XML suite runs in browser)', () => {
    const ttml = `<tt xmlns="http://www.w3.org/ns/ttml"><body><div><p begin="00:01.5" end="00:04.0">Hello</p></div></body></tt>`;
    const r = parseLyrics(ttml, 'ttml');
    expect(r.quality).toBe('unavailable');
    expect(r.message).toContain('XML parser');
  });

  it('LRCLIB cache never persists estimated or generated-asr entries', () => {
    const key = cacheKey({ title: 'Track', artist: 'Artist', album: 'Album', durationMs: 200_000 });
    clearLyricsCache();
    setCached(key, { quality: 'estimated', lines: [{ startMs: 0, endMs: 1000, text: 'Est' }] });
    expect(getCached(key)).toBeUndefined();
    setCached(key, { quality: 'generated-asr', lines: [{ startMs: 0, endMs: 1000, text: 'ASR' }] });
    expect(getCached(key)).toBeUndefined();
    setCached(key, { quality: 'line', lines: [{ startMs: 0, endMs: 1000, text: 'Real' }] });
    expect(getCached(key)?.quality).toBe('line');
    clearLyricsCache();
  });
});

describe('Adversarial QA — Developer Mode Store, Bounds & Settings Tolerance', () => {
  it('validates all Echoes controls (45+) and clamping/type bounds', () => {
    const echoParams = parametersFor('message-thread');
    expect(echoParams.length).toBeGreaterThanOrEqual(45);
    const firstNum = echoParams.find(p => p.kind === 'number')!;
    expect(firstNum.validate(firstNum.max! + 999)).toBe(firstNum.max);
    expect(firstNum.validate(firstNum.min! - 999)).toBe(firstNum.min);
    expect(() => firstNum.validate(Number.NaN)).toThrow();
    expect(() => firstNum.validate(Number.POSITIVE_INFINITY)).toThrow();
  });

  it('rejects corrupt, wrong-version, wrong-style, and NaN preset JSON safely', () => {
    expect(() => parsePreset('{bad')).toThrow();
    expect(() => parsePreset(JSON.stringify({ format: 'eonara-motion', version: 999, styleId: 'ship', name: 'x', values: {} }))).toThrow();
    expect(() => parsePreset(JSON.stringify({ format: 'eonara-motion', version: 1, styleId: 'codestyle', name: 'x', values: {} }), 'fisheye')).toThrow();
    expect(() => parsePreset(JSON.stringify({ format: 'eonara-motion', version: 1, styleId: 'codestyle', name: 'x', values: { 'unknown.key': 1 } }))).toThrow();
    expect(() => parsePreset(JSON.stringify({ format: 'eonara-motion', version: 1, styleId: 'codestyle', name: 'x', values: { 'layout.x': 'nan' } }))).toThrow();
    expect(() => validateValues('codestyle', [])).toThrow();
  });

  it('BUG-006 preserves valid customization when one saved override has an unknown key', () => {
    const badStorage = memStore({
      [developerStorageKey]: JSON.stringify({
        version: 1,
        overrides: {
          codestyle: { 'layout.x': 42 },
          ship: { removedHistoricalParam: 123 },
        },
        presets: [{ id: 'p1', styleId: 'codestyle', name: 'Keep me', values: { 'layout.x': 10 } }],
      }),
    });
    const store = new MotionPresetStore(badStorage);
    expect(store.warning).not.toBe('');
    expect(store.data.presets).toHaveLength(1);
    expect(store.values('codestyle')).toEqual({'layout.x':42});
  });

  it('editParameter on Echoes motionProfile updates numeric fields while keeping conversation modes', () => {
    const start = { 'echoes.conversationPattern': 'single-speaker', 'echoes.entryScaleFrom': 0.23 };
    const next = editParameter('message-thread', start, 'echoes.motionProfile', 'Natural');
    expect(next['echoes.conversationPattern']).toBe('single-speaker');
    expect(next['echoes.entryScaleFrom']).not.toBe(0.23);
  });

  it('handles corrupt localStorage settings safely in loadSettings', () => {
    const prev = globalThis.localStorage;
    try {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: memStore({ 'lyricmotion.settings.v1': '{corrupt-json' }),
      });
      const s = loadSettings();
      expect(s.activeStyle).toBe('ship');
      expect(s.mode).toBe('atmospheric');
    } finally {
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: prev });
    }
  });
});
