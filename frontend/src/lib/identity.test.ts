import { initials } from "./identity";

it.each([
  ["orchestrator", "OR"],
  ["a1", "A1"],
  ["x", "X"],
])("takes the initials of %s", (id, letters) => {
  expect(initials(id)).toBe(letters);
});
