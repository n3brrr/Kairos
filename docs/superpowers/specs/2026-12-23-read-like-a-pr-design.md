# A task that reads like a pull request, and a card that opens anywhere

**Date:** 2026-12-23 · **Status:** approved by the owner on 2026-12-23; documented only, not to be planned or built until the owner says so · **Ideas:** IDEA-27, IDEA-28 · **Size:** two pull requests, the card first

![Needs you and the task page](../../design/2026-12-23-read-like-a-pr/mock.png)

## Intent

On the first day (KAI-7) the owner could not review a delivery in a moment: everything was shown, in detail and at once. A delivery should read like a good pull request.

## Design

**Three parts, always the same.** The agent hands over *What changed*, *Why* and *How it was tested*:

| Part | Shape | Limit |
|---|---|---|
| What changed | points | 1 to 5, 160 characters each |
| Why | text | 300 characters |
| How it was tested | points | 1 to 5, 160 characters each |

**A delivery without them is refused** (the owner, 2026-12-23). `submit_for_review` takes the three parts instead of `summary` and names the part that is missing or too long. The gate `empty_delivery_summary` becomes `incomplete_delivery` and lives in `domain/`, so no entry point skips it; the owner can still override it with a reason, as with any gate.

**Storage.** The domain gets a `Delivery` value and the task a nullable `delivery` column (a migration; `events` is not touched). `delivery_summary` stays, read-only, for tasks delivered before: they show that text in place of the three parts. `update_task` stops writing it.

**"Needs you".** The three parts show without opening anything. One fold below holds the evidence, description, subtasks and notes, with the criteria count beside it. What the task holds up stays visible.

**Task page.** With a delivery, the first panel is "Delivery" and the description, criteria and evidence, subtasks, comments and history are folded, each with its count. Without one, the description and criteria stay open, because there they are the work to do. The properties stay where they are.

**The card.** The title's link covers the whole card, so there is still one link per card for the keyboard and screen readers. The id button stays above it and copies. A drag still starts after 6 px and does not open the task. The same in the board and by-agent views.

## Refused

- **Headings inside the one text field.** No migration, but the server would have to guess the parts from Markdown.
- **A click handler on the card.** It loses "open in a new tab" and needs its own keyboard support.
- **Cutting long text on screen.** The agent has to be brief; hiding words would hide them from the reviewer.

## Tests

- Domain: each part missing, blank, too long or with too many points refuses the move; the owner's override passes.
- MCP: `submit_for_review` answers with the part that failed, and nothing is half saved.
- UI: the three parts without a click, the folds, an old task with its old summary; a click on any part of the card opens it, a drag does not, the id copies.

## Out of scope

Links to GitHub, code diffs, and rewriting deliveries already made.
