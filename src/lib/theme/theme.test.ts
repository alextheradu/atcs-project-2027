import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { DEFAULT_THEME, THEMES, THEME_KEY, THEME_SCRIPT, parseChoice, resolveTheme } from "./index";

const css = readFileSync(path.resolve("src/app/globals.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** Every declaration that applies to one theme: the blocks whose selector list names it, in file order. */
function tokens(id: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = m[1].split(",").map((s) => s.trim());
    if (!selectors.includes(`[data-theme="${id}"]`)) continue;
    for (const d of m[2].matchAll(/(--[a-z0-9-]+|color-scheme):\s*([^;]+);/g)) out[d[1]] = d[2].trim();
  }
  return out;
}

const SUBJECTS = ["english", "math", "science", "social", "language", "pe", "arts", "life", "finlit", "elective"];
const REQUIRED = [
  "--bg", "--fill", "--fill-2", "--fill-3", "--fg", "--muted", "--dim", "--line", "--line-strong", "--line-hover",
  "--accent", "--accent-hover", "--accent-lip", "--accent-fg", "--accent-ink", "--green", "--yellow", "--orange", "--red",
  ...SUBJECTS.map((s) => `--subject-${s}-ink`),
];

const channel = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luminance = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * channel(((n >> 16) & 255) / 255) + 0.7152 * channel(((n >> 8) & 255) / 255) + 0.0722 * channel((n & 255) / 255);
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe("theme palettes", () => {
  it.each(THEMES.map((t) => [t.id, t.scheme] as const))("%s defines every color as a hex value and says it is %s", (id, scheme) => {
    const t = tokens(id);
    for (const name of REQUIRED) expect(t[name], `${id} ${name}`).toMatch(/^#[0-9a-f]{6}$/);
    expect(t["color-scheme"]).toBe(scheme);
    expect(luminance(t["--bg"]) > 0.5).toBe(scheme === "light");
  });
  it.each(THEMES.map((t) => t.id))("%s keeps text readable", (id) => {
    const t = tokens(id);
    expect(contrast(t["--fg"], t["--bg"]), "text on the page").toBeGreaterThanOrEqual(7);
    expect(contrast(t["--fg"], t["--fill-3"]), "text on the darkest block").toBeGreaterThanOrEqual(4.5);
    expect(contrast(t["--muted"], t["--bg"]), "secondary text").toBeGreaterThanOrEqual(4.5);
    expect(contrast(t["--muted"], t["--fill"]), "secondary text on a block").toBeGreaterThanOrEqual(4.5);
    expect(contrast(t["--accent-ink"], t["--bg"]), "link text").toBeGreaterThanOrEqual(4.5);
    expect(contrast(t["--accent-fg"], t["--accent"]), "text on a primary button").toBeGreaterThanOrEqual(4.5);
    for (const c of ["--green", "--yellow", "--orange", "--red"]) expect(contrast(t[c], t["--bg"]), `status ${c}`).toBeGreaterThanOrEqual(4.5);
    // A tile is the page tinted a little with the ink, so the ink on the page is the harder case to pass.
    for (const s of SUBJECTS) expect(contrast(t[`--subject-${s}-ink`], t["--bg"]), `subject ${s}`).toBeGreaterThanOrEqual(4.5);
  });
  it("has no theme block the picker does not list", () => {
    const inCss = new Set([...css.matchAll(/\[data-theme="([a-z-]+)"\]/g)].map((m) => m[1]));
    expect([...inCss].sort()).toEqual(THEMES.map((t) => t.id).sort());
  });
});

describe("the saved choice", () => {
  it("accepts every theme and the device option, and falls back for anything else", () => {
    for (const t of THEMES) expect(parseChoice(t.id)).toBe(t.id);
    expect(parseChoice("system")).toBe("system");
    for (const bad of [null, undefined, "", "neon", 3, "<script>"]) expect(parseChoice(bad)).toBe(DEFAULT_THEME);
  });
  it("follows the device only when asked to", () => {
    expect(resolveTheme("system", true)).toBe("light");
    expect(resolveTheme("system", false)).toBe("dark");
    expect(resolveTheme("mocha", true)).toBe("mocha");
  });
});

describe("the script that runs before the first paint", () => {
  function run(stored: string | null, deviceIsLight = false) {
    const attrs: Record<string, string> = {};
    const meta = { content: "" };
    const sandbox = {
      localStorage: { getItem: (k: string) => (k === THEME_KEY ? stored : null) },
      matchMedia: () => ({ matches: deviceIsLight, addEventListener() {} }),
      addEventListener() {},
      getComputedStyle: () => ({ getPropertyValue: () => " #123456 " }),
      document: {
        documentElement: { setAttribute: (k: string, v: string) => { attrs[k] = v; } },
        querySelector: () => ({ setAttribute: (_k: string, v: string) => { meta.content = v; } }),
        addEventListener() {},
      },
    };
    vm.runInNewContext(THEME_SCRIPT, sandbox);
    return { theme: attrs["data-theme"], color: meta.content };
  }
  it("applies the same theme the picker would show", () => {
    for (const stored of [...THEMES.map((t) => t.id), "system", null, "neon"]) {
      for (const light of [true, false]) expect(run(stored, light).theme).toBe(resolveTheme(parseChoice(stored), light));
    }
  });
  it("sets the browser toolbar color to the page color", () => {
    expect(run("mocha").color).toBe("#123456");
  });
});
