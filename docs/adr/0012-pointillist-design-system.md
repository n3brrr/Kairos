# ADR-0012: One pointillist design system for every screen

- **Status:** accepted
- **Date:** 2026-12-09

## Context

The app took its look from the 2026-12-03 mockup, later flattened. Looking at it as a whole, surfaces that should match used different fills and radii (about seven surface tones and eleven radii), blue meant several things, and only one transition was declared. The owner asked for one visual system with clear rules, shown as a mock of every screen before any code, with microinteractions.

## Decision

Adopt the pointillist system of [`docs/design/2026-12-09-ui-system/`](../design/2026-12-09-ui-system/), approved by the owner on 2026-12-09 and described in [`docs/design/DESIGN-SYSTEM.md`](../design/DESIGN-SYSTEM.md):

- Monochrome with three surface levels; amber, red and green only as state.
- Departure Mono for the interface and content, JetBrains Mono for small text.
- Dots as the visual unit, never as texture behind text.
- One motion scale, with no loops outside loading and full reduced-motion support.

It replaces the look of the earlier mockups, including the flat design amendment to the slice 5 spec.

## Consequences

- New and changed UI follows the design system document; a frontend rule points agents to it.
- The app keeps its old look until it is migrated, in the slices the document lists, each with its plan and pull request.
- A new font dependency (`@fontsource/departure-mono`, OFL 1.1) replaces Inter.
- Blue, purple and per-project colors disappear; status is told apart by shape.
- `frontend/src/theme.test.ts` pins the old values and changes with the first slice.
