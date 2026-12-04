# Memory optimization report — work in progress

Branch: `optimization/eonara-memory`, isolated worktree `.worktrees/memory-optimization`.
Baseline runtime: `3d833a76ab989f36d087528d49f21b763d029ef5`.
Qualification checkpoint: `38a4cb2`. Baseline source, executables and running soak preserved.

## Measurement obtained

Passive snapshot of the existing native RC, without CDP, GC, trim, launch or window manipulation:
`python tests/memory_snapshot.py --pid <RC PID> --out <new JSON path>`.
Raw evidence: `../memory-baseline-passive.json` (repository root).
This is an uncontrolled instantaneous sample during another operator's soak;
it cannot establish a mode baseline, growth rate or an optimization saving.

| Owner | Private commit MiB | Private working set MiB |
|---|---:|---:|
| Rust host | 11.21 | 8.21 |
| Browser | 40.60 | 30.96 |
| GPU process CPU allocations | 261.20 | 227.66 |
| Renderer 1 | 99.94 | 84.29 |
| Renderer 2 | 69.73 | 58.95 |
| Crash handler + utilities | 22.95 | 11.56 |
| Total | 505.63 | 421.62 |

Windows private bytes and pagefile/commit counters both total 530,186,240 bytes;
these are overlapping counters, not additive. Private resident total is
442,097,664 bytes. Shared working sets are deliberately not summed. GPU-process
private memory is CPU-side commit and is NOT GPU device/shared memory usage.
Renderer identity (main/overlay) requires native/CDP mapping before attribution.

Prior qualified profile: 493.6–533.2 MiB private, 167.04 MiB GPU shared, zero
dedicated, Atmospheric GPU p95 18.813 ms. Those are historical measurements,
not contemporaneous values from the passive snapshot. No GPU saving claimed.

## Implemented candidate changes

1. Gallery: existing viewport filtering, single shared scene and full-DPR canvas
   copies retained. Dispose scene, atlas, pooled materials/geometries, renderer
   and context after 30 seconds with no visible cards or a hidden main window.
   Keep static canvas thumbnails. Recreate lazily at existing resolution and
   existing color grading on demand. No choreography or shader changes.
2. Illustrations: existing lazy loader, 64-entry limit, four concurrent decodes
   and bounded queue retained; add independent 64 MiB estimated RGBA decoded
   byte budget with LRU eviction. Budget accommodates the largest accepted
   single 4096-square image and prevents repeated eviction/reload of a single
   oversized image. Actual browser SVG/image backing may differ from this
   conservative pixel accounting. All 4,754 bundled variants remain available.
3. Instrumentation: passive per-process private/commit/private-resident snapshot;
   future soak samples also report private resident and commit independently.
   Running soak source and process are untouched.

Savings per optimization: **not yet measured**. No before/after or target claim.

## Validation completed

- Full unit suite: 246/246 tests, 39 suites, two workers passed (8.81 seconds).
- TypeScript `tsc --noEmit` passed.
- Illustration registry suite: 7/7 passed, one worker, including independent
  byte-budget eviction with 2048-square decoded-image mocks.
- Python syntax checks passed for snapshot and updated soak instrumentation.
- `git diff --check` passed.
- No native build, visual capture or optimized native run performed while the
  uninterrupted baseline soak was active. Existing assets/presets/fixes retained.

## Remaining qualification and implementation

The assignment is incomplete. No release candidate is justified yet.

- After the active soak finishes, run full unit/build checks sequentially with
  bounded workers; obtain matched gallery pixels before/after idle disposal,
  reopening, scroll and tray restore. Validate Liquid Orbit context restoration.
- Build an isolated empty-content Tauri control with identical WebView/runtime,
  window settings, security, profile options and measured WebView count. Practical
  framework floor remains unknown; do not substitute Edge browser measurements.
- Inspect renderer heaps/retainers, DOM, decoded art and lyric caches, geometry,
  glyph and framebuffer bytes. Current texture counts are not byte attribution.
- Native overlay is currently eagerly built in `overlay::initialize`; investigate
  lazy creation preserving state/configuration/input safety, error recovery and
  all fullscreen/single-instance tests before changing it.
- Microsoft documents shared environments, inactive low memory targets and
  TrySuspend/Resume. Verify installed Rust COM bindings/runtime support and
  resume ordering before implementing. No security/process-isolation flags,
  application restart or periodic GC changes are proposed.
- Establish the same 13-mode benchmark matrix from the assignment on both
  immutable runtime and candidate: startup, idle, playback, gallery open/closed,
  fullscreen, overlay, Developer Mode, art changes, all styles/backgrounds,
  five-minute tray, restore and extended native soak. Record CPU/GPU timings,
  private commit/resident, GPU shared/dedicated and resume latency separately.
- Atmospheric GPU p95 investigation, style-specific cache eviction and precise
  GPU allocation audit remain open. No global resolution or effect reduction.
- Hydrogen owns Astralis/Echoes independently; this branch does not change either
  choreography module. No direct agent communication channel was available;
  lifecycle changes are confined to integration gallery ownership.

Reference: [Microsoft WebView2 performance guidance](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/performance).
