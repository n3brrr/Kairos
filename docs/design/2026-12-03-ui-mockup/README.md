# The owner's UI mockup (2026-12-03)

The source of the mockup that slice 5 is built on, so building it does not depend on a link. It is the artifact "Kairos UI — glass + Notion structure" (`https://claude.ai/artifact/9wRbhdCXkByuxBH7E6tjgK`, version `1796306659-602d`), copied unchanged.

| File | Board |
|---|---|
| `Main.dc.html` | Dashboard |
| `Board.dc.html` | Kanban, one project's board |
| `Task.dc.html` | Task page |
| `Others.dc.html` | Others: agents and tokens |
| `Login.dc.html` | Login |
| `Foundations.dc.html` | Tokens and components |
| `canvas.json` | Board sizes and titles (all 1440 px wide) |

**Reference only.** Read the source for sizes, spacing, colors and wording. The files do not render on their own (they need the design canvas's `support.js`), they are not part of the app, and every name, id and number in them is sample data that is never hardcoded.

Where the app differs from the mockup, and why, is in [§6 of the design](../../superpowers/specs/2026-12-03-stage-1-slice-5-ui-redesign-design.md). The mockup loads its fonts from Google; the app serves them itself.
