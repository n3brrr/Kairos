import indexHtml from "../index.html?raw";
import viteConfig from "../vite.config.ts?raw";
import agents from "./features/agents/agents.css?raw";
import dashboard from "./features/dashboard/dashboard.css?raw";
import kanban from "./features/kanban/kanban.css?raw";
import login from "./features/login/login.css?raw";
import others from "./features/others/others.css?raw";
import search from "./features/search/search.css?raw";
import shell from "./features/shell/shell.css?raw";
import taskCss from "./features/task/task.css?raw";
import main from "./main.tsx?raw";
import css from "./theme.css?raw";
import ui from "./ui/ui.css?raw";

/** The token block of docs/design/DESIGN-SYSTEM.md, verbatim. */
const TOKENS: Record<string, string> = {
  s0: "#0b0b0c",
  s1: "#121214",
  s2: "#19191c",
  "s-hover": "#222227",
  line: "rgba(255, 255, 255, 0.1)",
  "line-strong": "rgba(255, 255, 255, 0.3)",
  dot: "rgba(255, 255, 255, 0.1)",
  text: "#f5f5f5",
  soft: "#c4c4c8",
  dim: "#93939a",
  amber: "#f2a83b",
  red: "#ff6f82",
  green: "#3fb574",
  r: "2px",
  sp1: "4px",
  sp2: "8px",
  sp3: "12px",
  sp4: "16px",
  sp5: "24px",
  sp6: "32px",
  fast: "120ms",
  base: "180ms",
  slow: "360ms",
  ease: "cubic-bezier(0.2, 0.7, 0.2, 1)",
  font: '"Departure Mono", ui-monospace, monospace',
  "font-mono": '"JetBrains Mono", ui-monospace, monospace',
};

/** The migration table of the design system: each old name and the token it now points at. */
const ALIASES: Record<string, string> = {
  ground: "s0",
  panel: "s1",
  card: "s2",
  "fill-1": "s2",
  "fill-2": "s2",
  "card-hover": "s-hover",
  "fill-3": "s-hover",
  "fill-button-hover": "s-hover",
  "stroke-strong": "line-strong",
  "text-soft": "soft",
  "text-dim": "dim",
  accent: "text",
  "accent-strong": "text",
  "accent-hover": "text",
  focus: "text",
  warn: "amber",
  danger: "red",
  ok: "green",
  "r-chip": "r",
  "r-button": "r",
  "r-avatar": "r",
  "r-nav": "r",
  "r-tile": "r",
  "r-notice": "r",
  "r-field": "r",
  "r-panel": "r",
  "r-side": "r",
  "r-card": "r",
  "r-pill": "r",
};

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

describe("theme tokens", () => {
  it.each(Object.entries(TOKENS))("--%s is %s", (name, value) => {
    expect(variable(name)).toBe(value);
  });

  it.each(Object.entries(ALIASES))("keeps the old --%s as an alias of --%s", (old, token) => {
    expect(variable(old)).toBe(`var(--${token})`);
  });

  it.each(["status", "p0", "p1", "p2", "p3"])(
    "--%s-* and --p* names hold no hue of their own",
    (prefix) => {
      const values = [
        ...css.matchAll(new RegExp(`^\\s*--${prefix}[a-z_-]*:\\s*([^;]+);`, "gm")),
      ].map((match) => match[1]?.trim() ?? "");
      expect(values.filter((value) => !value.startsWith("var(--"))).toEqual([]);
    },
  );

  it("has no palette for projects or people: color is state, never identity", () => {
    expect(css).not.toMatch(/--palette-/);
  });

  it.each(["text", "soft", "dim"])("keeps --%s readable on every surface (4.5:1)", (name) => {
    for (const surface of ["s0", "s1", "s2"]) {
      expect(contrast(variable(name) ?? "", variable(surface) ?? "")).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("keeps the primary button's letters readable on its fill", () => {
    expect(contrast(variable("s0") ?? "", variable("text") ?? "")).toBeGreaterThanOrEqual(4.5);
  });
});

it("loads the theme before any component's stylesheet, so a component can refine it", () => {
  const theme = main.indexOf('import "./theme.css"');
  expect(theme).toBeGreaterThan(-1);
  expect(theme).toBeLessThan(main.indexOf('from "./App"'));
});

it("hands the service worker the fonts it must precache", () => {
  expect(viteConfig).toContain("globPatterns: precachePatterns");
});

it("loads Departure Mono and JetBrains Mono at weight 400, and no Inter", () => {
  expect(main).toContain('"@fontsource/departure-mono/400.css"');
  expect(main).toContain('"@fontsource/jetbrains-mono/400.css"');
  expect(main).not.toMatch(/inter/i);
  expect(main).not.toMatch(/jetbrains-mono\/(500|600|700)/);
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

describe("base elements of the design system", () => {
  it("draws the dot grid over the page surface", () => {
    const body = declarations(css, "body").background ?? "";
    expect(body).toContain("radial-gradient(var(--dot) 1px");
    expect(body).toContain("20px 20px");
    expect(body).toContain("var(--s0)");
  });

  it("has one weight and no faked bold", () => {
    expect(declarations(css, "body")["font-synthesis"]).toBe("none");
  });

  it("draws one focus ring: 2 px, the text color, 2 px away", () => {
    const ring = declarations(css, ":focus-visible");
    expect(ring.outline).toBe("2px solid var(--text)");
    expect(ring["outline-offset"]).toBe("2px");
  });

  it("stops every animation and transition under reduced motion", () => {
    const block =
      /@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
    expect(block).toContain("animation-duration: 0.01ms !important");
    expect(block).toContain("animation-iteration-count: 1 !important");
    expect(block).toContain("transition-duration: 0.01ms !important");
  });

  it.each([
    ".btn",
    ".btn.primary",
    ".btn.danger",
    ".btn.ghost",
    ".btn.sm",
    ".btn.busy",
    ".field",
    ".field:focus-visible",
    ".table",
    ".table th button",
    '.table th[aria-sort="ascending"] button::after',
    ".table tbody tr:hover",
  ])("defines %s", (selector) => {
    expect(Object.keys(declarations(css, selector))).not.toHaveLength(0);
  });

  it("makes the primary button the text color with the page color on it", () => {
    const rule = declarations(css, ".btn.primary");
    expect(rule.color).toBe("var(--s0)");
    expect(rule.background).toBe("var(--text)");
  });

  it("has a white-edged ring on a focused field", () => {
    const rule = declarations(css, ".field:focus-visible");
    expect(rule["border-color"]).toBe("var(--text)");
    expect(rule["box-shadow"]).toContain("3px");
  });

  it("rules tables with dots and writes headers in capitals by CSS", () => {
    expect(declarations(css, ".table td")["border-top"]).toBe("1px dotted var(--line-strong)");
    expect(declarations(css, ".table th")["text-transform"]).toBe("uppercase");
  });

  it("underlines a link by growing a line from the left, not at rest", () => {
    expect(declarations(css, "a")["text-decoration"]).toBe("none");
    expect(declarations(css, "a:hover")["background-size"]).toBe("100% 1px");
  });

  it("uses only variables in its rules, apart from the token block", () => {
    const rules = css.slice(css.indexOf("\n}\n") + 3);
    expect(rules.match(/rgba?\([^)]*\)|#[0-9a-fA-F]{3,8}\b/g) ?? []).toEqual([
      "#fff",
      "#000",
      "#000",
      "rgba(255, 255, 255, 0.18)",
    ]);
  });
});

describe("values taken from the mockup", () => {
  it.each([
    [".side-link", "color", "var(--text-soft)", shell],
    ['.side-foot [role="alert"]', "font-size", "var(--size-small)", shell],
    [".login-field label", "color", "var(--text-soft)", login],
    [".login-card .notice", "color", "var(--login-error)", login],
    ['.login-card .notice[data-tone="warn"]', "color", "var(--login-warn)", login],
  ])("%s { %s: %s }", (selector, property, value, sheet) => {
    expect(Object.keys(declarations(sheet, selector))).not.toHaveLength(0);
    expect(declarations(sheet, selector)[property]).toBe(value);
  });

  it("paints the whole lock notice in one colour", () => {
    expect(declarations(login, '.login-card .notice [role="alert"]').color).toBe("inherit");
  });

  it.each([
    ["login-error", "var(--red)"],
    ["login-warn", "var(--amber)"],
  ])("--%s is %s", (name, value) => {
    expect(variable(name)).toBe(value);
  });
});

describe("colours and radii live in the theme", () => {
  const sheets = {
    "shell.css": shell,
    "login.css": login,
    "ui.css": ui,
    "kanban.css": kanban,
    "search.css": search,
    "dashboard.css": dashboard,
    "agents.css": agents,
    "others.css": others,
    "task.css": taskCss,
  };

  it.each(Object.entries(sheets))("%s writes no colour of its own", (_, sheet) => {
    expect(sheet.match(/rgba?\([^)]*\)|#[0-9a-fA-F]{3,8}\b/g) ?? []).toEqual([]);
  });

  it.each(Object.entries(sheets))("%s takes every radius from a variable", (_, sheet) => {
    const radii = [...sheet.matchAll(/border-radius:\s*([^;]+);/g)].map((match) => match[1] ?? "");
    expect(
      radii.filter(
        (value) => value !== "50%" && value !== "var(--r)" && !value.startsWith("var(--r-"),
      ),
    ).toEqual([]);
  });
});

describe("the board, as the mockup draws it", () => {
  it.each([
    [".card .badge", "border-radius", "var(--r-pill)"],
    [".card .badge", "align-items", "center"],
    [".refusal-icon", "color", "var(--danger)"],
    [".refusal-icon", "background", "var(--p0-tint)"],
    [".refusal-icon", "border-radius", "var(--r-tile)"],
  ])("%s { %s: %s }", (selector, property, value) => {
    expect(declarations(kanban, selector)[property]).toBe(value);
  });
});

describe("the design audit of the board", () => {
  it.each([
    [".card", "background", "var(--card)", kanban],
    [".card:hover", "background", "var(--card-hover)", kanban],
    [".column", "border", "1px solid var(--line-faint)", kanban],
    [".frame-main:has(> .board)", "height", "calc(100vh - 32px)", kanban],
    [".board", "flex", "1 1 auto", kanban],
    [".column", "max-height", "100%", kanban],
    [".column", "flex", "1 1 244px", kanban],
    [".column", "min-width", "244px", kanban],
    [".column", "max-width", "320px", kanban],
    [".card.lifted", "box-shadow", "var(--lift)", kanban],
    [".refusal", "box-shadow", "var(--lift)", kanban],
    [".card .badge", "color", "var(--text-dim)", kanban],
    [".card .badge", "background", "var(--fill-3)", kanban],
    [".card .badge.waiting", "color", "var(--status-in_review-text)", kanban],
    [".card .badge.waiting", "background", "var(--fill-3)", kanban],
    [".card-labels li", "background", "var(--fill-3)", kanban],
    [".form .check-list label", "flex", "none", others],
    [".cards", "overflow-y", "auto", kanban],
    [".cards", "min-height", "0", kanban],
    [".cards", "scrollbar-width", "none", kanban],
    [".sort-menu select", "background", "var(--panel)", kanban],
    [".sort-menu select", "border", "1px solid transparent", kanban],
    [".card[data-readonly]", "cursor", "default", kanban],
    [".toolbar", "border-bottom", "1px dotted var(--line-strong)", kanban],
    [".column", "background", "var(--s1)", kanban],
    [".column h2", "text-transform", "uppercase", kanban],
    [".board", "margin", "-8px", kanban],
    [".column h2", "display", "block", kanban],
    [".task-page .task-title h1", "display", "block", taskCss],
    [".tree-link .sub", "flex", "none", taskCss],
    [".view-tabs", "margin-right", "auto", kanban],
    [".menu-panel", "grid-template-columns", "repeat(2, minmax(0, 1fr))", kanban],
    [".menu-panel", "right", "0", kanban],
    [".menu-panel input", "accent-color", "var(--accent)", kanban],
    ['.menu > .btn[data-active="true"]', "background", "var(--fill-3)", kanban],
    [".task-table", "min-width", "660px", kanban],
    [".task-table .card-labels li", "white-space", "nowrap", kanban],
    [".column header", "padding", "0 12px", kanban],
    [".project-meta .value", "max-width", "40ch", kanban],
    [".refusal strong", "color", "var(--text)", kanban],
    [".refusal-text > span:not(.refusal-gate)", "color", "var(--text-soft)", kanban],
    ['.card[data-status="cancelled"] .card-title', "color", "var(--text-dim)", kanban],
    [".card .avatar", "width", "20px", kanban],
    [".card-labels li", "padding", "2px 8px", kanban],
    [".column-count", "font-variant-numeric", "tabular-nums", kanban],
    [".card-criteria", "font-variant-numeric", "tabular-nums", kanban],
    [".card-criteria .meter", "flex-wrap", "wrap", kanban],
    [".counts", "font-variant-numeric", "tabular-nums", css],
    [".side-meta", "font-variant-numeric", "tabular-nums", shell],
    ['.counts li[data-zero="true"]', "color", "var(--dim)", css],
    ['.counts li[data-zero="false"]', "color", "var(--text)", css],
  ])("%s { %s: %s }", (selector, property, value, sheet) => {
    expect(declarations(sheet, selector)[property]).toBe(value);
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

describe("the sidebar on a narrow window", () => {
  it("hides below 900 px", () => {
    expect(shell).toMatch(/@media \(max-width: 900px\)\s*\{\s*\.sidebar\s*\{\s*display: none;/);
  });
});

describe("the owner's flat design (spec, amendment of 2026-12-03)", () => {
  const sheets = {
    "theme.css": css,
    "shell.css": shell,
    "login.css": login,
    "ui.css": ui,
    "kanban.css": kanban,
  };

  it.each(Object.entries(sheets).filter(([name]) => name !== "theme.css" && name !== "ui.css"))(
    "%s draws no gradient, blur or glow",
    (_, sheet) => {
      expect(sheet).not.toMatch(/gradient\(|backdrop-filter|--glow|--glass/);
    },
  );

  it.each([
    [".surface", "background", "var(--s1)", css],
    [".surface", "border", "1px solid var(--line)", css],
    [".surface", "box-shadow", undefined, css],
    [".login", "background", "var(--ground)", login],
    [".login-tile", "box-shadow", undefined, login],
    [".brand-tile", "box-shadow", undefined, shell],
    [".page-title h1", "font-weight", "500", shell],
    [".page-title h1", "letter-spacing", "-0.01em", shell],
    [".login-head h1", "font-weight", "500", login],
    [".dialog h2", "text-transform", "uppercase", ui],
    [".side-label", "font-size", "var(--size-small)", shell],
    [".side-label", "font-weight", "500", shell],
    [".side-label", "text-transform", undefined, shell],
    [".side-label", "letter-spacing", undefined, shell],
    [".sidebar", "gap", "24px", shell],
    [".side-label", "padding", "0 12px 8px", shell],
    [".btn", "border-radius", "var(--r)", css],
    [".login-submit", "border-radius", "var(--r-button)", login],
  ])("%s { %s: %s }", (selector, property, value, sheet) => {
    expect(Object.keys(declarations(sheet, selector))).not.toHaveLength(0);
    expect(declarations(sheet, selector)[property]).toBe(value);
  });

  it("has one dim text grey", () => {
    expect(css).not.toContain("--text-faint");
  });

  it("keeps colour for the urgent priorities: P2 and P3 are the same grey", () => {
    expect(variable("p2")).toBe(variable("p3"));
    expect(variable("p2-tint")).toBe(variable("p3-tint"));
    expect(variable("p0")).not.toBe(variable("p3"));
    expect(variable("p1")).not.toBe(variable("p3"));
  });

  it.each(Object.entries(sheets))("%s spaces on a 4 px grid (hairlines aside)", (_, sheet) => {
    const spacing = /^\s*(?:gap|row-gap|column-gap|padding|margin)(?:-[a-z]+)*:\s*([^;]+);/gm;
    const off = [...sheet.matchAll(spacing)].filter((match) =>
      [...(match[1] ?? "").matchAll(/(\d+(?:\.\d+)?)px/g)].some((px) => {
        const size = Number(px[1]);
        return size > 2 && size % 4 !== 0;
      }),
    );
    expect(off.map((match) => match[0].trim())).toEqual([]);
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

describe("keyboard and contrast", () => {
  it("draws one focus ring on every control", () => {
    const ring = /(?:^|\n):focus-visible\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(ring).toContain("outline: 2px solid var(--text);");
    expect(ring).toContain("outline-offset: 2px;");
  });

  it("edges an empty slot at 3:1 or better against the panel", () => {
    expect(contrast(variable("dim") ?? "", variable("s1") ?? "")).toBeGreaterThanOrEqual(3);
    expect(dashboard).toMatch(/\.slots i\s*\{[^}]*border: 1px solid var\(--dim\)/);
  });
});

describe("the assignee control", () => {
  it("sits in its row: a small selector, not a full-width field", () => {
    const rule = /\.assigning \.field\s*\{([^}]*)\}/.exec(taskCss)?.[1] ?? "";
    expect(rule).toContain("width: auto;");
    expect(rule).toContain("min-height: 32px;");
  });
});
