import indexHtml from "../index.html?raw";
import main from "./main.tsx?raw";
import css from "./theme.css?raw";

const STATUSES = ["proposed", "backlog", "ready", "in_progress", "in_review", "done", "cancelled"];

const VARIABLES = [
  "ground",
  "glow-violet",
  "glow-teal",
  "glass-fill",
  "glass-stroke",
  "glass-light",
  "glass-shadow",
  "glass-blur",
  "solid-panel",
  "fill-1",
  "fill-2",
  "fill-3",
  "line",
  "text",
  "text-dim",
  "text-faint",
  "accent",
  "accent-strong",
  "link",
  "danger",
  "warn",
  "ok",
  ...STATUSES.flatMap((status) => [
    `status-${status}`,
    `status-${status}-text`,
    `status-${status}-tint`,
  ]),
  ...[0, 1, 2, 3].flatMap((n) => [`p${n}`, `p${n}-tint`]),
  "r-chip",
  "r-field",
  "r-panel",
  "r-side",
  "r-pill",
  "font",
  "font-mono",
];

const variable = (name: string): string | undefined =>
  new RegExp(`^\\s*--${name}:\\s*([^;]+);`, "m").exec(css)?.[1]?.trim();

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
    const channel = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const contrast = (a: string, b: string): number => {
  const [light = 0, dark = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
};

/** The body of the first block that starts with `opening`, braces balanced. */
function block(opening: string): string {
  const start = css.indexOf(opening);
  if (start < 0) return "";
  let depth = 0;
  for (let at = css.indexOf("{", start); at < css.length; at++) {
    if (css[at] === "{") depth++;
    if (css[at] === "}" && --depth === 0) return css.slice(start, at + 1);
  }
  return "";
}

describe("theme", () => {
  it.each(VARIABLES)("defines --%s", (name) => {
    expect(variable(name)).toBeTruthy();
  });

  it("uses the mockup's ground and accent", () => {
    expect(variable("ground")?.toLowerCase()).toBe("#0b0c10");
    expect(variable("accent")?.toLowerCase()).toBe("#0a84ff");
    expect(variable("accent-strong")?.toLowerCase()).toBe("#0071e3");
  });

  it("keeps white text on the primary button readable", () => {
    expect(contrast("#ffffff", variable("accent-strong") ?? "#ffffff")).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    "@media (prefers-reduced-transparency: reduce)",
    "@supports not (backdrop-filter: blur(1px))",
  ])("makes the glass solid under %s", (opening) => {
    expect(block(opening)).toMatch(/\.glass\s*\{[^}]*background:\s*var\(--solid-panel\)/);
  });
});

it("loads the theme before any component's stylesheet, so a component can refine it", () => {
  const theme = main.indexOf('import "./theme.css"');
  expect(theme).toBeGreaterThan(-1);
  expect(theme).toBeLessThan(main.indexOf('from "./App"'));
});

describe("no third party at runtime", () => {
  const sources = import.meta.glob<string>("./**/*.{ts,tsx,css}", {
    query: "?raw",
    import: "default",
    eager: true,
  });
  // Spelled in two halves so this file does not match itself.
  const hosts = ["fonts.google" + "apis", "fonts.gs" + "tatic"];

  it("reads the sources", () => {
    expect(Object.keys(sources)).toContain("./main.tsx");
  });

  it.each(hosts)("never asks %s for a font", (host) => {
    const asking = Object.entries({ ...sources, "../index.html": indexHtml })
      .filter(([, text]) => text.includes(host))
      .map(([path]) => path);
    expect(asking).toEqual([]);
  });
});
