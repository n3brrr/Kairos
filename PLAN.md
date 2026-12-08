# Plan

Work planned in text. The `sync-plan` skill, run by the `builder`, proposes new entries to Kairos and copies each status back. **Once an entry has an id, the board is the truth:** editing its text, status or checkboxes here changes nothing in Kairos. This file changes through a pull request, so it lags behind the app.

Write a new entry without an id, like this (`type`: `bug`, `feature`, `chore` or `research`; `priority`: `P0` to `P3`; `epic:` is optional and takes an epic id):

```markdown
## Show the open blockers from the server
- type: feature · priority: P2

Why and what, in a few lines.

- [ ] A verifiable criterion.
```

After the sync its heading reads `## KAI-3 · Show the open blockers from the server` and the second line ends with `· status: proposed`. A title cannot contain ` · `, which separates the id from it.
