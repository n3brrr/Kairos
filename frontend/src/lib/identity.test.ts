import { colorFor, initials } from "./identity";

it.each([
  ["orchestrator", "OR"],
  ["a1", "A1"],
  ["x", "X"],
])("takes the initials of %s", (id, letters) => {
  expect(initials(id)).toBe(letters);
});

it("gives an id always the same one of six palette colors", () => {
  const ids = ["kairos", "lab", "backend", "frontend", "bugs", "reviewer", "a".repeat(32)];
  for (const id of ids) {
    expect(colorFor(id)).toMatch(/^var\(--palette-[1-6]\)$/);
    expect(colorFor(id)).toBe(colorFor(id));
  }
  expect(new Set(ids.map(colorFor)).size).toBeGreaterThan(1);
});
