---
paths:
  - "backend/**"
  - "frontend/**"
  - "tools/**"
---

# pstack model configuration for a Claude Pro plan. One line per role. Delete a line to fall back to the skill default (Opus, which this plan cannot afford).
# `inherit-parent` as a value: the role runs on the parent chat model (omit `model` and spawn `general-purpose`). Alias entries in a panel list still count toward its fan-out.
# Only Claude models are available, so the arena cross-judge has no other vendor and is skipped. Say so when it happens.
# defaults: 3
# budget: small (medium), code roles at high
feature, refactoring: sonnet high
bug-fix: sonnet high
perf-issue: sonnet medium
hillclimb: sonnet medium
judgment and prose: sonnet high
arena runners: sonnet medium, haiku medium
arena cross-judge pool: haiku medium
swarm workers: haiku medium
interrogate reviewers: sonnet medium, haiku medium
