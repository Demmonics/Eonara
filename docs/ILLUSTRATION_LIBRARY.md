# Licensed semantic illustration library

Official animation identities follow [STYLE_IDENTITY.md](STYLE_IDENTITY.md). All bundled artwork packs preserve their original upstream licenses cleanly alongside Eonara's dual source license.

## Preparation

```powershell
python scripts/prepare_illustrations.py --samples
python scripts/prepare_illustrations.py
python scripts/prepare_illustrations.py --offline
```

Pins/selection: `scripts/illustration_sources.json`. Full per-asset attribution,
hashes, dimensions, original source, pinned revisions and modifications:
`public/illustrations/manifest.json`. Metadata-only runtime indexes:
`src/illustrations/{catalog,assets}.json`. Actual license texts ship under
`public/illustrations/licenses/`. The fetch cache is ignored; no full clones.

- Noto **SVG artwork is Apache-2.0**, explicitly licensed in its artwork directory.
  Root OFL covers fonts; no font files are imported.
- Microsoft Fluent 3D PNG artwork is **MIT**. Selected PNGs are resized to at
  most 192×192, converted to WebP and stripped of metadata, recorded per asset.
- Phosphor SVG artwork is **MIT**; outline/fill/duotone share concept IDs.
- Nicole Tang / oreo-design static doodle-icons artwork is **MIT**.
- Unicode CLDR annotations are **Unicode-3.0**.
- Iconify is the pinned SVG normalization/distribution source, not an umbrella
  artwork license. The exact distribution revision is distinguished from the
  upstream revision at which collection licensing was verified.

Actual sample artwork was rendered and inspected before extraction: expressive
Noto faces/animals/objects, Fluent 3D sun/church/glove/guitar, Phosphor variants
and static doodles. Selection excludes flags, skin/gender and most UI/weight
variants rather than counting every upstream file as a new concept.

Other requested sources were inspected, not bundled: Maria Letta's expressive
doodles are **CC-BY-SA-4.0 content** (explicit README grant); Game Icons requires
contributor-level **CC-BY-3.0/CC0** attribution; Duma and Tabler are MIT alternatives;
Khushmeen's artist site states CC0 but its unversioned download is not a pinned
source. Source-manifest decisions explain why we prefer the selected collections.

The sanitizer fails closed on scripts, handlers, foreign content, external
references, stylesheets, DTD/entities and unsupported SVG tags/attributes.
Only passive geometry/paint and local-fragment gradients/masks are accepted.
No runtime CDN or external resource is needed.

Collection folders are modular. Fluent 3D is a bounded 180-image core, not the
full upstream pack. Future optional packs can follow the manifest contract
without adding renderer implementations.

## Coverage, not quota inflation

`public/illustrations/summary.json` and `coverage.json` distinguish:

- **1,107 conservative Noto-only subject groups**, excluding symbols/flags and
  collapsing color/book/clock/moon/mailbox/directional/gender variants.
  Phosphor supplements and original procedural concepts do not count toward
  the 1,000-subject requirement.
- 2,216 searchable catalog entries; 4,754 artwork variants:
  1,365 Noto, 3,100 Phosphor, 180 Fluent 3D, 109 static doodles.
- 41,534 language-tagged alias entries, 26,833 unique normalized alias strings.
- Artwork alone: 8,028,037 bytes; sum of separately gzipped assets:
  4,241,216 bytes. This is not a native installer-size measurement.

Curated/CLDR metadata lookup is local, phrase-first and multilingual. Exact
English object names outrank incidental foreign-language keywords (“pie” is
not Spanish “foot”); “fly away” retains the flight context. This finite resolver
does not claim general language understanding or perfect cross-language polysemy.
Longer library phrases attach to their final presentation token. Specialist
chalk/wire drawings are retained instead of substituting a pencil or plug.

Modes fall back deterministically when a collection has no matching variant;
not every subject has all eight art variants. Original Procedural uses the
existing drawings where available, with meaningful local artwork fallback for
new subjects rather than an unrelated placeholder. Legacy monochrome settings
remain accepted. Foreground and ambient modes are independent.

## Resource and timing contract

Only six current/upcoming subjects are prefetched, at most four loads at once
and twelve queued. CPU image cache: 64 decoded entries. Existing Painter LRU:
128 GPU icon textures per scene (160px, mipmapped; ~16.67 MiB upper bound).
Main preview and gallery use separate bounded painters; the gallery still uses
one shared thumbnail scene, not 19 renderers. Overlay is independently bounded.
No per-frame image decoding, runtime CDN or uncontrolled animation clock.

Asset completion only invalidates the current view: it never retains a Frame,
draws an old token, or mutates track state. Paused views redraw at their current
media time. Fixed fallback art is used while a file is unavailable. Fixture
capture awaits `waitIllustrations()` to avoid confusing asset readiness with
choreography determinism.

Ambient motifs retain through ordinary non-associated words (bounded 12s),
crossfade on semantic events and reset beyond the existing 2600ms known-gap
boundary. Overlay and low-detail ambient restrictions remain for desktop safety.
Foreground controls never move typography; whole-run/bidi shaping policy and
authoritative source/estimated/presentation timing remain inherited.

If an optional image fails to load, the next compatible local variant is tried.
New subjects without original procedural artwork stay text-only while loading
or if every compatible asset is unavailable; they never draw a generic star.

Reverie's minimal rail and typography are retained. Parallax Illustrated
adds bounded lateral composition using the same panorama field for
words/plates/art; Parallax is unaffected. Odyssey Illustrated art shares word-plane
depth, landing, growth, impact, velocity blur and history. Syntax Illustrated keeps
approved glyph/syntax/cursor/defocus behavior; its syntax color dictionary is
frozen to the previous vocabulary. Spatial decoration also retains its previous
vocabulary, avoiding semantic-library spill into unrelated styles.

## Local verification

From the repository root (after `npm.cmd ci`):

```powershell
npm.cmd test
npm.cmd run build
python -m unittest tests/test_illustration_pipeline.py
npm.cmd exec vite -- preview --host 127.0.0.1 --port 1466 --strictPort
```

Open `http://127.0.0.1:1466/illustration-review.html` to inspect rendered fixture previews across illustrated styles, artwork modes, ambient placement, pause/seek, and reduced motion.
