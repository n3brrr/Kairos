import { prefersReducedMotion } from "./motion";

afterEach(() => vi.unstubAllGlobals());

it.each([
  [true, true],
  [false, false],
])("reads the reduced-motion preference (matches %s)", (matches, expected) => {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches, media: query }));
  expect(prefersReducedMotion()).toBe(expected);
});

it("asks for no motion when matchMedia does not exist", () => {
  vi.stubGlobal("matchMedia", undefined);
  expect(prefersReducedMotion()).toBe(false);
});
