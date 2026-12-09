import { render, screen } from "@testing-library/react";
import { burst } from "./burst";
import { DotDigits } from "./DotDigits";
import { GLYPHS } from "./digits";
import { drawRibbon } from "./drawRibbon";
import { Ribbon } from "./Ribbon";
import { Sphere } from "./Sphere";

/** jsdom has no 2D context: this is the "blocked canvas" case, and it must stay silent. */
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const reduceMotion = (reduce: boolean) =>
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: reduce, media: query }));

describe("GLYPHS", () => {
  it.each("0123456789".split(""))("draws %s on a 5 by 7 grid", (digit) => {
    const rows = GLYPHS[digit] ?? [];
    expect(rows).toHaveLength(7);
    for (const row of rows) expect(row).toMatch(/^[01]{5}$/);
  });
});

describe("DotDigits", () => {
  it.each([0, 7, 1234])("is an image labelled %s", (value) => {
    render(<DotDigits value={value} />);
    expect(screen.getByRole("img", { name: String(value) })).toBeInTheDocument();
  });

  it("draws only lit dots", () => {
    const { container } = render(<DotDigits value={1} />);
    const lit = (GLYPHS["1"] ?? []).join("").split("1").length - 1;
    expect(container.querySelectorAll("circle")).toHaveLength(lit);
  });
});

describe("canvas pieces without a 2D context", () => {
  it("renders the ribbon and the sphere hidden and throws nothing", () => {
    const { container } = render(
      <>
        <Ribbon />
        <Sphere />
      </>,
    );
    const canvases = container.querySelectorAll("canvas");
    expect(canvases).toHaveLength(2);
    for (const canvas of canvases) expect(canvas).toHaveAttribute("aria-hidden", "true");
  });
});

describe("reduced motion", () => {
  it("adds dots for a burst, and none under reduced motion", () => {
    // jsdom has no Element.animate: without it every dot would be removed at once.
    HTMLElement.prototype.animate = vi.fn(() => ({}) as Animation);
    const origin = document.createElement("button");
    document.body.append(origin);
    reduceMotion(false);
    burst(origin, "ok");
    expect(document.body.querySelectorAll("i").length).toBeGreaterThan(0);
    for (const dot of document.body.querySelectorAll("i")) dot.remove();
    reduceMotion(true);
    burst(origin, "ok");
    expect(document.body.querySelectorAll("i")).toHaveLength(0);
    origin.remove();
    // biome-ignore lint/performance/noDelete: restoring the jsdom default
    delete (HTMLElement.prototype as { animate?: unknown }).animate;
  });

  it("starts no animation frame for the ribbon", () => {
    reduceMotion(true);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      setTransform: vi.fn(),
      clearRect: vi.fn(),
      fillRect: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    const raf = vi.spyOn(globalThis, "requestAnimationFrame");
    drawRibbon(document.createElement("canvas"), { startX: 0 });
    expect(raf).not.toHaveBeenCalled();
  });

  it("cancels its frame when stopped", () => {
    reduceMotion(false);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      setTransform: vi.fn(),
      clearRect: vi.fn(),
      fillRect: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(globalThis, "requestAnimationFrame").mockReturnValue(7);
    const cancel = vi.spyOn(globalThis, "cancelAnimationFrame");
    const canvas = document.createElement("canvas");
    const stop = drawRibbon(canvas, { startX: 0 });
    stop();
    expect(cancel).toHaveBeenCalledWith(7);
  });
});
