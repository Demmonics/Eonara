# Offline cinematic cartography — portable specification

## Design overview

**Atlas** and map attachments render an original connected fictional coastal city,
generated deterministically from a compact vector plan once per `MotionScene`
and sampled by a shared Three.js surface. No external map APIs, remote tiles,
OpenStreetMap downloads, user coordinates, or third-party cartography assets are
used. The implementation uses **baked 2.5D roofs and shadows** rather than live
3D extrusions, with a perspective shader sampling the complete cartographic
plane.

## Geometry

See `src/motion/cartography.ts` for the canonical authored node arrays.
Rows and columns are non-uniformly spaced. Intersection `(c,r)` is
`(X[c]+23 sin(.62r)+8r, Y[r]+16 sin(.68c)-5c)`.
Street edges connect adjacent intersections. Parcel coordinates are bilinear
interpolation of four surrounding intersections with street setbacks.
Roof heights depend deterministically on parcel seed and land-use region;
parks replace parcels, not roads. Coastal promenade, ferry piers, crosswalks,
rooftop plant and fictional street/district labels establish scale.
The close-up refinement adds notched/L-shaped courtyards, a glass-bay station
concourse, a civic rotunda, low-rise warehouse roofs, park ponds and taller
non-uniform centre buildings. Planned route strokes are deliberately subordinate
to the traveled blue route rather than obscuring the street hierarchy.

The 22 route vertices are **existing street intersections**, consecutive
vertices connected by an existing edge. Cumulative Euclidean edge lengths
`L[i]` define the route. For normalized progress `p`, locate the segment
containing `p L[last]` and linearly interpolate on that edge. Do not spline
across corners into buildings.

## Absolute-time choreography

- For a word-timed cue with `n` source tokens, find the most recent onset `i`.
  `q=(i+smoothstep((t-start[i])/(nextOnsetOrEnd-start[i])))/n`, clamped.
  Before the first onset `q=0`; after the last token end `q=1`.
- For a line-only cue, `q=smoothstep((t-lineStart)/(lineEnd-lineStart))`.
  This is route choreography, **not fabricated word timing**.
- Standalone journey `p=(cueIndex+q)/cueCount`. Attachments use `p=q`.
  Short inter-cue gaps hold the completed segment. Animation speed does not
  change the route clock. Direct seek, forward playback and reverse seek sample
  the same equations, without accumulated simulation.
- Camera focus blends route points at `p` and `min(1,p+.045)` with weights
  `.72/.28`, then clamps within the authored city's useful framing region.
  Standalone span `880+45 cos(2πp)`, yaw `-.16+.07 sin(2πp)`, pitch `.76`.
  Attachment overview is fixed at `(540,395)`, span `1120`, pitch `.90`.
- Rotate world displacement by yaw to `(rx,ry)`. Projection in map-local pixels:
  `(rx,-pitch*ry)/(1+.00065ry) * width/span`.
  Inverse shader projection samples the cached city texture. Route, position,
  destination and rings use the exact same forward transform.
- Two caption rows are reserved in standalone framing, including on short
  cues, so wrapping cannot resize the cartographic viewport.
- Thread envelopes use measured full-line width, reserved paginated row count,
  map height and subtitle/padding. Existing grouping, tail transfer, rotated
  clearance and bottom-edge-based retained-history mask remain.
- Stack arrival `E(u)=1-(1-u)^3` over `235/speed` ms. Blur uses its analytic
  displacement derivative `v=3D(1-u)^2/(235/speed)`, a 14 ms shutter and glyph
  height normalization. Blur follows the rotated card's local vertical axis.
  The map samples its cached atlas along that direction; glyph/card shaders
  retain the existing directional approximation.
- Reduced motion removes camera pan/yaw/zoom, entry rotation/lift/blur and pulse
  cycling. Position and lyrics may still update at their authoritative times.
  Future words are not revealed merely because reduced motion is enabled.

## Continuity policy

`findCue` remains the authoritative source-interval selector. `displayCue` is a
separate presentation selector: when no cue is active, retain the previous cue
only if a known next onset is at most **1500 ms after its source end**.
No source timestamps are modified, no future cue is selected and expired tokens
are not active. The retained scene opacity eases from 1 to `.72` over 260 ms.
Longer rests, pre-roll, final tail and empty/replaced timelines clear normally.
There is no explicit instrumental annotation in the renderer's LyricLine
contract: sub-1500-ms intentional rests cannot be distinguished from provider
gaps. The threshold is deliberately bounded, not an indefinite last-line hold.

Evidence for the defect: the old shared `MotionScene.sample()` began by clearing
its primitive pools, called strict `findCue`, then returned false between source
intervals. The untouched demo baseline reproduces a completely empty scene
around 3000 ms across both reviewed styles. This proves a shared presentation
defect for ordinary gaps, **not** the exact provider payload in the user's
Spotify session, which was not accessed or recorded.

## Resource and licensing boundaries

One 2304×1728 RGBA city atlas per scene owner (~15.2 MiB uncompressed, no mipmaps),
generated once; one pooled quad/material per visible map. No per-frame canvas
painting, texture upload, network, GPU readback or extra render target.
Scene disposal releases textures/materials. CPU source adds only a few KB
compressed, not a dataset. Glyph atlas and existing visibility-aware scheduling
remain in place. Native GPU frame pacing and power usage still need physical
qualification; deterministic capture rate is not measured playback FPS.

Android can port the topology/parcel bake into Canvas and the single-surface
shader into its graphics backend; the equations do not depend on Three.js.
No Android files were changed.
