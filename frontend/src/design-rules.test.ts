/** The rules of docs/design/DESIGN-SYSTEM.md, read from every stylesheet as text. */
const files = import.meta.glob<string>("./**/*.css", {
  query: "?raw",
  import: "default",
  eager: true,
});

const THEME = "./theme.css";
const REDUCED = /@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*?\n\}/g;

/** Without comments; the theme also without its token block, the one place for literal values. */
const sheets = Object.entries(files).map(([path, text]) => {
  const rules = path === THEME ? text.slice(text.indexOf("\n}\n") + 3) : text;
  return [path, rules.replace(/\/\*[\s\S]*?\*\//g, "")] as const;
});

const tokens = new Set(
  [...(files[THEME] ?? "").matchAll(/^\s*--([a-z0-9_-]+):/gm)].map((match) => match[1] ?? ""),
);

/** Every declaration of these properties, as "selector { property: value }". */
function declared(sheet: string, property: RegExp): string[] {
  return [...sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, selector = "", body = ""]) =>
    body
      .split(";")
      .map((line) => line.trim().replace(/\s+/g, " "))
      .filter((line) => property.test(line.split(":")[0] ?? ""))
      .map((line) => `${selector.trim().replace(/\s+/g, " ")} { ${line} }`),
  );
}

it("reads every stylesheet", () => {
  expect(sheets.map(([path]) => path)).toEqual(
    expect.arrayContaining([THEME, "./ui/ui.css", "./features/dashboard/dashboard.css"]),
  );
});

it("gives a value one name: no token is an alias of another", () => {
  const block = (files[THEME] ?? "").split("\n}\n")[0] ?? "";
  expect(block.match(/--[a-z0-9_-]+:\s*var\(--[^)]*\);/g) ?? []).toEqual([]);
});

describe.each(sheets)("%s", (_, sheet) => {
  it("uses only tokens that exist", () => {
    const used = [...sheet.matchAll(/var\(--([a-z0-9_-]+)/g)].map((match) => match[1] ?? "");
    expect(used.filter((name) => !tokens.has(name))).toEqual([]);
  });

  it("writes no literal color", () => {
    expect(sheet.match(/#[0-9a-fA-F]{3,8}\b(?=[^{}]*[;}])|\b(?:rgb|hsl)a?\(/g) ?? []).toEqual([]);
  });

  it("rounds with the one radius, or draws a circle", () => {
    const odd = declared(sheet, /^border(-[a-z]+)*-radius$/).filter(
      (rule) => !/: (var\(--r\)|50%|0) \}$/.test(rule),
    );
    expect(odd).toEqual([]);
  });

  it("casts a shadow only under what floats", () => {
    // An inset shadow is a drawn edge, and the ring of a focused field is a focus mark.
    const odd = declared(sheet, /^box-shadow$/).filter(
      (rule) =>
        !/box-shadow: inset /.test(rule) &&
        !/^(\.toast|\.refusal|\.card\.lifted) \{ box-shadow: var\(--lift\) \}$/.test(rule) &&
        rule !== ".field:focus-visible { box-shadow: 0 0 0 3px var(--ring) }",
    );
    expect(odd).toEqual([]);
  });

  it("has no blur, and gradients only where they draw dots, lines or masks", () => {
    expect(sheet).not.toMatch(/blur\(|backdrop-filter/);
    const drawn = [
      "body",
      "a",
      ".btn.busy::after",
      "from",
      "to",
      ".st.in_progress::before, .sd.in_progress",
      ".st.cancelled::before, .sd.cancelled",
      ".dialog::before, .panel::before",
      ".dialog-backdrop",
    ];
    const painted = declared(sheet, /./)
      .filter((rule) => rule.includes("gradient("))
      .map((rule) => rule.split(" { ")[0] ?? "");
    expect(painted.filter((selector) => !drawn.includes(selector))).toEqual([]);
  });

  it("times every motion with a token, except the busy button", () => {
    const odd = declared(sheet.replace(REDUCED, ""), /^(transition|animation)(-[a-z]+)*$/).filter(
      (rule) => /\d(ms|s)\b/.test(rule) || /cubic-bezier/.test(rule),
    );
    expect(odd.filter((rule) => !rule.startsWith(".btn.busy::after {"))).toEqual([]);
  });
});
