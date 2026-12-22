# Kairos design system

The look and behavior of every Kairos screen: dark, monochrome, drawn with dots. The owner approved the system on 2026-12-09 ([ADR-0012](../adr/0012-pointillist-design-system.md)) and, on 2026-12-22, **the Dashboard as built as its reference for the whole project** ([ADR-0013](../adr/0013-dashboard-is-the-reference-design.md)). **Read this before writing or changing any UI.**

**State of the app:** every screen follows the Dashboard. The Kanban has its own layout (the one the owner chose on 2026-12-22, not the mock's `board.html` and `kanban.html`) with the Dashboard's finish. What is left is internal: old token names live on as aliases in `theme.css` until plan Task 14.

## Source of truth

1. **The Dashboard as it runs** (`frontend/src/features/dashboard/`; a screenshot is in [`docs/images/dashboard.png`](../images/dashboard.png)). Start the demo (commands in `CLAUDE.md`) and compare with it.
2. This document.
3. The mock in [`2026-12-09-ui-system/`](2026-12-09-ui-system/), only for what the Dashboard does not have. Open `index.html` in a browser and try it.

| Need | Look at |
|---|---|
| A card, its title, count and note | `src/ui/Panel.tsx`, `.block*` in `dashboard.css` |
| Rows, evidence, chips, a side list | `.rows`, `.line`, `.req-evidence`, `.chip.kind`, `.group-head` in `dashboard.css` |
| Two columns | `.dash-columns`, `.dash-column` in `dashboard.css` |
| CSS of something the Dashboard lacks | `2026-12-09-ui-system/assets/kairos.css` |
| Exact behavior of a microinteraction | `2026-12-09-ui-system/assets/kairos.js` |
| Why, and the rules | This document |

- When they disagree, the first in the list wins; fix this document in the same pull request.
- In `kairos.css` the last two sections ("lettering" and "small text") override font declarations written earlier. Port the **final** values, listed under [Lettering](#lettering).
- Copy the CSS, not the JavaScript. The mock builds HTML from strings, keeps sample data in memory and imitates the gates; the app uses React, the API and `domain/`.
- The earlier mocks (`2026-12-03-ui-mockup/`, `2026-12-04-dashboard/`) are history: do not copy from them.

## Rules that do not bend

1. **Use tokens.** No literal color, duration, radius or font in a feature's CSS.
2. **Three surface levels.** Page, panel or overlay, and inside a panel. Hover is a state, not a level.
3. **Color means state.** Never decoration, never a project's or a person's identity.
4. **Never rely on color alone.** Status also has a shape; priority also has text.
5. **No dot texture behind text.** Dots go in the page grid, corners, rules, marks and backdrops.
6. **One radius, 2 px.** Circles only for dots, avatars and counts.
7. **No shadows**, except under what floats: a dragged or hovered card, a toast, the refusal bar.
8. **Everything clickable answers** to hover, press and keyboard focus.
9. **No loops**, except while something is loading.
10. **Reduced motion stops everything.**
11. **No gradients as paint, no glow, no blur, no emoji.** The only gradients are the ones that draw dots, lines and masks.

## Tokens

```css
:root {
  color-scheme: dark;
  --s0: #0b0b0c;        /* page */
  --s1: #121214;        /* panel, sidebar, dialog, menu, toast */
  --s2: #19191c;        /* boxed inside a panel: card, evidence, selected row */
  --s-hover: #222227;
  --line: rgba(255,255,255,.1);
  --line-strong: rgba(255,255,255,.3);   /* dotted rules, control borders */
  --dot: rgba(255,255,255,.1);           /* page grid */
  --text: #f5f5f5;      /* text and the primary action */
  --soft: #c4c4c8;      /* secondary text */
  --dim: #93939a;       /* metadata; the faintest text allowed */
  --amber: #f2a83b;     /* waits for the owner */
  --red: #ff6f82;       /* urgent, blocked, destructive, error */
  --green: #3fb574;     /* working, met, done */
  --r: 2px;
  --sp1: 4px; --sp2: 8px; --sp3: 12px; --sp4: 16px; --sp5: 24px; --sp6: 32px;
  --fast: 120ms; --base: 180ms; --slow: 360ms; --ease: cubic-bezier(.2,.7,.2,1);
}
```

There is no blue and no purple. The primary action is solid `--text` with `--s0` letters.

## Lettering

| Face | Package | Used for |
|---|---|---|
| **Departure Mono** 400 (pixel) | `@fontsource/departure-mono` (OFL 1.1) | Headings, navigation, buttons, tags, table headers, content titles, body text |
| **JetBrains Mono** 400 | `@fontsource/jetbrains-mono` (already installed) | Small text: metadata, ids, statuses, evidence, hints, notes, timestamps, tooltips |

| Role | Face | Size | Case |
|---|---|---|---|
| Page title | Departure | 44 px (login: 55 px, `.2em` spacing) | Capitals |
| Panel and dialog title | Departure | 16 px | Capitals |
| Body, content title, table cell, field | Departure | 13 px, line height 1.55 | Sentence |
| Button, nav link, menu item, column title | Departure | 13 px (small button and segmented control: 11 px) | Capitals |
| Tag, table header, section label, toggle | Departure | 11 px | Capitals |
| Small text | JetBrains | 12 px | Sentence |

- One weight (400) and `font-synthesis: none`: never fake bold.
- Capitals come from `text-transform`, never from the string in `messages.ts`.
- Do not set small text in the pixel face: it reads badly.

## Layout

| Piece | Value |
|---|---|
| Page background | `radial-gradient(var(--dot) 1px, transparent 1.4px) 0 0/20px 20px` over `--s0` |
| Frame | `display:flex; gap:16px; padding:16px` |
| Sidebar | 232 px, sticky, `--s1`; the **same on every page**: brand, search, navigation, projects, agents, sync and log out |
| Main | `max-width:1600px`, 16 px between blocks |
| Order inside a page | Page bar (breadcrumb, actions), title with ribbon, content |
| Two columns | `minmax(0,1.7fr) minmax(0,1fr)`; one column below 1280 px |
| Board | Columns of 244 to 320 px that scroll sideways, each a panel; Cancelled is a vertical strip |
| Narrow | Below 900 px the sidebar hides. No mobile design exists (desktop PWA) |

## Components

Reuse before creating. Class names are the mock's; in the app keep one component per row, in `src/ui/` when two features use it.

| Component | Mock markup | Variants and states | App today |
|---|---|---|---|
| Panel | `section.panel > .head > h2 + .note`, then `.body` or `.row`s | Corner dots brighten and grow on hover and focus-within | `ui/Panel.tsx`; `dashboard/Block.tsx` is the same card with loading and Retry |
| Row | `.row` inside a panel | Dotted top rule; hover `--s2` | list items in each card |
| Inset (level 2) | `.inset` | `--s2`, a dim line with its origin, then the text in mono | `.req-evidence` |
| Button | `button.btn` | `.primary`, `.danger`, `.ghost`, `.sm`, `.busy`, `:disabled` | `.btn` in `theme.css` |
| Field | `.field` on input, select, textarea inside `.form > label` | Focus: white border plus 3 px ring; `.hint`, `.error` | `.field` |
| Checkbox | `label > input[type=checkbox]` | Native, with `--text` as accent | filters and forms |
| Segmented control, tabs | `.seg > button[aria-pressed]` | A box each; the pressed one is `--s-hover` | `kanban/ViewTabs.tsx`, Dashboard filters |
| Priority | `.tag.p0`, `.tag.p1`, `.tag` | P0 solid red, P1 amber outline, P2 and P3 grey | `ui/chips.tsx` `PriorityChip` |
| Status | `.st.<status>` (with word), `.sd.<status>` (dot only) | See below | `ui/chips.tsx` `StatusChip` |
| Tag | `.chip.kind`, `.chip.need` (amber) | Filled, no border | request kinds, labels, agent kinds |
| Count | `.count`, `.count.waiting`; `.badge` in the sidebar | | counts, `.nav-badge` |
| Meter | `.meter > i(.on)` | Dots for criteria and queue slots; replaces bars | `ui/Meter.tsx` (keeps `role="progressbar"`; done) |
| Avatar | `.avatar`, `.avatar.working` | Dotted circle with initials; green dot when working. Projects use it too, with no color | `ui/Avatar.tsx` |
| Statistic | `a.panel.stat > .name + .digits + .small` | Lifts 2 px on hover | `dashboard/Stats.tsx` |
| Task dots | `.taskdots > span > a.sd` | One link per task, grouped by status; pointing at the legend dims the rest | `dashboard/StatusBar.tsx` |
| Timeline | `ol.timeline > li.row` | Rows with a mark, the text and the time at the right; a move is marked with the shape of its status | `ActivityCard.tsx`, `task/History.tsx` |
| Column, card, strip | `.panel.column`, `article.card`, `button.strip` | `.over`, `.dragging`, `.picked`, `.flash`, `.shake` | `kanban/Column.tsx`, `Card.tsx`, `CancelledColumn.tsx` |
| Table | `table` | Dotted rules; hover `--s2` with a 2 px white left edge; sortable `th > button` with an arrow and `aria-sort`. An empty cell is a dim `—` | `.table` |
| Dialog | `dialog > form.dialog-in > h3, fields, .actions` | Dotted backdrop; confirm is disabled until a required note is written; destructive confirm is `.danger` | `ui/Dialog.tsx`: **keep its focus logic**, restyle it |
| Menu | `.menu > button` | Opens under its button; Escape and outside click close | `task/TaskMenu.tsx`, filter and sort |
| Toast | `.toasts[role=status] > .toast` | Slides in, leaves after 3.2 s; green or red dot | new |
| Tooltip | `[data-tip]` | After 350 ms, on hover and focus; on truncated text only when it is cut | `title` attributes |
| Banner | `.banner` | Amber dotted border: requests and stale data | `RequestBanner.tsx`, `StaleBanner.tsx` |
| Refusal bar | `.banner` fixed at the bottom centre | Reason, "Move anyway…", "Dismiss" | `kanban/RefusalBar.tsx` |
| Search palette | `dialog.palette` | Opens with what waits for the owner; arrows, Enter, Escape; matches in `<mark>` | `search/Palette.tsx` |
| Loading | `.skeleton` | A sweep across a line of dots | `.loading` |
| Empty | `p.row.empty` | Dot square and one sentence | `.empty` |

### Status shapes

| Status | Mark |
|---|---|
| Proposal | Dotted ring |
| Backlog | Ring |
| Ready | Solid white |
| In progress | Green halftone |
| In review | Solid amber |
| Done | Solid green |
| Cancelled | Grey ring with a slash |

## Signature pieces

| Piece | Rule | Code in `kairos.js` |
|---|---|---|
| Dot numerals | The four Dashboard statistics only. 5x7 grid; **only lit dots show**, never an unlit background. `role="img"` with the number as label | `GLYPHS`, `digits()` |
| Particle ribbon | Beside the page title, starting where its words end (on the login, on its own line). Gathers once, then moves only when the pointer pushes it. `aria-hidden` | `ribbon()` |
| Decision burst | Dots fly from the button after an approval or rejection succeeds, green or red | `burst()` |
| Brand mark | A sphere of dots | `sphere()` |
| Corner dots | Every panel and overlay | `.panel::before` |

## Motion

| Token | For |
|---|---|
| `--fast` 120 ms | Hover, press (`scale(.96)`), focus |
| `--base` 180 ms | Something appears or switches: dialog, menu, toast, tab marker, `details` |
| `--slow` 360 ms | Page entrance (`.enter`, 45 ms stagger), numerals, an item leaving a list |

| Moment | Microinteraction |
|---|---|
| Link | Underline grows from the left; titles are not underlined at rest |
| Navigation link | Indents 4 px; the current one has `--s2` and a white left edge |
| Request waiting for the server | `.busy` on the button that was pressed |
| Success | Toast; the changed element gets `.flash`; a decided item slides out and the gap closes; counts update |
| Refusal or wrong input | `.shake` plus the message |
| Decision | Burst, then the above |

Animate only after the server confirms: a motion never claims what has not happened. The `@media (prefers-reduced-motion: reduce)` block in `kairos.css` must be in the app, and any JavaScript animation checks the same preference.

## Screen behavior approved with the mock

- The sidebar is identical everywhere; the epic tree is in the task page's right column.
- Cancelled is a strip at the end of the board.
- Approving a cancellation looks destructive (`.danger`).
- An unassigned table cell is a dash.
- Search opens with what waits for the owner.
- The login warns when Caps Lock is on and shakes on a wrong password.
- The task menu offers "Copy task id".
- "Tasks by status" shows one dot per task, each a link.

## Accessibility

- Keyboard reaches and operates everything; focus is a 2 px `--text` outline with 2 px offset.
- Board cards move with Space, arrows, Space; Escape cancels; the move is announced.
- Decorative canvases and shapes are `aria-hidden`; a mark that carries meaning has a text label.
- Text keeps 4.5:1 against its surface; nothing fainter than `--dim`.

## Adding or changing UI

1. Find it in the component table. Reuse it, or add a variant there.
2. If it is new, compose it from tokens, one of the three surfaces, the type table and the motion table.
3. Give it its states: hover, focus, press, disabled, loading, empty, error.
4. Put its strings in `src/messages.ts`.
5. Write the failing test first; assert behavior and roles, not pixels.
6. Compare it in the browser with the Dashboard (demo commands are in `CLAUDE.md`).
7. Add it to the component table here, in the same pull request.

## Migration

Product code needs an approved plan first (`CLAUDE.md`). Each slice is its own pull request and leaves the app usable.

| Slice | Content |
|---|---|
| 1. Foundations | `pnpm add @fontsource/departure-mono`; drop `@fontsource/inter`; update `main.tsx`, `theme.css` and `theme.test.ts` (it pins the old values); buttons, fields, tables, focus, reduced motion |
| 2. Shared pieces and shell | `src/ui/` (chips, avatar, meter, dialog, toast, tooltip), sidebar, page header with ribbon, search palette, login |
| 3. Dashboard | Statistics, "Needs you", task dots, lists, activity |
| 4. Kanban | The mock's layout was not taken; the owner's layout with the Dashboard's finish (BOOT-069) |
| 5. Task, Agents, Others | Done in the Dashboard's style (BOOT-069); deleting the alias tokens is still to do |

Token mapping for slice 1:

| `theme.css` today | Becomes |
|---|---|
| `--ground` | `--s0` |
| `--panel` | `--s1` |
| `--card`, `--fill-1`, `--fill-2` | `--s2` |
| `--card-hover`, `--fill-3`, `--fill-button-hover` | `--s-hover` |
| `--fill-button` | transparent with `--line-strong` border |
| `--stroke-strong` | `--line-strong` |
| `--text-soft`, `--text-dim` | `--soft`, `--dim` |
| `--accent`, `--accent-strong`, `--accent-hover`, `--focus` | `--text` |
| `--warn`, `--danger`, `--ok` | `--amber`, `--red`, `--green` |
| `--status-*`, `--p*`, `--palette-*` | Removed: see status shapes and priority |
| `--r-*` (eleven radii) | `--r` |
| `--font` | `"Departure Mono"` |
| `--font-mono` | `"JetBrains Mono"` |

The app already has a message catalog, so the new strings (toasts, Caps Lock, "Copy task id", search hints) go there. The service worker must precache the new font.
