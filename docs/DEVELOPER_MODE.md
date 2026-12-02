# Eonara Developer Mode

Developer Mode is an opt-in Motion Inspector bundled lazily with Eonara (`Aesthetics → Colours & advanced → Developer Mode · Motion Inspector`). It is off by default and strictly disabled in the transparent native desktop overlay.

## Open and use

- Run `npm.cmd run dev` and open the Vite loopback URL (default `http://127.0.0.1:1420/`).
- Optional fixed authored Syntax preview URL query:
  `/?fixture=demo&style=codestyle&time=150`.

In **Aesthetics → Colours & advanced**, explicitly enable **Developer Mode ·
Motion Inspector**. It is off by default. The inspector follows the selected
animation. Scroll its panel for parameter groups and presets; open **Preview &
timeline** for transport controls. **Disable** removes the inspector, restores
the canvas zoom and ignores all stored motion overrides.

The same production `MotionScene` and existing WebGL renderer draw the preview.
There is no second inspector renderer, simulation or permanent graphics context.
Factory/current comparison switches parameters in that same renderer.

### Preview transport

- **Live / follow source** reads the application's current Demo, rehearsal or
  native source time and lyrics. It does not invent a Live source.
- **Demo · independent clock** uses the existing authored demo content.
- **Fixed source inspection** samples current source lyrics at an independent
  timestamp. Scrubbing, pause, frame stepping and 1×/½×/¼× playback never call
  player controls, change lyric source timestamps, or modify `PlaybackClock`.
- Frame stepping is a **1/60-second sampling interval**, not a claim about the
  variable-rate supplied reference recording.
- **Freeze Syntax camera** reconstructs the approved inverse camera at a fixed
  media time while entry animation continues. Other styles do not display an
  unsupported freeze control.
- Zoom magnifies the existing canvas with CSS; disabling restores its original
  transform. It is an inspection aid, not a new saved camera path.

Independent preview playback is transient and never persisted. The main source
clock continues independently. Overrides affect the main preview only, not
gallery thumbnails or the transparent native overlay.

## Supported parameters

Syntax and Syntax Illustrated have the detailed adapter:

- Approved A/B/C camera controls, static XYZ offsets and pitch/yaw/roll,
  real camera field of view, forward/lateral travel, perspective, tracking,
  history depth, camera damping and turnover.
- Independent Soft/Fluid/Expressive character presets: initial/final scale,
  duration, initial opacity, blur, XY displacement, overshoot, damping, stagger
  and easing. Damping is shown only for the damped-settle easing.
- Whole-run font family/weight, scale, line spacing, alignment and history
  opacity. The default remains the approved monospaced face and syntax palette.
- Existing motion blur, curvature and highlight treatment.
- Syntax Illustrated's existing illustration scale, opacity, position and
  density controls. Illustrations retain semantic ownership and the shared
  camera/history plane.

Parallax additionally exposes its original **eleven** optical controls and
Restrained / Strong cinematic / Asymmetric presets. The inspector reads
`src/motion/parallaxConfig.ts`. These `parallax.*` controls are restricted
to stable ID `fisheye`, not Parallax Illustrated.

Echoes exposes all **49** controls from `echoesControlSpecs`: 43 numeric,
four choices, one boolean and one text value. Production factory defaults are
Rapid Alternating, contextual maps and Expressive motion. Natural/Fluid/Expressive
profile selection applies the existing numeric preset transactionally while
retaining independent pattern/map/header/outline modes. Imported JSON retains
its explicit numeric values. Header text is limited to 32 characters; values are
rendered as text, not HTML. Local-time headers are intentionally wall-clock
dependent; playback/custom headers support deterministic inspection.

The 14 added numeric controls are bubble peak scale, growth time, damping,
side/vertical displacement; word peak scale, initial opacity, sharpening and
growth easing; incoming/history blur gains and velocity sensitivity; outline
stroke and fade easing. Existing entry duration is the total time to settle,
so growth and total settling time can be tuned separately without duplicate IDs.
Existing word start scale/reveal/drop/softness, overall blur and outline
duration/expansion/opacity/intensity/enabled controls remain connected.
Outline duration now accepts 180–1000 ms, including 250/500/850 ms candidates.
Initial scale bounds now allow .15 for bubbles and .20 for words.
Legacy explicit values remain valid; missing new values inherit the selected
profile. There is no new global settings store or second renderer.

Other styles expose only explicitly mapped existing controls. All have
their existing scale/intensity options; optical and illustration controls appear
only in styles that consume them. No other choreography implementation changed.
Existing ambient silhouette controls appear only in supported illustrated styles;
Syntax Illustrated does not acquire a disconnected ambient slider.

There are deliberately **no fake letter-spacing, exit-duration, spring-stiffness,
illustration-depth/strength, graph, Bézier or keyframe controls**. Those are not
implemented contracts. Complex-script/ligature text retains intact prefix
shaping rather than independent glyph segmentation; its conservative whole-run
entry fallback is less granular than the Latin cell animation.

Reduced motion retains synchronized reveal and removes camera travel/rotation
and directional motion blur. Static font/size preferences can still be tuned.

## Presets and validation

Tuning is stored per stable animation ID under **`eonara.developer.motion.v1`**,
separately from `lyricmotion.settings.v1`, existing palette presets and factory
configuration objects. Only the opt-in boolean is added to normal settings.
Syntax edits cannot spill into Syntax Illustrated, Parallax or another style.

Save new, duplicate, rename and delete apply only to custom presets. Restore
factory clears the current animation's override map without deleting custom
presets or changing normal app settings. Factory comparison means factory
motion **at the current normal app settings**: it does not reset a user's
global size, palette or other preferences.

Copy/export contains only motion values:

```json
{
  "format": "eonara-motion",
  "version": 1,
  "styleId": "codestyle",
  "name": "My motion",
  "values": {
    "entry.initialScale": 0.8,
    "entry.duration": 220,
    "entry.easing": "spring"
  }
}
```

Imports must match the selected animation and schema version, be under 128 KB,
contain only supported IDs and valid value types/choices. Finite numeric values
are bounded by registered limits. Names are bounded; the UI inserts custom names
as text. Unknown styles/parameters, malformed JSON and incompatible versions are
rejected before changing tuning. Corrupt stored data is not overwritten on load;
storage failures show a warning while in-window tuning continues.
Existing version-one numeric/choice presets remain valid; new boolean/text
parameters extend that same bounded schema, not a competing store or version.

## Extension contract

- `src/developer/registry.ts`: typed descriptors carry stable ID, label,
  description, default, bounds, step, unit, supported styles, validation,
  read and apply adapters. `currentParameters()` supplies resolved current
  values; `applyParameters()` returns the original options when overrides are
  empty. One generic UI consumes all descriptors.
- `store.ts`: separate versioned override/custom-preset document and portable
  import/export validation. Factory definitions are never edited.
- `inspector.ts`: optional UI and transient source-independent transport,
  using the host's existing frame scheduler, not its own RAF.
- `main.ts`: lazy import/teardown and the main-preview-only adapter boundary.
  No editor module/store/context is created when disabled; overlays are gated
  out even if the opt-in flag arrives through normal settings synchronization.

Future curves, graphs, keyframes and paths should add typed, bounded data and
versioned migration at this boundary, then a real renderer adapter and a generic
control. Do not accept arbitrary executable easing code or load remote assets
through presets. Asset import and After Effects packages need separate,
validated formats and user authorization. None are claimed implemented here.

## Verification

Run unit tests and production builds via `npm.cmd test` and `npm.cmd run build`.
When Developer Mode is disabled, zero inspector modules or override stores are
loaded into memory and zero extra WebGL contexts are created.
