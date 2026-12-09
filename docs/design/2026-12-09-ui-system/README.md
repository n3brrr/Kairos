# Kairos UI system (mock, 2026-12-09)

A clickable mock of every screen in one pointillist style system. Open [`index.html`](index.html). **Approved by the owner on 2026-12-09; not yet built in the app.** The rules for using it are in [`../DESIGN-SYSTEM.md`](../DESIGN-SYSTEM.md).

| File | Holds |
|---|---|
| `index.html` | Palette, type, components, motion, page states, approval list |
| `login.html`, `dashboard.html`, `kanban.html`, `board.html`, `task.html`, `agents.html`, `others.html` | One screen each (`board.html` has the board, table and by-agent views) |
| `assets/kairos.css` | Every token and component; pages add no styles of their own beyond layout |
| `assets/kairos.js` | Sample data, sidebar, search palette and the shared microinteractions |

## Criteria

- **Surfaces:** three levels (page, panel and overlay, inside a panel). Hover is a state.
- **Color:** only state. Amber waits for the owner, red is urgent or destructive, green is working or done. The primary action is solid white.
- **Shape:** one radius (2 px); circles only for dots, avatars and counts. Status is told apart by shape as well as color.
- **Lettering:** Departure Mono (pixel, the closest free match to the owner's reference) for navigation, headings, buttons, tags and content titles; JetBrains Mono at 12 px for small text (metadata, ids, statuses, evidence), where the pixel face reads badly. Both OFL 1.1 and bundled.
- **Legibility:** no dot texture behind text; dot numerals show only their lit dots.
- **Motion:** 120 ms for hover and press, 180 ms for what appears or switches, 360 ms for entrances and removals. Loops only while loading. All of it stops under reduced motion.

## Changes of behavior against the app today

These are more than a restyle; the owner approved them with the mock:

1. The sidebar is the same on every page; the epic tree moves into the task page's right column.
2. The board fits six columns at 1440 px, with Cancelled as a strip.
3. Approving a cancellation looks destructive (red).
4. Titles are underlined on hover only; an empty assignee in the table is a dash.
5. Search opens showing what waits for the owner, with keyboard hints.
6. New: a Caps Lock warning at login, "Copy task id" in the task menu, and one dot per task (a link) in "Tasks by status".

## Limits of the mock

- Sample data in memory: a reload resets it, and pages do not share changes.
- The gates on the board are a simplified imitation; the real ones live in `domain/`.
- The app would have to serve Departure Mono itself (it replaces Inter; JetBrains Mono stays).
