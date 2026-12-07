import indexHtml from "../index.html?raw";
import agents from "./features/agents/agents.css?raw";
import dashboard from "./features/dashboard/dashboard.css?raw";
import kanban from "./features/kanban/kanban.css?raw";
import login from "./features/login/login.css?raw";
import search from "./features/search/search.css?raw";
import shell from "./features/shell/shell.css?raw";
import taskCss from "./features/task/task.css?raw";
import main from "./main.tsx?raw";
import css from "./theme.css?raw";
import ui from "./ui/ui.css?raw";

const STATUSES = ["proposed", "backlog", "ready", "in_progress", "in_review", "done", "cancelled"];

const VARIABLES = [
  "ground",
  "panel",
  "fill-1",
  "fill-2",
  "fill-3",
  "line",
  "text",
  "text-dim",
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
  "r-button",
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
  };

  it.each(Object.entries(sheets))("%s writes no colour of its own", (_, sheet) => {
    expect(sheet.match(/rgba?\([^)]*\)|#[0-9a-fA-F]{3,8}\b/g) ?? []).toEqual([]);
  });

  it.each(Object.entries(sheets))("%s takes every radius from a variable", (_, sheet) => {
    const radii = [...sheet.matchAll(/border-radius:\s*([^;]+);/g)].map((match) => match[1] ?? "");
    expect(radii.filter((value) => value !== "50%" && !value.startsWith("var(--r-"))).toEqual([]);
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
    ["card", "#1f2025"],
    ["card-hover", "#25262b"],
    ["line-faint", "rgba(255, 255, 255, 0.05)"],
  ])("--%s is %s", (name, value) => {
    expect(variable(name)).toBe(value);
  });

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
    [".card .badge", "background", "var(--fill-2)", kanban],
    [".card .badge.waiting", "color", "var(--status-in_review-text)", kanban],
    [".card .badge.waiting", "background", "var(--status-in_review-tint)", kanban],
    [".cards", "overflow-y", "auto", kanban],
    [".cards", "min-height", "0", kanban],
    [".cards", "scrollbar-width", "none", kanban],
    [".sort-menu select", "background", "var(--panel)", kanban],
    [".sort-menu select", "border", "1px solid transparent", kanban],
    [".card[data-readonly]", "cursor", "default", kanban],
    [".toolbar", "border-bottom", "1px solid var(--line)", kanban],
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
    [".counts", "font-variant-numeric", "tabular-nums", css],
    [".side-meta", "font-variant-numeric", "tabular-nums", shell],
    [".counts li[data-status]::before", "border-radius", "50%", css],
    ['.counts li[data-zero="true"]', "color", "var(--text-dim)", css],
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

describe("the owner's flat design (spec, amendment of 2026-12-03)", () => {
  const sheets = {
    "theme.css": css,
    "shell.css": shell,
    "login.css": login,
    "ui.css": ui,
    "kanban.css": kanban,
  };

  it.each(Object.entries(sheets))("%s draws no gradient, blur or glow", (_, sheet) => {
    expect(sheet).not.toMatch(/gradient\(|backdrop-filter|--glow|--glass/);
  });

  it.each([
    ["panel", "#141519"],
    ["line", "rgba(255, 255, 255, 0.08)"],
    ["brand-fill", "var(--accent)"],
    ["link", "#f5f5f7"],
    ["size-title", "36px"],
    ["r-button", "10px"],
  ])("--%s is %s", (name, value) => {
    expect(variable(name)).toBe(value);
  });

  it.each([
    ["body", "background", "var(--ground)", css],
    [".surface", "background", "var(--panel)", css],
    [".surface", "border", "1px solid var(--line)", css],
    [".surface", "box-shadow", undefined, css],
    [".login", "background", "var(--ground)", login],
    [".login-tile", "box-shadow", undefined, login],
    [".brand-tile", "box-shadow", undefined, shell],
    [".page-title h1", "font-weight", "500", shell],
    [".page-title h1", "letter-spacing", "-0.01em", shell],
    [".login-head h1", "font-weight", "500", login],
    [".panel h2", "font-weight", "500", css],
    [".dialog h2", "font-weight", "500", ui],
    [".side-label", "font-size", "var(--size-small)", shell],
    [".side-label", "font-weight", "500", shell],
    [".side-label", "text-transform", undefined, shell],
    [".side-label", "letter-spacing", undefined, shell],
    [".sidebar", "gap", "24px", shell],
    [".side-label", "padding", "0 12px 8px", shell],
    ["a", "color", "var(--link)", css],
    ["a", "text-decoration", "underline", css],
    [".btn", "border-radius", "var(--r-button)", css],
    [".login-submit", "border-radius", "var(--r-button)", login],
  ])("%s { %s: %s }", (selector, property, value, sheet) => {
    expect(Object.keys(declarations(sheet, selector))).not.toHaveLength(0);
    expect(declarations(sheet, selector)[property]).toBe(value);
  });

  it("has one dim text grey: the fainter one was merged into it", () => {
    expect(css).not.toContain("--text-faint");
    expect(variable("text-dim")).toBe("rgba(235, 235, 245, 0.62)");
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
    expect(ring).toContain("outline: 2px solid var(--focus);");
    expect(ring).toContain("outline-offset: 2px;");
    expect(variable("focus")).toBeDefined();
  });

  it("edges an empty slot at 3:1 or better against the panel", () => {
    expect(contrast(variable("slot-edge") ?? "", variable("panel") ?? "")).toBeGreaterThanOrEqual(
      3,
    );
    expect(dashboard).toMatch(/\.slots i\s*\{[^}]*border: 1px solid var\(--slot-edge\)/);
  });
});

describe("the assignee control", () => {
  it("sits in its row: a small selector, not a full-width field", () => {
    const rule = /\.assigning \.field\s*\{([^}]*)\}/.exec(taskCss)?.[1] ?? "";
    expect(rule).toContain("width: auto;");
    expect(rule).toContain("min-height: 32px;");
  });
});
