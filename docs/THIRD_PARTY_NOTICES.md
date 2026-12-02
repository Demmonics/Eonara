# Third-Party Notices & Attributions

## Licensed semantic illustrations

Noto SVG artwork © Google LLC (Apache-2.0); Fluent UI Emoji artwork © Microsoft
Corporation (MIT); Phosphor Icons (MIT); static doodle-icons artwork © Nicole Tang
(MIT); Unicode CLDR annotations (Unicode-3.0). Full license texts are distributed
in `public/illustrations/licenses/`. Per-asset sources, pinned revisions,
modifications and attribution remain in `public/illustrations/manifest.json`.
These asset licenses remain separate from Eonara's source license. No Noto fonts
are imported. See [ILLUSTRATION_LIBRARY.md](ILLUSTRATION_LIBRARY.md).

## Astronomical Reference Data

- **HYG-Database v4.0** (selected 75-star subset in [`src/motion/data/hygStars.ts`](../src/motion/data/hygStars.ts)) — David Nash / Astronexus and contributors, licensed under **CC-BY-SA-4.0** ([public/licenses/HYG-NOTICE.txt](../public/licenses/HYG-NOTICE.txt)). RA hours are converted to degrees and coordinates rounded to six decimal places (J2000). Original Eonara constellation line graphs and renderer code are separately licensed under MIT OR Apache-2.0.

Eonara incorporates open-source software and typefaces governed by permissive licenses, including MIT, Apache-2.0, BSD, ISC, Unlicense, and SIL OFL 1.1.

## Application Runtime & Core Libraries

- **Tauri (`tauri`, `tauri-build`, `tauri-plugin-global-shortcut`)** — Apache-2.0 / MIT
- **windows-rs (`windows`, `windows-future`)** — MIT OR Apache-2.0
- **Serde & Serde JSON (`serde`, `serde_json`), `base64`, `sha2`** — MIT OR Apache-2.0
- **Three.js (`three`)** — MIT
- **YAML (`yaml`)** — ISC

Exact pinned versions and lockfiles are recorded in [package-lock.json](../package-lock.json) and [src-tauri/Cargo.lock](../src-tauri/Cargo.lock).

## Bundled Fonts (SIL Open Font License 1.1)

- **Inter Variable** (`@fontsource-variable/inter`) — SIL OFL 1.1 ([public/licenses/Inter-OFL.txt](../public/licenses/Inter-OFL.txt))
- **Playfair Display Variable** (`@fontsource-variable/playfair-display`) — SIL OFL 1.1 ([public/licenses/Playfair-Display-OFL.txt](../public/licenses/Playfair-Display-OFL.txt))

## Procedural Vector Pictograms & Handwriting Centerline Data

- **Semantic Concept Engine & Pictograms** ([src/motion/semanticDict.ts](../src/motion/semanticDict.ts), [src/motion/iconDrawers.ts](../src/motion/iconDrawers.ts), [src/motion/icons.ts](../src/motion/icons.ts)): Self-authored procedural Canvas2D vector drawing routines complement the curated local licensed illustration library above. In color-emoji mode, Canvas2D may use the host operating system's installed color emoji typeface (`Segoe UI Emoji` on Windows) at runtime with automatic procedural/local fallback. Zero external copyleft (`CC BY-SA`) icon packs (such as OpenMoji) or proprietary SVG packs are bundled.
- **Single-Stroke Calligraphy Centerline Font** ([src/motion/strokeFont.ts](../src/motion/strokeFont.ts)): All Latin uppercase/lowercase letters, digits, punctuation, and NFD combining accent paths are self-authored open-source cubic-Bézier centerlines created cleanly for Eonara. Eonara explicitly bundles **zero** copyleft stroke datasets (such as `KanjiVG` under `CC BY-SA 3.0`, or `AnimCJK` / `MakeMeAHanzi` under `Arphic Public License` / `LGPL`). Non-Latin scripts (`Arabic`, `Devanagari`, `CJK`, `Emoji`) fall back to system/font shaping via `TextAtlas` without third-party centerline geometry files.

## Opt-In Local Audio Captioning Fallback References (P4)

Eonara ships **zero** bundled machine-learning model weights or third-party C++/CUDA/Vulkan inference runtimes. Users who enable the optional experimental local captioning fallback (`liveCaptions`) supply their own local model files under `%LOCALAPPDATA%`:

- **whisper.cpp** (GGML Whisper inference reference architecture) — MIT
- **whisper-rs** (Rust bindings reference) — Unlicense
- **Silero VAD v5** (voice activity confidence gating conventions) — MIT
- **Moonshine** (optional English streaming ASR reference) — MIT

All host audio session guards, digital-silence DRM checks, confidence thresholds, and transient cue handling in [src-tauri/src/captions.rs](../src-tauri/src/captions.rs) and [src/lyrics/liveCaptions.ts](../src/lyrics/liveCaptions.ts) are independently authored in clean Rust and TypeScript.

## Inspiration & Originality

Eonara is an independent open-source application inspired by the craft of kinetic lyric design pioneers such as Verci and album-wide harmony concepts such as LiquidMusic. All host integration, GPU shaders, procedural typography layouts, palette extraction, and brand assets in this repository are independently authored and contain no third-party application binaries, proprietary shaders, or bundled copyrighted lyric catalogs.

## Brand Artwork Notice

The primary Eonara visual identity under [assets/brand/](../assets/brand/) and derived icons/installer assets under `src-tauri/icons/`, `src-tauri/nsis/`, and `public/brand/` were supplied and authorized by the project owner for public release in the Eonara repositories.
