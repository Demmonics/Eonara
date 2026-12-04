import { orbitChoices, orbitNumbers, orbitPresets, type LiquidOrbitSettings } from './liquidOrbit';

/** Shared by Aesthetics / unified Developer Mode and the development-only lab. */
export function orbitControls(value: LiquidOrbitSettings, advanced = false): string {
  const choices = Object.entries(orbitChoices).map(([key, options]) =>
    `<label class="setting-row">${key === 'pause' ? 'Pause behavior' : key === 'quality' ? 'Blur quality' : key === 'direction' ? 'Rotation direction' : 'Motion treatment'}
    <select data-orbit="${key}">${options.map(([id, name]) =>
      `<option value="${id}" ${value[key as keyof LiquidOrbitSettings] === id ? 'selected' : ''}>${name}</option>`).join('')}</select></label>`).join('');
  const numbers = Object.entries(orbitNumbers).map(([key, [name, min, max, step, unit]]) =>
    `<label class="setting-range">${name}<output data-orbit-output="${key}">${value[key as keyof LiquidOrbitSettings]}${unit}</output>
    <input aria-label="${name}" type="range" data-orbit="${key}" min="${min}" max="${max}" step="${step}" value="${value[key as keyof LiquidOrbitSettings]}"></label>`).join('');
  return `<section aria-label="Liquid Orbit controls">
    <div class="panel-buttons">${Object.keys(orbitPresets).map(name =>
      `<button class="pill" data-action="orbit-preset" data-value="${name}">${name}</button>`).join('')}</div>
    ${choices}
    <details ${advanced ? 'open' : ''}><summary>${advanced ? 'Developer Mode · Liquid Orbit parameters' : 'Artwork movement & optics'}</summary>${numbers}</details>
    <p class="muted">Uses full album artwork. Reactive is unavailable: no supported beat or audio-feature input.
    Saturation, vibrance, brightness, contrast, darkness and grain use the existing global controls.</p>
    <div class="panel-buttons"><button class="pill" data-action="orbit-reset">Reset</button>
    <button class="pill" data-action="orbit-save">Save custom</button><button class="pill" data-action="orbit-load">Load custom</button>
    <button class="pill" data-action="orbit-export">Export JSON</button></div></section>`;
}
