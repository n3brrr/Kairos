# ADR-0013: The Dashboard as built is the reference design

- **Status:** accepted
- **Date:** 2026-12-22

Amends ADR-0012: the pointillist system stays; what changes is which artifact settles a doubt about it.

## Context

ADR-0012 adopted the pointillist system from a mock, and the design document said that the mock wins over everything else. The Dashboard was then built from it, with small differences. When the Kanban was rebuilt faithfully from the mock, the owner did not take it. Shown the Dashboard as it runs, the owner approved it and asked for that design in the whole project (2026-12-22).

## Decision

The Dashboard in `main` (PR #77) is the reference for every screen.

- When the Dashboard and the mock differ, the Dashboard wins. The mock is consulted only for something the Dashboard does not have.
- Every screen is made of the Dashboard's pieces: the panel with corner dots and a title in capitals (`ui/Panel.tsx`), rows with dotted rules, status shapes, priority tags, filled chips, evidence boxes, and the page title with its ribbon.
- The Kanban keeps the layout the owner chose (columns, cards, views) and takes the Dashboard's finish. Its layout in the mock is not to be built.

## Consequences

- There is one running example to compare with, and a screenshot of it in the README.
- A change to the Dashboard's look is a change to the design system: it updates `docs/design/DESIGN-SYSTEM.md` and the other screens in the same pull request.
- Parts of the mock (the sliding control, toggle chips, the six-column board) are not requirements any more.
