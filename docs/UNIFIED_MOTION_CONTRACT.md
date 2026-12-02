# Unified cinematic motion contract

Current display names follow [STYLE_IDENTITY.md](STYLE_IDENTITY.md).
The original integration equations and legacy API symbols below remain stable.

Windows integration of `d6d6927` and `913048a`, common baseline `a34030b`.
This is an independent Eonara implementation, not recovered vendor equations
or a visual-parity claim. No mobile/macOS repositories were changed.

## Shared conventions

- Absolute source milliseconds; scene pixels, origin at stage center, positive
  world y upward. Preview framing offsets are not lyric clock offsets.
- Normalize event age by duration/speed. Never integrate animation state between
  frames: cold seek and replay reconstruct the same seeded geometry and pose.
- Linguistic units are independent of genuine, estimated and line presentation
  timing. No future word ink. Partial genuine timestamps survive unchanged.
  Plain lyrics remain untimed. The known-gap retention bound is **2600 ms**;
  this supersedes the older 1500 ms cartography documents.
- Reduced motion/zero intensity remove camera dynamics and velocity blur.
  Low detail also disables hero blur and ambient motif silhouettes.
- Existing UI Aesthetics Motion blur `0..100` is passed by `main.ts` as `0..1`;
  default `.10`. This is a connected control, not merely an internal option.
  Legacy thread/map shutter approximations remain independently authored.

## Hero equations and rendering

Use [HERO_MOTION_SPEC.md](HERO_MOTION_SPEC.md) for impulse, recoil, rail, two-tier
Parallax, dome and semantic icon equations. Corrections are normative:

- `impulse(u)=1-(1-u)^4` has nonzero initial right slope; not globally C1.
- Recoil weights `.26/.28/.36` do **not** overshoot unity; do not describe them
  as measured 3% overshoot. Hermite interruptions match velocity only when the
  safety tangent clamp does not activate.
- Dome: normalized elliptical coordinates multiplied by
  `(1+1.12*r²)^(-.44)`, mixed with identity by strength. Glyphs, cards and icons
  share the same field/origin and 36×12 subdivisions.
- Directional blur: 11-tap glyph/icon texture tent, 7-tap card SDF tent;
  per-axis UV velocity clamp ±.45, no temporal accumulation/readback.
- Card extra uniform is **vec3**: tail, legacy softness, star-glint flag.
  All SDF shapes (rounded box, crescent tail, four-point glint) evaluate at each
  shifted kernel coordinate. Do not restore the pre-integration vec2.
- Semantic icons are 19 original filled/cutout vector families, multilingual
  NFC lookup; cached per scene as 128×128 RGBA textures, not copied symbols.

## Spatial and interface personalities

- Astralis: `formations.ts` selects three seeded returning silhouettes,
  rotation/flip and bounded separation. Labels use bounded pages; points remain
  stationary, previous formations retire rather than orbit.
  Glint SDF is `(sqrt(abs(2u-1).x)+sqrt(abs(2u-1).y)-1)*min(W,H)*.35`.
- Arachne: preserve asymmetric radial topology/cross-links and fixed registration.
  Local live-strand bow is `exp(-age/80)*sin(age/31)*9*unit*motion`,
  alternating sign. Do not apply Odyssey's rail or swing the whole net.
- Echoes: `cardImpulse` uses `1-(1+ωt)exp(-ωt)`, `ω=.0353/ms`,
  analytic velocity `ω²t exp(-ωt)*speed`, settled after 320 scaled ms.
  Tilt return is `exp(-t/84)*cos(t/95)` (cut at 420 ms); rim decays over 400 ms.
  History displacement conserves measured full-card envelope + inter-card gap.
  Rotation clearance and bottom-edge clipping preserve retiring map captions.
  Width birth keeps the outer edge, revealed-content minimum and measured wraps.
- Atlas: retain source-onset route progress, connected street-edge
  interpolation, deterministic camera and event-owned radar/beacons. Attachment
  events retain their own cue origin. See [CARTOGRAPHY_SPEC.md](CARTOGRAPHY_SPEC.md)
  for authored city and inverse/forward camera equations; its old cubic-out
  thread envelope and 1500 ms gap notes are superseded here.

Hydrogen's fast-displacement findings support the existing event/velocity
primitives but do not establish one universal curve. Existing reference review
shows slower history than primary card lift. This release preserves both lanes
without speculative global retuning: relative scale, history settling, entry
impact, map material and hub silhouette remain artistic review items.

## Backend ownership and porting

Windows currently uses Rust/Tauri host + WebView2/Three.js WebGL, Canvas-shaped
run textures and original cached city atlas (baked 2.5D, not live extrusions).
A future shared Rust/wgpu implementation must port the equations, coordinate
conventions and timing provenance, not wrap a separate clock per platform.
WGSL/Metal must preserve shader color/alpha semantics and shared optical origin;
shape complete multilingual runs using platform-appropriate shaping.

Painter owns pooled materials, shared quad/tessellated geometry and cached icon/
city textures. It releases each shared geometry once, releases cached textures,
and does not dispose externally owned glyph-atlas textures. Hidden pooled icons
clear texture bindings; seek does not reallocate a new icon texture per frame.
Avoid per-frame canvas rasterization, GPU readback or full-scene blur.
Bound capture jobs serially. Native compositor pacing/CPU/GPU/long-soak results
must be reported separately from deterministic offline capture rates.
