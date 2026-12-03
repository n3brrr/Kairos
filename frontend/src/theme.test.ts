import indexHtml from "../index.html?raw";
import login from "./features/login/login.css?raw";
import shell from "./features/shell/shell.css?raw";
import main from "./main.tsx?raw";
import css from "./theme.css?raw";
import ui from "./ui/ui.css?raw";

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
  "text-soft",
  "accent-hover",
  "fill-button",
  "fill-button-hover",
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

/** The declarations of the rule written exactly with this selector. */
function declarations(sheet: string, selector: string): Record<string, string> {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const body = new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`).exec(sheet)?.[1] ?? "";
  return Object.fromEntries(
    body
      .split(";")
      .map((line) => line.split(/:(.*)/s).map((part) => part?.trim() ?? ""))
      .filter(([name]) => name)
      .map(([name, value]) => [name, value]),
  );
}

describe("the primary button under the pointer", () => {
  const hover = ".btn.primary:hover:not(:disabled)";

  it("stays filled with the accent, a darker shade of it", () => {
    expect(declarations(css, hover).background).toBe("var(--accent-hover)");
    expect(declarations(css, hover).filter).toBeUndefined();
  });

  it("keeps its white text readable", () => {
    expect(contrast("#ffffff", variable("accent-hover") ?? "#ffffff")).toBeGreaterThanOrEqual(4.5);
  });
});

describe("values taken from the mockup", () => {
  it.each([
    ["text-soft", "rgba(235, 235, 245, 0.72)"],
    ["fill-button", "rgba(255, 255, 255, 0.08)"],
    ["fill-button-hover", "rgba(255, 255, 255, 0.14)"],
  ])("--%s is %s", (name, value) => {
    expect(variable(name)).toBe(value);
  });

  it.each([
    [".btn", "background", "var(--fill-button)", css],
    [".btn:hover:not(:disabled)", "background", "var(--fill-button-hover)", css],
    [".btn.ghost", "color", "var(--text-soft)", css],
    [".btn.ghost:hover:not(:disabled)", "color", "var(--text)", css],
    [".btn.ghost:hover:not(:disabled)", "background", "var(--fill-2)", css],
    [".table th", "font-size", "var(--size-small)", css],
    [".table th", "font-weight", "500", css],
    [".table th", "text-transform", undefined, css],
    [".table tbody tr:hover", "background", "var(--fill-1)", css],
    [".side-link", "color", "var(--text-soft)", shell],
    [".brand-text strong", "font-weight", "600", shell],
    ['.side-foot [role="alert"]', "font-size", "var(--size-small)", shell],
    [".login-field label", "color", "var(--text-soft)", login],
    [".login-card .notice", "color", "var(--login-error)", login],
    ['.login-card .notice[data-tone="warn"]', "color", "var(--login-warn)", login],
    [".login-tile", "box-shadow", "var(--login-tile-shadow)", login],
  ])("%s { %s: %s }", (selector, property, value, sheet) => {
    expect(Object.keys(declarations(sheet, selector))).not.toHaveLength(0);
    expect(declarations(sheet, selector)[property]).toBe(value);
  });

  it("paints the whole lock notice in one colour", () => {
    expect(declarations(login, '.login-card .notice [role="alert"]').color).toBe("inherit");
  });

  it.each([
    ["login-error", "#ff8a80"],
    ["login-warn", "#ffc266"],
    ["login-tile-shadow", "0 14px 34px rgba(10, 132, 255, 0.4)"],
  ])("--%s is %s", (name, value) => {
    expect(variable(name)).toBe(value);
  });
});

describe("colours and radii live in the theme", () => {
  const sheets = { "shell.css": shell, "login.css": login, "ui.css": ui };

  it.each(Object.entries(sheets))("%s writes no colour of its own", (_, sheet) => {
    expect(sheet.match(/rgba?\([^)]*\)|#[0-9a-fA-F]{3,8}\b/g) ?? []).toEqual([]);
  });

  it.each(Object.entries(sheets))("%s takes every radius from a variable", (_, sheet) => {
    const radii = [...sheet.matchAll(/border-radius:\s*([^;]+);/g)].map((match) => match[1] ?? "");
    expect(radii.filter((value) => value !== "50%" && !value.startsWith("var(--r-"))).toEqual([]);
  });
});

describe("text longer than the page", () => {
  it.each([
    [".crumbs li", "min-width", "0", shell],
    [".crumbs li > *", "overflow", "hidden", shell],
    [".crumbs li > *", "text-overflow", "ellipsis", shell],
    [".page-bar nav", "min-width", "0", shell],
    [".page-title h1", "-webkit-line-clamp", "3", shell],
    [".page-title p", "overflow-wrap", "anywhere", shell],
    [".panel h2", "overflow-wrap", "anywhere", css],
    [".muted", "overflow-wrap", "anywhere", css],
  ])("%s { %s: %s }", (selector, property, value, sheet) => {
    expect(declarations(sheet, selector)[property]).toBe(value);
  });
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
