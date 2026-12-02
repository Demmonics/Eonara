# EONARA — The Art of Sound

## Official animation identities

Display names changed; the animation implementations did not. The portable,
versioned [identity manifest](../public/style-identity.json) is verified against
the runtime registry by `src/styleIdentity.test.ts`.

| Official name | Previous Eonara name | Stable ID | Existing category | Artistic description |
|---|---|---|---|---|
| Odyssey | Ship | `ship` | Typography | Words surge through a cinematic corridor of depth and motion. |
| Parallax | Fisheye | `fisheye` | Typography | Lyrics unfold through a shifting optical perspective. |
| Reverie | Visual | `visual` | Typography | An intimate composition of typography and meaningful imagery. |
| Parallax Illustrated | Fisheye Visual | `fisheye-visual` | Typography | Semantic illustrations emerge within a sculpted optical landscape. |
| Odyssey Illustrated | Ship Visual | `ship-visual` | Typography | Expressive illustrations accompany powerful kinetic typography. |
| Syntax | Codestyle | `codestyle` | Typography | Lyrics emerge through the expressive rhythm of code. |
| Syntax Illustrated | Codestyle Visual | `codestyle-visual` | Typography | Computational typography meets visual storytelling. |
| Inkwell | Ink | `ink` | Typography | Typography emerges through the organic diffusion of ink. |
| Chronicle | Book Writing | `book-writing` | Typography | Lyrics unfold across the turning pages of a living book. |
| Quill | Handwriting Pen | `handwriting-pen` | Typography | Words are written through expressive calligraphic motion. |
| Arbor | Branches | `branches` | Spatial | Words grow through organically connected branches. |
| Arachne | Web | `web` | Spatial | Lyrics are woven into an intricate living network of silk. |
| Arachnophobia | Traumatizing Spider | `traumatizing-spider` | Spatial | A haunting encounter with an unsettling eight-legged weaver. |
| Astralis | Constellation | `constellation` | Spatial | Words illuminate stars and reveal celestial formations. |
| Celestial Orbit | Orbit 360° | `orbit-360` | Spatial | Typography surrounds the viewer in an immersive orbital composition. |
| Echoes | Message Thread | `message-thread` | Interface | Lyrics unfold through a sequence of conversations. |
| Ledger | Payments | `payments` | Interface | Words take shape through an elegantly structured transaction interface. |
| Atlas | Map Journey | `map-journey` | Spatial | A cinematic journey through evolving worlds. |
| Pulse | Notifications | `notifications` | Interface | Lyrics arrive through layered, expressive notification compositions. |

## Compatibility contract

- Never serialize display names in place of IDs. No ID, registry ordering,
  category, fixture ID, routing key, source filename or renderer function is renamed.
- Existing `activeStyle`, pins/favorites, `visualFont`, `constellationMode`,
  `paymentVariant`, `notificationVariant`, imported presets and per-style settings
  retain their meanings and storage locations. Loading an existing ID shows its
  official name automatically; there is no destructive settings migration.
- Existing descriptive user-assigned preset names are user content, not strings to
  rewrite. No user files or persisted labels are scanned or modified.
- Gallery, hero metadata, accessibility/selection labels and style pickers derive
  from registry names. Native tray actions are generic; they contain no old style
  names requiring an independent Rust mapping.
- Asset licenses, semantic words such as “ink,” Web APIs, browser Notifications,
  Visual Studio, filenames, original captured media and third-party labels are
  not animation names to replace.

## Documentation and historical terminology

Current-facing descriptions use official identities. Research, release reports,
original plans and dated task/progress logs retain their original terminology
under explicit historical notices. Read Eonara “Fisheye” as Parallax in such a
record; Verci's Fisheye remains Verci's Fisheye. The same distinction applies to
other shared former labels. Filenames in commands and links stay unchanged.

`scripts/audit_style_identity.py` classifies remaining references as stable
internal identifiers, compatibility aliases, historical evidence or third-party/
technical references, and fails on unresolved user-facing source labels.
The migration is an independent artistic identity, **not trademark clearance**.
