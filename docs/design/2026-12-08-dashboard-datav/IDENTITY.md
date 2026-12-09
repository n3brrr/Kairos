# Visual identity: pointillist (proposal, 2026-12-08)

The style of a reference picture the owner shared (a dark data wall drawn with dots), applied to the [2026-12-04 dashboard](../2026-12-04-dashboard/dashboard.html). Layout, blocks, wording and sample data are that mock's; only the identity changes. [`dashboard.html`](dashboard.html) shows it. **A proposal: nothing here is approved or built in the app.**

## Principles

1. **The dot is the unit.** Grid, rules, figures, markers and texture are all made of dots.
2. **Monochrome first.** Color only signals: amber waits for the owner, red is urgent, green is working or done.
3. **Flat and square.** No glass, large radii or shadows; panels have a dot on each corner.
4. **Calm text.** Dots decorate edges and carry counts; body text stays solid and readable.

## Tokens

| Token | Value |
|---|---|
| Ground, panel | `#0c0c0d`, `#101012` |
| Text, soft, faint | `#f5f5f5`, `#c4c4c8`, `#8b8b92` |
| Amber, red, green | `#f2a83b`, `#ff6f82`, `#3fb574` |
| Primary action | Solid white, dark text (replaces the blue accent) |
| Radius | 2 px; circles only for dots, avatars and counts |
| Type | Bahnschrift for titles; Inter and JetBrains Mono unchanged |

## Dot components

| Where | Treatment |
|---|---|
| Page | 20 px dot grid |
| Title | Particle ribbon; decoration only, still under reduced motion |
| Brand mark | Dotted sphere |
| Panels | Corner dots, halftone fade in the top right |
| Dividers, tree, timeline | Dotted lines |
| Statistics | 5x7 dot-matrix numerals, with the number as accessible label |
| Tasks by status | One dot per task; ring, solid or halftone tells the status apart besides color |
| Evidence, selected navigation | Halftone fill |

## Open points

- The app serves its own fonts; Bahnschrift is a Windows system font, so adopting it means accepting a fallback elsewhere or picking a bundled face.
- Purple (proposal) and blue (accent, in progress) leave the palette.
- The narrow-screen overflow of the 2026-12-04 mock is unchanged (desktop app).
