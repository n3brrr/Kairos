# UI redesign (pointillist design system) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (native, the owner's default) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move the whole `frontend/` from the previous look to the approved pointillist design system (dark, monochrome, pixel type, dots), with no change in what any screen does.

**Architecture:** Five slices, each its own pull request that leaves the app usable. Slice 1 swaps the tokens and base styles and keeps the old token names as aliases, so untouched screens keep working; slices 2 to 5 move the shared pieces and then each screen onto the new tokens and components; slice 5 deletes the aliases. Only CSS, component markup and a small `src/ui/dots/` canvas library change. No API, domain or generated-type change.

**Tech Stack:** React, Vite, TypeScript, Vitest, Biome, `@fontsource/departure-mono` (new) and `@fontsource/jetbrains-mono`, `vite-plugin-pwa`.

**Spec:** [`../../design/DESIGN-SYSTEM.md`](../../design/DESIGN-SYSTEM.md) and [ADR-0012](../../adr/0012-pointillist-design-system.md), with the approved mock in [`../../design/2026-12-09-ui-system/`](../../design/2026-12-09-ui-system/). **Prerequisite:** those files are the owner's work on branch `BOOT-055` and are not in `main` yet; the owner merges them before slice 1 starts. If the document and the mock disagree, the mock wins.

**Priority:** the owner's highest. These five slices go before every other open task (`PLAN.md`, entries `P0`).

## Global Constraints

- The design system's eleven rules hold in every task: tokens only (no literal color, duration, radius or font in a feature's CSS); three surface levels; color means state; never color alone; no dot texture behind text; one 2 px radius; no shadow except under what floats; everything clickable answers to hover, press and focus; no loops except loading; reduced motion stops everything; no gradient as paint, glow, blur or emoji.
- Port the **final** font values of `kairos.css` (its last two sections override earlier ones). Capitals come from `text-transform`, never from a string in `messages.ts`. One weight (400), `font-synthesis: none`.
- Copy the mock's CSS, not its JavaScript. Every string is in `frontend/src/messages.ts`. `frontend/src/api/schema.d.ts` is never edited.
- Animate only after the server confirms. Every JavaScript animation checks `prefers-reduced-motion`.
- TDD: tests assert roles, names, attributes and behavior, not pixels. `pnpm` only. `python tools/check.py` passes before each PR; `pnpm e2e` (demo servers, see `CLAUDE.md`) passes and its screenshots are compared with the mock by the owner.
- One worktree per slice from `origin/main`, branch `<type>/KAI-<n>-<slug>`; each slice updates `docs/STATUS.md` and, where the design system's component table changes, `docs/design/DESIGN-SYSTEM.md` in the same PR. The owner merges. Reviews: the `reviewer` agent once per slice; **no `unslop` audit**: the owner already approved this system (its taste conflicts with it).

## Review Focus

1. **Reduced motion:** with `prefers-reduced-motion: reduce` nothing animates: not the CSS (the media block is in the stylesheet), not the ribbon, the burst, the digits or the toast. Pinned in Tasks 2 and 4.
2. **No canvas** (jsdom, a blocked context): the ribbon, sphere and digits render nothing visible, throw nothing and keep `aria-hidden` or their text label. Pinned in Task 4.
3. **Font fails or the app is offline:** the stack falls back to a monospace face and the service worker precaches the fonts, so layout does not collapse. Pinned in Tasks 1 and 3.
4. **Long unbroken titles and ids** in the pixel face: cut with an ellipsis, a tooltip only when the text is cut, nothing overflows a card or a table cell. Pinned in Tasks 5, 10 and 11.
5. **Color alone:** every status has its own shape and an accessible name; priority has text. Pinned in Task 5.

---

# Slice 1: foundations (PR 1)

### Task 1: Fonts and tokens

**Files:**
- Modify: `frontend/package.json` (via `pnpm add @fontsource/departure-mono`; `pnpm remove @fontsource/inter`), `frontend/src/main.tsx`, `frontend/src/theme.css`, `frontend/src/theme.test.ts`

**Interfaces:**
- Produces: the `:root` token block of the design system (`--s0`, `--s1`, `--s2`, `--s-hover`, `--line`, `--line-strong`, `--dot`, `--text`, `--soft`, `--dim`, `--amber`, `--red`, `--green`, `--r`, `--sp1` to `--sp6`, `--fast`, `--base`, `--slow`, `--ease`, `--font`, `--font-mono`) copied verbatim from the document; and **aliases** for every old name in its "Token mapping for slice 1" table (`--ground: var(--s0)`, `--panel: var(--s1)`, …), each marked `/* alias: removed in Task 14 */`. `--font` is `"Departure Mono", ui-monospace, monospace`; `--font-mono` is `"JetBrains Mono", ui-monospace, monospace`.

- [ ] **Step 1:** Rewrite `theme.test.ts` first: it fails unless `theme.css` defines each new token with its exact value, defines every old name as an alias to the right new one, has no `--status-*`, `--p*` or `--palette-*` token, and `main.tsx` imports `departure-mono` and no `inter`.
- [ ] **Step 2:** Run `pnpm test theme` in `frontend/`; expect FAIL.
- [ ] **Step 3:** Install the font, change the imports in `main.tsx` (Departure Mono 400, JetBrains Mono 400 only), rewrite `theme.css`'s variables. Old colored status and priority tokens go: their users move to shapes and text in Task 5, so until then give the old `--status-*` and `--p*` names a neutral alias (`--text`, `--soft`) so nothing renders blank.
- [ ] **Step 4:** `pnpm test`, `pnpm typecheck`, `pnpm lint`; expect PASS. Commit `feat(ui): add the design tokens and fonts`.

### Task 2: Base elements

**Files:**
- Modify: `frontend/src/theme.css` (and its test)

- [ ] **Step 1:** Add tests that read `theme.css` as text and assert: `body` has the dot-grid background (`radial-gradient(var(--dot)` 1px, 20 px grid) over `var(--s0)`; `:focus-visible` is a 2 px `var(--text)` outline with 2 px offset; the `@media (prefers-reduced-motion: reduce)` block exists and sets `animation: none` and `transition: none` for `*`; `font-synthesis: none`; `.btn`, `.btn.primary`, `.btn.danger`, `.btn.ghost`, `.btn.sm`, `.btn.busy`, `.field` (with its focus ring), `.table` (dotted rules, sortable header button, `aria-sort` arrow) and link underline rules exist and use only `var(--…)`.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Port those rules from `kairos.css` (final values) into `theme.css`, replacing the old `.btn`, `.field`, `.table`, link and focus rules. The primary button is `--text` on `--s0`, there is no blue.
- [ ] **Step 4:** `pnpm test`; open the demo and check every page still renders (old screens keep working through the aliases). Commit `feat(ui): restyle buttons, fields, tables and focus`.

### Task 3: Fonts in the service worker

**Files:**
- Modify: `frontend/vite.config.ts` (the `workbox` options)

- [ ] **Step 1:** In `pwa-manifest.test.ts` (or a sibling test) assert the plugin's `workbox.globPatterns` include `woff` and `woff2`.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Set `globPatterns: ["**/*.{js,css,html,svg,woff,woff2}"]`.
- [ ] **Step 4:** `pnpm test`, then `pnpm build` and confirm `dist/sw.js` lists a `departure-mono` file. Run `python tools/check.py` and `pnpm e2e`; open slice 1's PR (title `feat(ui): design system foundations (KAI-<n>)`).

---

# Slice 2: shared pieces and shell (PR 2)

### Task 4: Motion helper and the dots library

**Files:**
- Create: `frontend/src/lib/motion.ts`, `frontend/src/ui/dots/ribbon.ts`, `sphere.ts`, `digits.ts`, `burst.ts`, `frontend/src/ui/dots/Ribbon.tsx`, `Sphere.tsx`, `DotDigits.tsx`; tests beside each.

**Interfaces:**
- Produces: `prefersReducedMotion(): boolean`; `drawRibbon(canvas: HTMLCanvasElement, opts: { startX: number }): () => void` (returns a stop function); `drawSphere(canvas): void`; `GLYPHS: Record<string, readonly string[]>` (the 5x7 grid of the mock's `GLYPHS`) and `<DotDigits value: number />` (`role="img"`, `aria-label` the number, only lit dots drawn); `burst(origin: HTMLElement, tone: "ok" | "error"): void`; `<Ribbon />` (always `aria-hidden`).
- Port the algorithms from `kairos.js` (`ribbon`, `sphere`, `digits`, `burst`), as TypeScript with strict types and the API of the app, never its sample data.

- [ ] **Step 1:** Tests: `prefersReducedMotion` follows a mocked `matchMedia`; `DotDigits` exposes `role="img"` with the number as its label for `0`, `7`, `1234`; `Ribbon` and `Sphere` are `aria-hidden`, render without a 2D context (jsdom returns `null`) and do not throw; with reduced motion `burst` adds no node and `drawRibbon` starts no animation frame (spy on `requestAnimationFrame`); the stop function cancels the frame.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Implement. Every canvas function returns early when `getContext("2d")` is `null`. Cancel animation on unmount.
- [ ] **Step 4:** `pnpm test`; commit `feat(ui): add the dots library`.

### Task 5: Chips, avatar and meter

**Files:**
- Modify: `frontend/src/ui/chips.tsx`, `Avatar.tsx`, `Progress.tsx` (becomes the meter; the file may be renamed `Meter.tsx` with its import sites), `ui.css`, `ui.test.tsx`

**Interfaces:**
- Produces: `StatusChip({ status, label?: boolean })`: one shape per status (dotted ring, ring, solid white, green halftone, solid amber, solid green, grey ring with slash) with a text `aria-label` equal to the status name; `PriorityChip({ priority })`: P0 solid red, P1 amber outline, P2/P3 grey, always with its text; `Avatar({ id, working?: boolean })`: dotted circle with initials, no per-person color, green dot when `working`; `Meter({ done, total })`: dots, keeps `role="progressbar"` with `aria-valuenow`, `aria-valuemax`.

- [ ] **Step 1:** Tests: each of the seven statuses renders a distinct shape class and the right accessible name; `StatusChip` carries no color alone (the name is present even with `label` off); `PriorityChip` shows `P0`…`P3` as text; two projects or two agents never get different hues (assert no inline color); `Meter` keeps its role and values, `0/0` shows an empty meter and no `NaN`; a 200-character id in `Avatar` or a chip is cut with an ellipsis (class assertion), the full text in the accessible name.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Implement from the mock's `.st`, `.sd`, `.tag`, `.avatar`, `.meter` rules; remove the status and priority color tokens' last users.
- [ ] **Step 4:** `pnpm test`; commit `feat(ui): status shapes, priority text, avatar and meter`.

### Task 6: Dialog, toast, tooltip, banner

**Files:**
- Modify: `frontend/src/ui/Dialog.tsx` (keep its focus logic untouched), `ui.css`, `features/task/RequestBanner.tsx`, `features/dashboard/StaleBanner.tsx`
- Create: `frontend/src/ui/Toast.tsx` (`ToastProvider`, `useToast`), `frontend/src/ui/Tooltip.tsx`

**Interfaces:**
- Produces: `useToast(): { show(message: string, tone: "ok" | "error"): void }`; `<ToastProvider>` renders `.toasts[role=status]` and removes each toast after 3.2 s (3.2 s is the mock's value; with reduced motion it still disappears); `<Tooltip text>` sets `data-tip` and shows after 350 ms on hover **and** focus, and only when the child text is truncated when `onlyWhenCut` is set.
- Dialog: dotted backdrop, `--s1` panel, corner dots; a confirm button with a required note stays disabled until the note is written; destructive confirm uses `.danger`.

- [ ] **Step 1:** Tests: the existing Dialog focus tests still pass unchanged (focus enters, Tab stays in, Escape closes, focus returns); a toast appears with `role="status"` and is gone after 3.2 s with fake timers; two toasts stack; the tooltip appears after 350 ms on focus too and not before; `onlyWhenCut` shows nothing for text that fits.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Implement; wrap `ToastProvider` in `App.tsx`.
- [ ] **Step 4:** `pnpm test`; commit `feat(ui): restyle the dialog, add toast and tooltip`.

### Task 7: Shell, sidebar and page header

**Files:**
- Modify: `frontend/src/features/shell/Frame.tsx`, `Sidebar.tsx`, `PageHeader.tsx`, `SyncStatus.tsx`, `shell.css`, `EpicTree.tsx` (moves), `features/task/TaskPage.tsx`

- [ ] **Step 1:** Tests: the sidebar renders the same landmarks and links on `/`, `/kanban`, `/agents`, `/others` and a task page (brand, search, navigation, projects, agents, sync, log out); it contains no epic tree; the task page's right column contains the epic tree; the current navigation link has `aria-current="page"`; `PageHeader` shows breadcrumb, a title (capitals by CSS, the string unchanged) and a decorative ribbon (`aria-hidden`); below 900 px the sidebar is hidden (CSS text assertion).
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Implement the frame (`display:flex; gap:16px; padding:16px`, sidebar 232 px sticky `--s1`), the brand sphere, the page entrance (`.enter`, 45 ms stagger, off under reduced motion). Move `EpicTree` into the task page's right column with its current markup; Task 12 restyles it.
- [ ] **Step 4:** `pnpm test`; commit `feat(ui): the new shell and page header`.

### Task 8: Search palette and login

**Files:**
- Modify: `frontend/src/features/search/Palette.tsx`, `search.css`, `features/login/LoginPage.tsx`, `login.css`, `frontend/src/messages.ts`

- [ ] **Step 1:** Tests: the palette opens with what waits for the owner (existing behavior kept), arrows, Enter and Escape work, matches are in `<mark>`; the login shows a Caps Lock warning (`role="status"`, new message) when a `keydown` reports `getModifierState("CapsLock")` and hides it when off; a wrong password focuses the field's form with the `.shake` class and the same error text; the login title has a ribbon on its own line, `aria-hidden`.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Implement; strings go to `messages.ts`.
- [ ] **Step 4:** `pnpm test`; `python tools/check.py`; `pnpm e2e`; open PR 2 (`feat(ui): shared pieces and shell (KAI-<n>)`).

---

# Slice 3: Dashboard (PR 3)

### Task 9: Dashboard

**Files:**
- Modify: `frontend/src/features/dashboard/*.tsx` and `dashboard.css`; `Stats.tsx` (digits), `StatusBar.tsx` (task dots), `Block.tsx` (panel), `ActivityCard.tsx` (timeline), `NeedsYou.tsx`, `Item.tsx`, `ApprovalItem.tsx`, `ConfirmCancel.tsx`, `Verdict.tsx`

- [ ] **Step 1:** Tests: the four statistics render `DotDigits` with the right number as the accessible label and link where they linked before; "Tasks by status" renders one link per task, grouped by status, with the same targets as the old bar; pointing at a legend entry marks the other groups dimmed (`data-dim`); the activity list is an ordered list; approving a cancellation uses the `.danger` button; after a successful decision a toast appears, the item gets the leave class and is removed, counts update; a refused decision shakes and shows its message and **no** burst; with reduced motion no burst. All existing Dashboard tests keep passing.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Implement (panel rule: corner dots, rows with dotted top rule). The burst fires only after the server answers.
- [ ] **Step 4:** `pnpm test`; `python tools/check.py`; `pnpm e2e`; open PR 3 (`feat(ui): redesign the Dashboard (KAI-<n>)`).

---

# Slice 4: Kanban (PR 4)

> **Not taken (owner, 2026-12-22):** the Kanban keeps its layout in `main`, with the Dashboard's finish (ADR-0013, done in BOOT-069). Tasks 10 and 11 are not to be done.

### Task 10: Board

**Files:**
- Modify: `frontend/src/features/kanban/Board.tsx`, `Column.tsx`, `Card.tsx`, `CancelledColumn.tsx`, `RefusalBar.tsx`, `kanban.css`

- [ ] **Step 1:** Tests: the board's grid is `repeat(6, minmax(160px,1fr)) 44px` (CSS text assertion) and Cancelled renders as a `button.strip` that still opens the column; a card shows the status shape, priority text, meter and assignee avatar; a card title 300 characters long is cut and does not widen the column; `.dragging`, `.over`, `.picked` classes appear during pointer and keyboard moves exactly where the old ones did (existing drag tests pass); a refused move shows the refusal bar as a `.banner` with the reason, "Move anyway…" and "Dismiss", and the card gets `.shake`; the move is still announced.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Implement. Drag shadow is the only shadow (`--lift`-style, one token).
- [ ] **Step 4:** `pnpm test`; commit `feat(ui): redesign the board`.

### Task 11: Table, by-agent view, project list and menus

**Files:**
- Modify: `frontend/src/features/kanban/TableView.tsx`, `AgentsView.tsx`, `ProjectList.tsx`, `ProjectHeader.tsx`, `ViewTabs.tsx`, `FilterMenu.tsx`, `SortMenu.tsx`, `NewTaskDialog.tsx`, `MoveDialog.tsx`, `kanban.css`

- [ ] **Step 1:** Tests: `ViewTabs` is a segmented control with `aria-pressed` and a marker that moves to the pressed button; the table's sortable headers are buttons with `aria-sort`; an unassigned cell shows `—`; a title cut in a table cell has a tooltip only when cut; menus open under their button and close on Escape and outside click (existing tests pass); the new-task form's errors show with `.error` and the first invalid field keeps the focus; all existing filter, sort and search-in-address tests pass.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `pnpm test`; `python tools/check.py`; `pnpm e2e`; open PR 4 (`feat(ui): redesign Kanban views and menus (KAI-<n>)`).

---

# Slice 5: task page, Agents, Others, cleanup (PR 5)

> **Amended (owner, 2026-12-22, ADR-0013):** the reference is the Dashboard as built, not the mock. Tasks 12 and 13 and the Kanban's finish are one pull request (BOOT-069); Task 14 is another, after it.

### Task 12: Task page

**Files:**
- Modify: `frontend/src/features/task/*.tsx`, `task.css`, `features/shell/EpicTree.tsx`

- [ ] **Step 1:** Tests: criteria show a `Meter` and evidence in an inset (level 2) with the link rule kept (`http:` and `https:` only); the history is a timeline list keeping the "Chain verified" badge; the request banner is the amber dotted `.banner`; the task menu has "Copy task id" (writes the id with `navigator.clipboard.writeText`, then a toast "Copied") and its existing items; the epic tree sits in the right column; in-place editing keeps its rule (a poll never overwrites the draft); the three open design decisions in `docs/STATUS.md` are **not** applied here (they belong to the owner's ruling, KAI-1 in `PLAN.md`; if it is settled before this task, follow the ruling).
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `pnpm test`; commit `feat(ui): redesign the task page`.

### Task 13: Agents and Others

**Files:**
- Modify: `frontend/src/features/agents/*`, `frontend/src/features/others/*`

- [ ] **Step 1:** Tests: each agent profile shows its queue as a `Meter` of slots (`role="progressbar"`); the tokens table keeps its rule that a secret appears only in `SecretPanel` (the existing test that checks it is in no cache, storage, address or page stays and passes); the issue and revoke dialogs use the new dialog and `.danger` for revoke; a blank unreadable column stays blank, never `0`.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `pnpm test`; commit `feat(ui): redesign Agents and Others`.

### Task 14: Remove the aliases and pin the rules

**Files:**
- Modify: `frontend/src/theme.css`, `frontend/src/theme.test.ts`, every feature `*.css` still using an old token, `docs/design/DESIGN-SYSTEM.md` ("State of the app" and the component table's "App today" column), `docs/STATUS.md`, `docs/ROADMAP.md`

- [ ] **Step 1:** Add tests in `theme.test.ts` that read every `*.css` under `frontend/src` as text and fail if: any old alias name is used or defined; any hex or `rgb(`/`rgba(`/`hsl(` literal appears outside the token block of `theme.css` (the rule "use tokens"); any `box-shadow` appears outside the allowed selectors (dragging, hovered card, toast, refusal bar); any `border-radius` other than `var(--r)`, `50%` or `0`; any `filter: blur`, `backdrop-filter` or `linear-gradient(` that does not draw dots, lines or masks (allow-list by selector); any `animation` or `transition` outside `var(--fast|--base|--slow)`.
- [ ] **Step 2:** Run; expect FAIL on whatever is left.
- [ ] **Step 3:** Fix each hit; delete the alias block from `theme.css`; update the docs ("State of the app" now says the migration is done).
- [ ] **Step 4:** `python tools/check.py`, `pnpm e2e`; the owner compares every screenshot with the Dashboard (ADR-0013). Open PR 5 (`feat(ui): finish the redesign and pin the design rules (KAI-<n>)`).

---

## Self-review

- **Spec coverage:** tokens, lettering, layout, every row of the component table, status shapes, the five signature pieces, motion, the approved screen behaviors (identical sidebar, six-column board, danger on cancellation approval, dash for unassigned, search opening on what waits, Caps Lock, "Copy task id", one dot per task) and accessibility each have a task above; the migration table's five slices are the five PRs.
- **Not done by this plan:** the mock's sample data and its JavaScript gates; any change of behavior; mobile layout (the system has none).
- **Open:** the owner's ruling on the three task page differences (`PLAN.md` KAI-1) may land before Task 12; the plan says to follow it then.
