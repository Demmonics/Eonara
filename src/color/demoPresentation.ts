import type { BackgroundSettings } from './BackgroundScene';

/** Presentation-only lift: never applied to Live, overlay, locked or manual colors. */
export function demoBackdrop(settings: BackgroundSettings, curated: boolean): BackgroundSettings {
  if (!curated) return settings;
  return {
    ...settings,
    brightness: Math.min(1.4, (settings.brightness ?? 1) * 1.06),
    darkVeil: (settings.darkVeil ?? .36) * .70,
    vignette: (settings.vignette ?? .72) * .80,
  };
}

/** Hold a real demo phase through silent gaps; never invent an animation state. */
export function galleryDemoTime(time: number): number {
  const spans = [[0, 2800], [3250, 6100], [6500, 9600], [10000, 13200],
    [13600, 16800], [17200, 20300], [20750, 24200]];
  const current = spans.find(([a, b]) => time >= a && time < b);
  if (current) return Math.max(current[0] + 180, Math.min(time, current[1] - 180));
  const previous = spans.filter(([a]) => a <= time).at(-1) ?? spans[0];
  return previous[1] - 180;
}
