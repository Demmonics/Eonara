<p align="center">
  <img src="assets/brand/eonara-hero.png" alt="EONARA — The Art of Sound" width="100%" />
</p>

<div align="center">
  <h1>EONARA — The Art of Sound</h1>
  <p>Synchronized kinetic lyrics, album-adaptive OKLab shaders, silver-halide optical grain, semantic offline illustrations, and a click-through Windows desktop overlay.</p>

  <p>
    <img src="https://img.shields.io/badge/Platform-Windows%2010%2F11%20x64-0f172a?style=flat-square" alt="Windows 10/11 x64" />
    <img src="https://img.shields.io/badge/Runtime-Tauri%20v2%20%2B%20Rust-1e293b?style=flat-square" alt="Tauri v2 + Rust" />
    <img src="https://img.shields.io/badge/Renderer-Three.js%20%2B%20WebGL2-1e293b?style=flat-square" alt="Three.js + WebGL2" />
    <img src="https://img.shields.io/badge/Styles-19%20Kinetic%20Scenes-334155?style=flat-square" alt="19 Kinetic Styles" />
    <img src="https://img.shields.io/badge/License-MIT%20OR%20Apache--2.0-0f766e?style=flat-square" alt="License MIT OR Apache-2.0" />
  </p>

  <p>
    <a href="#visual-showcase">Showcase</a> ·
    <a href="#the-19-official-animation-styles">19 Styles</a> ·
    <a href="#main-features">Features</a> ·
    <a href="#developer-mode--motion-inspector">Developer Mode</a> ·
    <a href="#build-from-source">Build</a> ·
    <a href="#usage">Usage</a> ·
    <a href="#known-limitations">Known Limitations</a> ·
    <a href="https://github.com/Demmonics/Eonara-Android">Eonara for Android</a>
  </p>
</div>

---

**EONARA** is an open-source Windows desktop application built from scratch in Rust, TypeScript, and Three.js WebGL2 shaders for real-time synchronized lyrics, deterministic kinetic typography, perceptual album-artwork color grading, and configurable desktop presentation.

---

## Visual Showcase

<p align="center">
  <img src="docs/screenshots/ship-1280x800.png" alt="Eonara Odyssey workspace capture" width="100%" />
  <br/>
  <em><strong>Odyssey</strong> — Staggered vertical word wall with measured focus emphasis, persistent accent history, perceptual colour grading, and calibrated silver-halide grain. (Screenshots below are historical captures retaining their original filenames.)</em>
</p>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/fisheye-1280x800.png" alt="Parallax cylindrical lens warp style capture" width="100%" /><br/>
      <strong>Parallax</strong> — Sculpted panoramic optical perspective with separated focal and rising slots
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/branches-1280x800.png" alt="Arbor spatial style capture" width="100%" /><br/>
      <strong>Arbor</strong> — Continuous cubic spline growth and collision-aware branch labels
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/web-1280x800.png" alt="Arachne radial silk style capture" width="100%" /><br/>
      <strong>Arachne</strong> — Asymmetric radial filaments anchored around a central weaver hub
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/zen-editor-1280x800.png" alt="Zen harmonic gradient editor" width="100%" /><br/>
      <strong>Zen Harmonic Gradient</strong> — Interactive multi-stop light field &amp; blend preset editor
    </td>
  </tr>
</table>

---

## The 19 Official Animation Styles

All 19 animation styles use official Eonara display names defined in [`public/style-identity.json`](public/style-identity.json) and [`docs/STYLE_IDENTITY.md`](docs/STYLE_IDENTITY.md), while keeping stable internal IDs, fixtures, and saved preferences compatible.

| Official Name | Stable ID | Category | Description |
|---|---|---|---|
| **Odyssey** | `ship` | Typography | Words surge through a cinematic corridor of depth and motion. |
| **Odyssey Illustrated** | `ship-visual` | Typography | Expressive illustrations accompany powerful kinetic typography. |
| **Parallax** | `fisheye` | Typography | Lyrics unfold through a shifting optical perspective. |
| **Parallax Illustrated** | `fisheye-visual` | Typography | Semantic illustrations emerge within a sculpted optical landscape. |
| **Reverie** | `visual` | Typography | An intimate composition of typography and meaningful imagery. |
| **Syntax** | `codestyle` | Typography | Lyrics emerge through the expressive rhythm of code. |
| **Syntax Illustrated** | `codestyle-visual` | Typography | Computational typography meets illustrated storytelling. |
| **Inkwell** | `ink` | Typography | Typography emerges through organic diffusion on textured paper. |
| **Chronicle** | `book-writing` | Typography | Lyrics unfold across the turning pages of a living book. |
| **Quill** | `handwriting-pen` | Typography | Words are written through ordered calligraphic centerline motion. |
| **Arbor** | `branches` | Spatial | Words grow through organically connected branches (*Willow*, *Coral*, *Roots*). |
| **Arachne** | `web` | Spatial | Lyrics are woven into an intricate living network of silk. |
| **Arachnophobia** | `traumatizing-spider` | Spatial | A haunting encounter with an unsettling eight-legged weaver. |
| **Astralis** | `constellation` | Spatial | Words illuminate stars and reveal celestial formations (`HYG v4.0` + procedural). |
| **Celestial Orbit** | `orbit-360` | Spatial | Typography surrounds the viewer in an immersive orbital composition. |
| **Echoes** | `message-thread` | Interface | Lyrics unfold through a sequence of expressive message conversations. |
| **Ledger** | `payments` | Interface | Words take shape through a structured transaction interface. |
| **Atlas** | `map-journey` | Spatial | A cinematic cartographic journey through evolving fictional worlds. |
| **Pulse** | `notifications` | Interface | Lyrics arrive through layered, expressive alert compositions. |

---

## Main Features

- **Refined Typography & Interface Choreography**:
  - **Parallax** panoramic optical dome projection (`opticalCurvature` control, non-pinching aspect ratio, zero-overlap turnover, asymmetric illustrated composition in **Parallax Illustrated**).
  - **Syntax** and **Syntax Illustrated** expressive mode with A/B/C camera presets, tilted 3D bokeh history plane, glowing crimson caret, and independent Soft/Fluid/Expressive character entry animations.
  - **Echoes** synchronized elastic bubble growth (`0.24 → 1.095 → 1`), independent word entry overshoot (`0.28 → 1.12 → 1`) with side-mirrored tilt, incoming and moving-history directional motion blur shutters isolated to Echoes shaders, C1 history displacement with clearance for tilted/tall entries, and a synchronized final-word completion outline.
  - Restored **Demo Gallery Color Grading & Sharper Thumbnails** isolated from Hero manual/locked palette settings, with DPR-matched thumbnail rendering across all 19 cards.
- **Expanded Licensed Semantic Illustration Library**:
  - **1,107** conservatively deduplicated Noto subject groups, **2,216** searchable catalog entries, and **4,754** locally bundled artwork variants across Noto SVG (`Apache-2.0`), Microsoft Fluent 3D PNG/WebP core (`MIT`), Phosphor SVG (`MIT`), static doodle-icons (`MIT`), and Unicode CLDR multilingual annotations (`Unicode-3.0`) — with zero runtime CDNs.
  - Supports **8** independent foreground and ambient modes (*Automatic*, *Fluent 3D-style*, *Color Emoji*, *Hand-drawn Doodles*, *Filled Silhouettes*, *Outline*, *Duotone*, *Original Procedural*) plus legacy monochrome compatibility. See [`docs/ILLUSTRATION_LIBRARY.md`](docs/ILLUSTRATION_LIBRARY.md).
- **Seven Background Modes & Album-Adaptive Color Engine**:
  - **Atmospheric**, **Liquid Glass**, **Blurred Album Artwork**, **Mesh Gradient**, **Zen Harmonic Gradient** (interactive multi-stop radial field with drag/keyboard editing, blend modes, rotation, and shareable presets), **Minimal**, and **Manual**.
  - Dedicated Web Worker extracts OKLab/OKLCH palettes from local artwork thumbnails with gamut-safe vibrance/highlight-shoulder grading, WCAG-checked glass contrast, calibrated silver-halide optical grain, and customizable dark veil/vignette.
- **Transparent Desktop Overlay & Immersive Fullscreen**:
  - Always-on-top click-through desktop overlay sharing the same WebGL2 engine, with monitor selection, alignment/sizing presets, backdrop scrim, hide-when-paused, fullscreen-app suppression, keep-awake, tray menu controls, and global **Ctrl+Alt+Shift+L** recovery shortcut.
  - Immersive fullscreen canvas (**F11**) with the Windows fullscreen mutex deadlock resolved.
- **Synchronized Lyrics & Audio-Optional Demo**:
  - Original built-in Demo (*A room of blue*) runs directly in a standard browser or the Windows app with generated rehearsal audio toggle.
  - Live Windows GSMTC media session tracking across Spotify, Apple Music, browsers, and system players with monotonic clock anchoring.
  - Optional privacy-preserving **LRCLIB** lookup (`https://lrclib.net`), plus local `.lrc`, Enhanced LRC, `.ttml`, Lyricsfile YAML, and plain-text import, per-track offset memory, grapheme/bidi-safe segmentation, and deterministic word-timing estimation within synchronized lines (plain lyrics are never assigned synthetic timestamps).

---

## Developer Mode & Motion Inspector

Enable **Developer Mode · Motion Inspector** under **Aesthetics → Colours & advanced** (disabled by default; strictly hidden from transparent desktop overlays):

- **Zero Idle Overhead & Shared Context**: Lazy-loads on enable using the production `MotionScene` and existing WebGL2 renderer without spawning a second GPU context. Disabling cleanly restores canvas zoom and ignores stored overrides.
- **Independent Preview Timeline**: Pause, scrub, step at `1/60 s`, play at `1×` / `½×` / `¼×`, apply CSS inspection zoom, or enable **Freeze Syntax camera** at a fixed media timestamp without calling media-player controls or altering authoritative lyric timestamps.
- **Per-Animation Parameter Adapters**:
  - **Syntax** & **Syntax Illustrated**: A/B/C camera presets, XYZ offsets, pitch/yaw/roll, FOV, travel depth, Soft/Fluid/Expressive character entry presets, font weight/spacing, blur, and illustration placement.
  - **Parallax**: All **11** optical dome controls plus *Restrained*, *Strong cinematic*, and *Asymmetric* presets.
  - **Echoes**: All **49** controls (`43` numeric parameters, `4` choice selectors including layout pattern/attachment map/header/outline, bubble glow toggle, custom header text), transactional *Natural* / *Fluid* / *Expressive* profiles, plus factory comparison at current app settings.
- **Custom Presets & JSON Schema**: Per-style overrides stored under `eonara.developer.motion.v1` with create, duplicate, rename, delete, restore-factory, and validated JSON import/export (`eonara-motion` v1, `< 128 KB`). See [`docs/DEVELOPER_MODE.md`](docs/DEVELOPER_MODE.md).

---

## Architecture

```mermaid
flowchart LR
  GSMTC["Windows GSMTC<br/>(Media Sessions & Artwork)"] --> Host["Rust / Tauri Host<br/>(Tray, Overlay, Fullscreen, Settings)"]
  Host <-->|"Typed IPC & Events"| Core["Clock & Transport<br/>(src/model.ts · transport.ts)"]
  Core --> Lyrics["Lyrics Engine<br/>(LRCLIB + LRC/TTML/YAML)"]
  Core --> Palette["OKLab Colour Engine<br/>(src/color/)"]
  Lyrics --> Motion["19 Kinetic Styles<br/>(Three.js WebGL2 · src/motion/)"]
  Palette --> Shader["7 Atmospheric Shaders<br/>+ Optical Grain"]
  Motion --> Stage["Main Window &<br/>Transparent Overlay"]
  Shader --> Stage
```

| Directory | Responsibility |
|---|---|
| `src-tauri/` | WinRT GSMTC session & thumbnail streaming, Tauri 2 window/tray lifecycle, click-through overlay & global shortcut (`Ctrl+Alt+Shift+L`), fullscreen lock-safe handling, atomic settings storage |
| `src/color/` | Web Worker OKLab/OKLCH quantization, gamut-safe grading, 7 GLSL background modes, optical grain, curated Demo grading, WCAG contrast helpers |
| `src/motion/` | Three.js `Painter`, SDF text & distance-field `TextAtlas`, deterministic choreography for all 19 styles, offline fictional cartography, semantic resolver & icon renderer |
| `src/lyrics/` | LRCLIB rate-limited client + cache, LRC / Enhanced LRC / TTML / YAML parsers, grapheme/bidi segmentation, deterministic line-bounded word estimation |
| `src/developer/` | Lazy-loaded Motion Inspector UI, per-animation typed control registry, isolated `eonara-motion` preset store |
| `src/illustrations/` | Bundled asset manifest indexes (`catalog.json`, `assets.json`), placement solver, bounded decode & SVG/WebP runtime loaders |
| `public/` | 4,754 sanitized illustration assets + license texts, `style-identity.json`, HYG & SIL OFL notices, brand SVGs |
| `tests/`, `spikes/qa/` | 34 Vitest unit suites (219 tests), Python asset integrity verifier, headless visual/timing/browser smoke suites, Win32 overlay/SMTC oracles |

Further specifications: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`docs/COLOR_ENGINE.md`](docs/COLOR_ENGINE.md), [`docs/PALETTE_PROTOCOL.md`](docs/PALETTE_PROTOCOL.md), [`docs/HERO_MOTION_SPEC.md`](docs/HERO_MOTION_SPEC.md), [`docs/UNIFIED_MOTION_CONTRACT.md`](docs/UNIFIED_MOTION_CONTRACT.md), and [`docs/CARTOGRAPHY_SPEC.md`](docs/CARTOGRAPHY_SPEC.md).

---

## Technology Stack

- **Desktop Host**: Rust (Edition 2021), Tauri 2, `windows-rs` (`0.61`) / WinRT GSMTC + Win32 window styling
- **Frontend & Rendering**: TypeScript `5.9`, Three.js `0.187` (WebGL2 custom GLSL shaders + Canvas2D atlas), CSS frosted-glass workspace
- **Typography & Parsing**: Self-hosted SIL OFL 1.1 `@fontsource-variable/inter` and `@fontsource-variable/playfair-display`, `yaml`
- **Build & Test Tooling**: Node.js `24+`, npm, Vite `8`, Vitest `4`, Cargo / MSVC / `rust-lld`

---

## Requirements

### Running Eonara (Windows Desktop)

- Windows 10 or Windows 11 (x64)
- Microsoft Edge WebView2 Evergreen Runtime
- WebGL2-capable GPU / driver

### Building from Source

- **Browser Preview / Tests**: Node.js `24+` and npm
- **Full Windows Native App**:
  - Rust MSVC toolchain (`x86_64-pc-windows-msvc`)
  - Visual Studio C++ Build Tools + Windows 10/11 SDK (used by `scripts/build-native.ps1` with `rust-lld`)
  - Python `3.10+` (for offline illustration integrity tests and optional headless QA scripts)

---

## Build from Source

### 1. Frontend Demo Preview & Verification (Any OS with Node.js)

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run build
npm.cmd run dev
```

Open the local Vite loopback URL (default `http://127.0.0.1:1420/`) to explore all 19 styles, 7 background modes, Zen gradient editor, Developer Mode, and the built-in Demo transport. Native media tracking, system tray controls, and the desktop overlay require the Windows build below.

To verify the bundled offline illustration asset hashes and SVG sanitization rules:

```powershell
python -m unittest tests/test_illustration_pipeline.py
```

### 2. Native Windows Build (Tauri + Rust)

`scripts/build-native.ps1` configures local MSVC/Windows SDK/linker environment paths automatically when needed:

```powershell
# Type-check Rust host without building a binary
pwsh -NoProfile -File scripts/build-native.ps1 -Mode check

# Launch native development app with Vite HMR
pwsh -NoProfile -File scripts/build-native.ps1 -Mode dev

# Build release executable and NSIS installer (Eonara_0.3.0_x64-setup.exe)
$env:CARGO_BUILD_JOBS = '2'
pwsh -NoProfile -File scripts/build-native.ps1 -Mode release
```

---

## Usage

1. **Choose Source & Player**: On launch, Eonara plays the built-in Demo (*A room of blue*). When media is playing on Windows (Spotify, Apple Music, browsers, or other GSMTC players), switch to **Live** via the top-right player bar and use **Other players** or **Refresh** (`↻`) to pick an active session.
2. **Explore Styles & Backgrounds**: Click any card in the bottom style strip to switch between all **19** kinetic styles, pin favorites, or filter by category (*Typography*, *Spatial*, *Interface*). Open **Aesthetics** to select from the **7** background modes, edit stops in the **Zen Harmonic Gradient** editor, lock/save palettes, or adjust illustration modes and optical dials.
3. **Import Custom Lyrics or Fonts**: Drop `.lrc`, Enhanced LRC, `.ttml`, `.yaml`, or plain-text lyric files directly onto the stage (or import fonts in **Font → Import TTF / OTF**) with per-track timing offset memory.
4. **Desktop Overlay & Immersive Fullscreen**: Open **Screen** to toggle **Show desktop lyrics**, **Click-through**, display monitor, alignment, and overlay size. Press **Ctrl+Alt+Shift+L** globally (or use the system tray icon) to hide the overlay and restore click-through recovery at any time. Press **F11** (or the fullscreen button) to toggle immersive fullscreen.
5. **Tune Motion in Developer Mode**: Open **Aesthetics → Colours & advanced** and enable **Developer Mode · Motion Inspector** to tweak Syntax, Parallax, or Echoes parameters, scrub preview frames independently, and export/import JSON presets.

---

## Companion Project

- **[Eonara for Android](https://github.com/Demmonics/Eonara-Android)** — Native Rust + direct `wgpu` + WGSL + `cosmic-text` Android companion implementing `NativeActivity` rendering and Kotlin/JNI `MediaSession` synchronization without a WebView.

---

## Upgrade & Storage Compatibility

To preserve seamless upgrades for existing users:

- Windows package identifier remains `app.lyricmotion.desktop` (preserving `%APPDATA%\app.lyricmotion.desktop\settings-v1.json`).
- Existing `localStorage` and IndexedDB stores (`lyricmotion.settings.v1`, `lyricmotion.palette.*`, `lyricmotion.zenPreset`, `lyricmotion-local`) remain supported alongside `eonara.developer.motion.v1`.
- Both `Eonara Imported *` and legacy `LyricMotion Imported *` custom fonts continue loading automatically.

---

## Privacy & Third-Party Attribution

- **Privacy**: Track snapshots and album thumbnails come strictly from local Windows GSMTC sessions. Optional **LRCLIB** lookups (`https://lrclib.net`) transmit only track metadata (`title`, `artist`, optional `album` and `duration`) — never account credentials, audio, or telemetry. No copyrighted lyric catalogs are bundled. See [`SECURITY.md`](SECURITY.md).
- **Third-Party Notices**: Dual-licensed codebase under [`MIT`](LICENSE-MIT) OR [`Apache-2.0`](LICENSE-APACHE) (see [`LICENSE`](LICENSE)). Bundled variable fonts under `SIL OFL 1.1`; Noto SVG artwork (`Apache-2.0`); Microsoft Fluent 3D PNG/WebP (`MIT`); Phosphor Icons (`MIT`); static doodle-icons (`MIT`); Unicode CLDR (`Unicode-3.0`); selected HYG-Database v4.0 star subset (`CC-BY-SA-4.0`, [`public/licenses/HYG-NOTICE.txt`](public/licenses/HYG-NOTICE.txt)). Full attributions in [`docs/THIRD_PARTY_NOTICES.md`](docs/THIRD_PARTY_NOTICES.md).
- **Inspiration**: Eonara is an independent open-source project inspired by kinetic lyric design pioneers such as *Verci* and album-wide harmony concepts such as *LiquidMusic*. Zero proprietary binaries, extracted shaders, or third-party assets are included.

---

## Known Limitations

- **Native Extended Soak & Memory/CPU Behavior**: While the Windows fullscreen mutex deadlock has been fixed and recent isolated runtime launches completed cleanly (`exit 0`), long-term native stability is **not fully qualified**. An extended soak test stopped after ~52 minutes (182 samples) observed continuing `+1.51 MiB/min` post-warmup private-memory drift (~71.4% of a single logical core CPU in prior sampling) without a demonstrated memory plateau, and earlier native crash diagnostics (`0xc0000374` / Crashpad events) remain unclassified.
- **Unqualified Native Hardware & Lifecycle Matrix**: NSIS uninstall/reinstall settings preservation, physical cross-process overlay click-through receipt on hardware monitors, mixed-DPI multi-display scaling, and live third-party player synchronization over physical sessions are only fixture/partial-smoke verified rather than exhaustively hardware-qualified. See [`docs/TEST_REPORT.md`](docs/TEST_REPORT.md) and [`docs/BENCHMARKS.md`](docs/BENCHMARKS.md).
- **Opt-In Local AI Captioning (`liveCaptions`)**: The Windows host audio guard and confidence-gated UI pipeline are implemented as an experimental opt-in fallback scaffold; no ML inference weights or runtime libraries are bundled, so live ASR captioning requires user-supplied local model binaries.
- **Complex-Script / Bidi Text**: Mixed bidirectional or tightly ligatured runs intentionally fall back cleanly to shaped whole-run animation rather than splitting glyphs apart.
