# Changelog

## 0.3.0-eonara Public Source Release — 2026-12-03

- Consolidated the complete Eonara Windows application onto the public repository release branch:
  - **All 19 Official Kinetic Styles**: *Odyssey*, *Odyssey Illustrated*, *Parallax*, *Parallax Illustrated*, *Reverie*, *Syntax*, *Syntax Illustrated*, *Inkwell*, *Chronicle*, *Quill*, *Arbor*, *Arachne*, *Arachnophobia*, *Astralis*, *Celestial Orbit*, *Echoes*, *Ledger*, *Atlas*, and *Pulse*, with stable IDs and saved preferences preserved.
  - **Refined Choreography & Presentation**: Parallax panoramic optical dome geometry; Expressive Syntax and Syntax Illustrated with Camera A/B/C and independent character entry presets; Echoes synchronized elastic bubble and word entry, isolated incoming and historical directional motion blur shaders, and final-word completion outline; restored Demo gallery OKLab/OKLCH color grading and sharper DPR-matched thumbnails.
  - **Developer Mode & Motion Inspector**: Opt-in per-animation Motion Inspector (`Aesthetics → Colours & advanced`), independent preview timeline transport (`Pause`, scrub, `1/60s` stepping, `1×`/`½×`/`¼×`, CSS zoom, Syntax Camera Freeze), 11 Parallax optical controls, 49 Echoes controls, custom presets, and schema-validated JSON import/export (`eonara-motion` v1).
  - **Expanded Offline Semantic Illustration Library**: 1,107 deduplicated Noto concept groups, 2,216 catalog entries, and 4,754 bundled local artwork variants across Noto SVG (`Apache-2.0`), Microsoft Fluent 3D PNG/WebP (`MIT`), Phosphor SVG (`MIT`), static doodle-icons (`MIT`), and Unicode CLDR (`Unicode-3.0`).
  - **Windows Host & Reliability**: Fixed the Windows native fullscreen mutex deadlock while transparently documenting remaining unverified native items (post-warmup private-memory drift and single-core CPU usage in extended soak testing, historical crash events, installer uninstall preservation, mixed-DPI multi-monitor scaling, physical click-through overlay verification, and live third-party-player synchronization).
  - **Documentation & Licensing**: Updated `README.md`, `CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md`, and `docs/THIRD_PARTY_NOTICES.md` (including `HYG-Database v4.0` `CC-BY-SA-4.0` notice).

## Gallery recovery and visible Echoes motion — 2026-11-30 (local candidate)

- Isolated vibrant Demo gallery previews from hero manual/locked grading;
  restart invalidated thumbnail passes and use matching atlas/render DPR.
  Preserved approved Parallax/golden grades and Live-stage pixels.
- Corrected Echoes' attenuated shutter, clipped streak bounds and diagonal
  velocity proxy. Affine directional blur now covers body, tail, text and history.
- Stronger bubble/word growth, overshoot/rebound and 750 ms final-word outline;
  retained all 49 controls and existing timing/provenance/shaping contracts.
- Kept new shaders Echoes-only after catching unrelated pixel drift.
  Runtime `fb0e01a`; gallery checkpoint `f38e6c9`.

## Echoes synchronized elasticity — 2026-11-29 (local frontend candidate)

- Cue-owned birth, word and completion events sampled from absolute media time;
  source lyric timestamps remain unchanged.
- Small-to-oversized-to-settled bubble and individual word envelopes, shared
  body/tail/text/map transform and side-mirrored tilt.
- Superposed C1 history displacement, projected directional shutters on new and
  existing messages, and projected clearance for tilted/tall entries.
- Joined body/tail outline begins with the final word, expands and reaches zero
  opacity at expiry; default 600 ms, configurable through 1000 ms.
- Retained all 35 previous controls and added 14 numeric controls through the
  existing inspector/preset schema.

## Cinematic consolidation — 2026-11-29 (local browser candidate)

- Consolidated approved Parallax optics, Syntax camera C with independent
  Expressive entry, and recovered Echoes conversation/color/word polish.
- Extended the existing opt-in Motion Inspector with eleven Parallax controls
  and all 35 Echoes controls, typed header/toggle inputs and isolated presets.
- Preserved all 19 official identities, seven backgrounds, 4,754 licensed artwork
  variants and existing saved settings.

## Identity edition — 2026-11-28

- Curated luminous Demo grades and sharper gallery previews for all 19 styles;
  Live artwork extraction, manual palettes, typography and motion unchanged.
- Adopted official Eonara identities: *Odyssey*, *Odyssey Illustrated*, *Parallax*,
  *Parallax Illustrated*, *Reverie*, *Syntax*, *Syntax Illustrated*, *Arbor*, *Arachne*,
  *Arachnophobia*, *Astralis*, *Echoes*, *Atlas*, *Ledger*, *Pulse*, *Inkwell*, *Chronicle*,
  *Quill* and *Celestial Orbit*. Stable IDs/pins/presets remain compatible.
- Mapping, descriptions and historical-name policy: [STYLE_IDENTITY.md](docs/STYLE_IDENTITY.md).

## Historical entries

The release entries below retain their original names and scope; their Eonara
style labels map to the official identities above. Third-party labels do not change.

## 0.3.0-eonara

- Officially rebranded to **EONARA — The Art of Sound**.
- Generated unified Eonara visual identity: multi-resolution Windows `icon.ico` (`16`–`256 px`), `tray.png` + `tray-32x32.rgba`, NSIS installer `header.bmp` & `sidebar.bmp`, SVG wordmarks/marks, and GitHub hero/social preview banners.
- Added animated Eonara Splash Curtain (1.08 s non-blocking intro, inspectable with `?splash=1`, skipped in overlay/reduced-motion/fixture modes) and clickable **Eonara** top-left emblem opening the **About Eonara** modal.
- Updated tray controls (`Open Eonara`), overlay title (`Eonara Overlay`), `User-Agent` (`Eonara/0.3.0`), documentation, and `README.md` while keeping `app.lyricmotion.desktop` settings paths, local storage keys, and dynamic OKLab album shaders unchanged.

## 0.3.0

- Live progress uses the media session clock and duration. Lyric timing offsets affect cue selection. Imported rehearsal lyrics stay scoped to rehearsal.
- Ship uses measured word slabs and camera reframing. Fisheye deforms glyph geometry through a nonlinear lens. Visual variants use original contextual line drawings.
- Zen point layouts support keyboard entry, pointer positioning, rotation, presets and album-derived colours. Gallery and glass surfaces adapt to the palette.
- Refined default lyric weight and gallery spacing. The package includes Inter and Playfair Display SIL Open Font License notices.
- Added transport, gradient, contrast, motion geometry and offscreen fixture coverage. See [TEST_REPORT.md](docs/TEST_REPORT.md) for verification status and explicit boundaries.
