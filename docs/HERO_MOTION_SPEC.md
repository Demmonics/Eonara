# Portable Hero Motion Specification (`eonara-engine`)

Display identities follow [STYLE_IDENTITY.md](STYLE_IDENTITY.md). Equations,
stable IDs, source filenames and API symbols remain unchanged.

## Current licensed illustration extension (2026-11-28)

Normative addition: [ILLUSTRATION_LIBRARY.md](ILLUSTRATION_LIBRARY.md). Historical
procedural concept counts and three-mode descriptions below describe the earlier
core, not today's licensed asset inventory.

- Shared local asset/semantic registry: 1,107 conservatively deduplicated
  Noto-only non-symbol subjects, 2,216 catalog entries, 4,754 art variants.
  Eight foreground modes and independently selected ambient modes; original
  procedural art and legacy monochrome settings remain supported.
- Phrase-first library compounds attach at the final presentation token; source,
  estimated and presentation onsets retain their provenance. Async asset
  completion invalidates the latest frame only, never captures old track/token
  state. New-image fallback and cache readiness do not alter the lyric clock.
- Bounded decode (64 ready entries, four concurrent/twelve queued), per-scene
  Painter LRU (128 160px mipmapped icons), no per-frame decode or external CDN.
  Normalize imported monochrome strokes to white alpha before the unchanged
  shared icon shader. Asset modes may use a meaningful local fallback.
- Reverie: preserved minimal typography/rail; bilateral companions and
  bounded persistent faded silhouettes. Global lyric font inherited by default.
- Parallax Illustrated: bounded asymmetric focal registration/lateral reframe and
  shared panorama deformation across words, plates and illustrations.
  Parallax remains unchanged.
- Odyssey Illustrated (`ship-visual`, nineteenth style): illustrated wall uses the
  same absolute-time landing depth/angle/scale, velocity blur, impact, camera
  and history as its associated typography, not stationary emoji overlays.
  Odyssey runtime is unchanged (only helper exports are shared).
- Syntax Illustrated: expanded companions, unchanged approved glyphs, syntax
  colors, crimson caret and depth/defocus; the syntax color resolver retains
  the recovered vocabulary. Unrelated spatial decoration also retains its
  legacy lookup to prevent semantic-library spill.
- Ambient motifs hold through ordinary non-associated words for a bounded
  12s, crossfade on motif changes, and reset across >2600ms section gaps.
  Overlay/low-detail restrictions and reduced-motion stability remain.

**Scope:** Target-agnostic mathematical, GPU shader, and semantic specification for Eonara's overhauled Typography & Spatial hero scenes (**Odyssey**, **Parallax**, **Reverie**, **Parallax Illustrated**, **Syntax**, **Syntax Illustrated**, **Inkwell**, **Chronicle**, **Quill**, and **Celestial Orbit**), shared creative dials (**OKLCH grading**, **Optical Curvature**, **Motion Impact**, **Accent Intensity**, **Illustration Density & Mode**), and opt-in **`generated-asr`** provenance rules. Directly realized in the Windows TypeScript/WebGL renderer (`src/motion/`, `src/color/`) and structured for 1:1 porting into **Rust (`wgpu`/WGSL)**, **iOS (Metal)**, and **Android (Vulkan)**.
**Invariants Preserved:** All motion curves are deterministic pure functions of `timeMs`. Cold seeking, pausing, `reducedMotion` (`quiet = true`), short-gap bridge retention (`displayCue` ≤ 2600 ms), line-only entry cascades, bidi/RTL full-run fallbacks, and strict lyric provenance isolation remain identical across platforms.

---

## 1. Fundamental Motion Curves & Springs (`timeline.ts`, `choreography.ts`)

Let normalized progress be $u = \mathrm{clamp}\!\left(\frac{t - t_{\text{start}}}{d / \text{speed}}, 0, 1\right)$. When `quiet === true`, curves evaluate directly to settled target ($u = 1$, velocity $= 0$).

1. **Fast Optical Attack (`impulse`) & Bounded Recoil (`recoil`):**
   $$\mathrm{impulse}(u) = 1 - (1 - u)^4, \qquad \mathrm{spring}(u) = 1 - (1 - u)^3 \cos(5.2 u)$$
   $$\mathrm{recoil}(u, w) = \mathrm{mix}\!\left(1 - (1 - u)^3,\ \mathrm{spring}(u),\ \mathrm{clamp}(w, 0, 1)\right)$$

2. **Underdamped Step Overshoot with $C^2$ Quintic Settle Tail (`overshootImpulse`):**
   For damping ratio $\zeta \in [0.35, 0.98]$ (default $\zeta = 0.6901 \Rightarrow +5.00\%$ peak at $u \approx 0.45$; Odyssey uses $\zeta = 0.73 \Rightarrow +3.49\%$; snappy impact scales toward $\zeta = 0.62 \Rightarrow +8.35\%$):
   $$\sigma = \sqrt{1 - \zeta^2}, \qquad \omega_n = \frac{\pi}{0.45\,\sigma}, \qquad \omega_d = \omega_n \sigma$$
   $$r(u) = 1 - e^{-\zeta \omega_n u}\!\left(\cos(\omega_d u) + \frac{\zeta}{\sigma}\sin(\omega_d u)\right)$$
   $$\mathrm{overshootImpulse}(u, \zeta) = \begin{cases} 0 & u \le 0 \\ r(u) & 0 < u \le 0.78 \\ \mathrm{mix}\!\left(r(u),\, 1,\, \mathrm{smoother}\!\left(\frac{u - 0.78}{0.22}\right)\right) & 0.78 < u < 1 \\ 1 & u \ge 1 \end{cases}$$
   Exact analytic slope $\mathrm{overshootSlope}(u, \zeta)$ matches the piecewise derivative so Hermite handoffs stay smooth.

3. **Unconditionally $C^1$ Critically Damped Spring Chain (`evalSpringChain`):**
   Evaluates across interrupted cue/token targets in closed form without per-frame mutable state. Over $[t_k, \min(t, t_{k+1})]$ with $\Delta t = t_{\text{eval}} - t_k$, $d = \max(1, \text{durationMs}_k)$, and $\omega = 7.2 / d$:
   $$\Delta p = p_{\text{in}} - p_{\text{target}}, \qquad e = e^{-\omega \Delta t}$$
   $$p = p_{\text{target}} + e\!\left(\Delta p(1 + \omega \Delta t) + v_{\text{in}}\Delta t\right), \qquad v = e\!\left(v_{\text{in}}(1 - \omega \Delta t) - \omega^2 \Delta p\,\Delta t\right)$$
   Position and velocity remain strictly continuous across arbitrary interruption times and target reversals.

4. **Velocity-Matched Hermite Chain (`evalChannel`):**
   Entry tangent clamping $B = \frac{|p_{\text{target}} - p_{\text{curr}}|}{d}\cdot 3 + 2$ prevents extreme reversal overshoot on Hermite segments.

---

## 2. Anisotropic Panoramic Dome Projection (`heroGeometry.ts`, `painter.ts`)

Used by **Parallax** and **Parallax Illustrated** (`lensMode = 'dome'`, `uLens.w >= 1.5`) on shared **`48 × 16` subdivided unit meshes** (`PlaneGeometry(1, 1, 48, 16)`):

Given `LensField = [rx, ry, strength, originX, originY]` and constants `PANO_CX = 0.28`, `PANO_PINCH = 0.04`, `PANO_ARCH = -0.075`, `PANO_BOOST = 0.22`:
$$u = \frac{x - \text{originX}}{\max(1, \text{rx})}, \quad v = \frac{y - \text{originY}}{\max(1, \text{ry})}, \quad u_2 = u^2, \quad v_2 = \min(2, v^2)$$
$$x_{\text{cyl}} = u\!\left(1 + \frac{0.28}{1 + 0.55\,u_2} - 0.01\,v_2\right)$$
$$\mathrm{sgn}_y = \frac{v}{\sqrt{v_2 + 0.0064}}, \quad y_{\text{arc}} = v - 0.075\,\mathrm{sgn}_y \frac{u_2}{1 + 0.30\,u_2}(0.35 + 0.65\min(1, |v|))$$
$$d_{\text{mag}} = 1 + 0.22\,e^{-1.25(u^2 + v^2)}, \qquad s = \mathrm{clamp}(\text{strength}, 0, 1.25)$$
$$\begin{bmatrix} x' \\ y' \end{bmatrix} = \begin{bmatrix} \text{originX} + \mathrm{mix}(u,\, x_{\text{cyl}}\,d_{\text{mag}},\, s)\cdot \text{rx} \\ \text{originY} + \mathrm{mix}(v,\, y_{\text{arc}}\,d_{\text{mag}},\, s)\cdot \text{ry} \end{bmatrix}$$

**Verified Invariants:** Non-pinching card aspect ratio ($\text{botWidth} / \text{topWidth} \ge 0.96$), symmetric convex horizontal horizon arch, and strictly positive Jacobian ($\min \det J > 0.35$, preventing fold-over even at $150\%$ curvature). Forced flat ($s = 0$) when `reducedMotion === true`.

---

## 3. Shared Multi-Tap Motion Blur, Bokeh Softness & Creative Controls (`painter.ts`, `frame.ts`, `oklab.ts`)

### Responsive Shutter Dial & Velocity Streak
- User dial `motionBlur` ($m_b \in [0, 1]$, default $0.10$; forced $0$ on `reducedMotion`, `intensity === 0`, or `lowDetail`):
  $$\text{blurGain} = \begin{cases} 0 & m_b \le 0 \\ (0.38 + 1.07\, m_b) \cdot \mathrm{smooth}(m_b / 0.04) & m_b > 0 \end{cases}$$
- World-to-UV streak vector: $u_{\text{vel}} = [\mathrm{clamp}(\text{blurX} / \max(1, W_{\text{px}}), -0.45, 0.45),\ \mathrm{clamp}(\text{blurY} / \max(1, H_{\text{px}}), -0.45, 0.45)]$.
- Fragment sampling uses an **11-tap tent filter** on glyphs/icons ($|u_{\text{vel}}| > 0.0008$) and a **7-tap SDF filter** on rounded cards ($|u_{\text{vel}}| > 0.001$).

### Wide Gaussian Bokeh History Softness (`uSoftness`)
When `uSoftness > 0.01`, `glyphFragment` blends trilinear mip bias (`lodBias = clamp(uSoftness * 2.8, 0, 3.2)`) with an 8-tap cardinal/diagonal Gaussian ring (`off = uTexel * (uSoftness * 4.8)`), producing measured Sobel edge sharpness reductions of $\approx 56\%$ (age 1) and $\approx 91\%$ (age 2) without blurring out into background wash.

### User-Facing Creative Dials (`model.ts`, `frame.ts`)
- **`opticalCurvature`** ($0..1.5$, default `1.0`): scales panorama dome strength, 3D plane tilt, and spherical orbit spread; **strictly forced `0` when `reducedMotion === true`**.
- **`motionImpact`** ($0..1.5$, default `1.0`): scales overshoot amplitude, landing tilt (`wallBump`), capillary bleed energy, and head sway without altering authoritative cue timestamps.
- **`accentIntensity`** ($0..1.5$, default `1.0`): scales card backing glow (`uGlow`), sheen, Inkwell wet rim highlights, Celestial Orbit pill halos, and Syntax crimson caret glow.
- **`illustrationDensity`** ($0..1.5$, default `1.0`) & **`illustrationMode`** (`'monochrome' | 'duotone' | 'color-emoji'`, default `'duotone'`): controls pictogram quota (`<= round(2 * density)` clamped `0..3` per line) and monochrome mask vs procedural multi-color illustrated palette rendering.
- **Gamut-Safe OKLCH Grading (`gradeLinearOklch` in `oklab.ts` & WGSL/GLSL parity):**
  Before film grain synthesis (`opticalEmulsionGrain`), linear RGB passes through OKLab/OKLCH perceptual vibrance ($C$-weighted saturation boost $s + (v - 1)(1 - \min(1, C / 0.16))$), soft-knee $C_{\max}(L, h)$ hyperbolic tangent compression above threshold $0.65\,C_{\max}$ toward $0.98\,C_{\max}$, and parametric luminance highlight shoulder compression above `effLimit`, guaranteeing $0 \le R, G, B \le 1$ with zero clipped pixels even at `saturation = 1.5, vibrance = 1.5` while neutral defaults (`1.0`) act as exact identity on in-gamut pixels.

---

## 4. Scene Choreography Contracts

### A. Odyssey (`ship.ts`, `shipPose.ts`, `heroGeometry.ts`)
- `baseSize = min(em(76), h * 0.134)`, `step = baseSize * 0.92`, stagger `0.58`.
- **Editorial Scale Hierarchy ($\approx 2.55\times$):** Accented word `1.46 * baseSize`, lead word `1.42`, display words `1.36`, neutral words `0.96`, stopwords `0.57`.
- **Wall Arrival (`wallLanding`, `215 / speed` ms):** Uses `overshootImpulse(u, 0.73)` (`+3.49%`) scaled by `motionImpact` plus transient impact tilt peaks $\approx 0.114\text{ rad}$ ($6.5^\circ$, `-sin(u*pi) * exp(-2.4*u) * 0.215 * impact`) settling smoothly to `0`.
- **Camera Punch (`wallBump`, `180 / speed` ms):** Coupled Z/Y recoil and column cant (`rz = -0.038 - bump * 0.088`), synced with `evalShipRailSample` vertical streak blur (`<= baseSize * 0.62`).

### B. Parallax & Parallax Illustrated (`fisheye.ts`, `semanticDict.ts`, `icons.ts`)
- **Dome Field:** `space = min(em(116), h * 0.212)`, `slotPitch = space * 0.98`, `size = min(em(108), space * 0.94)`, `field = [min(w * 0.46, 3.85 * space), space * 1.42, strength, 0, f.y]`.
- **Zero-Overlap Turnover (`105 / speed` ms):** Retiring phrase immediately vacates center focal band (`[-0.65, +0.65]` pushed outward by `+1.10` / `-0.45` slots at frame `0`) while incoming lead word pops at center (`d = 0`).
- **Semantic Pictogram Engine (`165` Curated Concepts across 10 Categories):** Multilingual lemmatization (EN/ES/FR/DE/HI/JA/KO/AR preserving combining marks `\p{M}`) checked **after** 2-word bigram disambiguation rules (`"falling in love"` / `"blue hours"` / `"turn into gold"` / `"runs dry"` / `"silent night"`). Supports monochrome stencil icons, duotone tinting, and multi-stop `color-emoji` Canvas2D illustrations.

### C. Syntax & Syntax Illustrated (`typography.ts`, `text.ts`)
- **Deterministic Syntax Transform (`formatCodeCue`):** Rewrites lyric tokens through 4 cue-indexed templates (`const a = b(...)`, `a.b(c) => d`, `fn(arg).call(...)`, `obj.fn(...)`) while mapping every `Token` cleanly (`origin`, `startMs`, `endMs`) with compact wrapping fallback.
- **Single-Run Multi-Hue Rasterization (`TextAtlas.getColored`):** Renders colored syntax spans into a single GPU atlas run without splitting HarfBuzz/Canvas shaping or ligatures.
- **Bokeh Plane & Caret:** Tilted 3D plane (`ry = 0.21 * f.curvature` rad, zeroed in `reducedMotion`), wide Gaussian bokeh history (`softness = 0.58` age-1, `0.94` age-2), and glowing crimson block caret (`#ff2b3a`, width `clamp(0.58 * size, 12*u, 26*u)`, height `1.18 * size`, pulsing at `cos(dt * pi / 460)` when typing settles).

### D. Celestial Orbit (`orbit360.ts`)
- **Spherical Planetarium Layout (`orbitCuePose`):** `MAX_YAW_STEP = 34°`, `MAX_PITCH = 18°`, radial band `0.88..1.12 * eyeZ` (`eyeZ = h / (2 * tan(pi / 10))`).
- **Zero-Roll Quaternion Slerp (`orbitCameraQuaternion`):** Aligns camera `-Z` toward cue unit vector with world up `(0, 1, 0)` enforcing `right.y === 0` (`roll === 0.0°` continuously across `±180°` wrap).
- **Angular Depth Fog & Starfield (`orbitDepthFog`):** Off-axis exponential attenuation `exp(-(angle / 0.66)^2)` fades cues strictly `<= 0.12` beyond `60°`; accompanied by `180` deterministic Fibonacci-sphere stars and orbital horizon arcs (hidden cleanly when `overlay === true`).

### E. Inkwell (`distanceField.ts`, `ink.ts`, `painter.ts`, `text.ts`)
- **Exact $O(W \cdot H)$ Euclidean Signed Distance Transform (`computeSignedDistanceField`):** 2D separable Felzenszwalb-Huttenlocher parabolic lower envelope computed lazily per glyph `Run` with subpixel alpha zero-contour refinement (`byte = 128` at `sd = 0`, cached inside `TextAtlas` under shared `6M` pixel eviction budget).
- **Kubelka-Munk Wet Capillary Diffusion (`glyphFragment` `uInkParams.w > 0.5`):** Combines multi-octave paper fiber fBM noise with dynamic bleed radius and dark rim pigmentation (`exp(-68 * d_eff^2)`). Dense CJK/Devanagari/Arabic scripts clamp bleed scale cleanly by `0.42×`.

### F. Chronicle (`book.ts`, `heroGeometry.ts`, `painter.ts`)
- **Parametric Hardcover Codex Spread (`48 × 24` `sheetGeo`, isolated `bookSheets` pool):**
  $$z_{\text{spine}}(u) = -h_{\text{gutter}}\,e^{-14 u^2} + h_{\text{arch}}\sin(\pi |u|), \qquad u \in [-1, 1]$$
  Rendered with procedural 3-octave cotton paper tooth grain, leather cover + gold fillet borders, crimson silk bookmark ribbon, and desk tilt (`0.19 rad` scaled by `opticalCurvature`, `0` in `reducedMotion`).
- **Inextensible Conical Page Turn Curl (`bookCurlSample`, `0..520 / speed` ms):** Constant arc-length integration ($\theta_0 = p\pi + 0.16\sin(p\pi)v_{\text{signed}}$, bend $\beta = -0.68\sin(p\pi)$) yields zero-stretch double-sided turning sheets + cast spread shadow, mirrored cleanly for RTL cues. High-contrast charcoal/parchment studio palette transitions to smoked translucent vellum in `overlay` mode.

### G. Quill (`strokeFont.ts`, `handwriting.ts`, `painter.ts`)
- **Ordered Single-Stroke Latin Centerlines:** Self-authored cubic-Bézier splines (`A-Z`, `a-z`, `0-9`, punctuation, NFD combining marks) where primary stems precede accents/dots/crossbars (`'t'` stem before crossbar, `'i'`/`'j'` stem before dot). Zero rectangular clip-mask reveals on Latin words.
- **Arc-Length Time Scheduler (`buildWordStrokePlan`):** Stroke weight $\propto L_k^{0.72}$ separated by constant pen-lift gap $\tau_{\text{lift}} = 0.16 \cdot \overline{L_k^{0.72}}$ normalized to $[0, 1]$ per word reveal interval.
- **Broad-Nib Calligraphy Ribbon (`broadNibWidth`, $\phi_{\text{nib}} = 35^\circ$):**
  $$w = w_{\text{base}} \cdot \left(0.45 + 0.55\,|\sin(\theta - 35^\circ)|\right) \cdot \left(1 - 0.28\,\mathrm{clamp}(\kappa \cdot s, 0, 1)\right)$$
  Extruded along miter-clamped stroke normals (`dot >= 0.58`, `miter <= 1.65`) with adaptive edge feathering (`vFeatherStart`) inside `Painter.path`, paired with `0.15`-alpha curved pen-lift arcs and wet glowing nib tip beads. Arabic/Devanagari/CJK/Emoji fall back cleanly to intact `TextAtlas` runs with script-direction reveal (`uReveal = -(1 - sweep)` for RTL).

---

## 5. Opt-In Live Captioning Fallback Provenance (`captions.rs`, `liveCaptions.ts`)

1. **Strict Opt-In Default:** `settings.liveCaptions === false` by default; `shouldActivateLiveCaptions` returns `false` whenever `demo`, `rehearsal`, `!playing`, or any authentic/imported/estimated/instrumental result exists.
2. **DRM / Silence Guard (`detect_digital_silence`):** Audio buffers below `-75.0 dBFS` sustained `> 2500 ms` while playing immediately transition status to `'drm-silent'` (`Live audio capture unavailable (protected audio stream or muted output)`) and purge transient buffers.
3. **Anti-Hallucination Confidence Gate (`filter_caption_segment` / `acceptGeneratedSegment`):** Drops any segment failing `timingQuality === 'generated-asr'`, finite ascending bounds, `vadProb >= 0.35`, `avgLogprob >= -1.15`, `noSpeechProb <= 0.65`, and `compressionRatio <= 2.4`.
4. **Never Cached & Permanently Labeled:** `cache.ts` (`setCached`) explicitly rejects both `'estimated'` and `'generated-asr'`; UI renders bounded transient cues (`<= 6`) strictly stamped with a persistent translucent `pointer-events: none` badge (`Generated Captions · Local AI`) across both Studio and Desktop Overlay surfaces.
