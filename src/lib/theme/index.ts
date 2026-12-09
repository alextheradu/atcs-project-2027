/**
 * Color themes. A theme is a block of tokens in `src/app/globals.css` under `[data-theme="<id>"]`, and the
 * choice is kept in this browser only (localStorage), never on the account. Pure: no framework imports.
 */

export interface Theme {
  id: string;
  label: string;
  /** Whether the palette is light or dark, for the group it is listed under. */
  scheme: "dark" | "light";
}

export const THEMES = [
  { id: "dark", label: "Dark", scheme: "dark" },
  { id: "amoled", label: "AMOLED", scheme: "dark" },
  { id: "mocha", label: "Catppuccin Mocha", scheme: "dark" },
  { id: "macchiato", label: "Catppuccin Macchiato", scheme: "dark" },
  { id: "frappe", label: "Catppuccin Frappe", scheme: "dark" },
  { id: "tokyo-night", label: "Tokyo Night", scheme: "dark" },
  { id: "nord", label: "Nord", scheme: "dark" },
  { id: "dracula", label: "Dracula", scheme: "dark" },
  { id: "gruvbox", label: "Gruvbox", scheme: "dark" },
  { id: "rose-pine", label: "Rose Pine", scheme: "dark" },
  { id: "light", label: "Light", scheme: "light" },
  { id: "latte", label: "Catppuccin Latte", scheme: "light" },
  { id: "solarized-light", label: "Solarized Light", scheme: "light" },
] as const satisfies readonly Theme[];

export type ThemeId = (typeof THEMES)[number]["id"];
/** What the student picked. "system" follows the device's light or dark setting. */
export type ThemeChoice = ThemeId | "system";

export const DEFAULT_THEME: ThemeId = "dark";
export const THEME_KEY = "pcp:theme";
/** Fired on `window` when the choice changes in this tab. Other tabs hear the `storage` event. */
export const THEME_EVENT = "pcp:theme";

const IDS: readonly string[] = THEMES.map((t) => t.id);

/** Anything unknown, such as a theme that was removed, falls back to the default. */
export const parseChoice = (v: unknown): ThemeChoice => (v === "system" || (typeof v === "string" && IDS.includes(v)) ? (v as ThemeChoice) : DEFAULT_THEME);

export const resolveTheme = (choice: ThemeChoice, deviceIsLight: boolean): ThemeId => (choice === "system" ? (deviceIsLight ? "light" : "dark") : choice);

/**
 * Runs as the first thing in the body, before the first paint, so a saved theme never flashes the default first.
 * It sets `data-theme` on `<html>`, keeps the browser's toolbar color in step, and applies again when the
 * device switches between light and dark or another tab changes the choice. Kept in step with
 * `parseChoice` and `resolveTheme` by a test.
 */
export const THEME_SCRIPT = `(function(){try{var d=document.documentElement,k=${JSON.stringify(THEME_KEY)},ids=${JSON.stringify(IDS)},m=matchMedia("(prefers-color-scheme: light)");function a(){var c=null;try{c=localStorage.getItem(k)}catch(e){}var t=c==="system"?(m.matches?"light":"dark"):(ids.indexOf(c)>-1?c:${JSON.stringify(DEFAULT_THEME)});d.setAttribute("data-theme",t);var b=getComputedStyle(d).getPropertyValue("--bg").trim(),x=document.querySelector('meta[name="theme-color"]');if(x&&b)x.setAttribute("content",b)}a();m.addEventListener("change",a);addEventListener("storage",function(e){if(e.key===k)a()});addEventListener(${JSON.stringify(THEME_EVENT)},a);document.addEventListener("DOMContentLoaded",a)}catch(e){}})()`;
