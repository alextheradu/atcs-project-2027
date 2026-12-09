"use client";

import { useSyncExternalStore } from "react";
import { Check } from "lucide-react";
import { Section } from "@/components/ui/page";
import { DEFAULT_THEME, THEMES, THEME_EVENT, THEME_KEY, parseChoice, type ThemeChoice } from "@/lib/theme";
import { cn } from "@/lib/utils";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(THEME_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(THEME_EVENT, onChange);
  };
}
const read = (): ThemeChoice => {
  try { return parseChoice(window.localStorage.getItem(THEME_KEY)); } catch { return DEFAULT_THEME; }
};

/** Saved on this device. The script from the root layout hears the event and repaints the page. */
function choose(choice: ThemeChoice) {
  try { window.localStorage.setItem(THEME_KEY, choice); } catch { /* Private browsing: the theme lasts until the page is closed. */ }
  window.dispatchEvent(new Event(THEME_EVENT));
}

/** A small picture of the Board in one theme. `data-theme` scopes that theme's colors to this element. */
function Preview({ theme, className }: { theme: string; className?: string }) {
  return (
    <span data-theme={theme} aria-hidden className={cn("flex h-full flex-col gap-1.5 bg-bg p-2.5", className)}>
      <span className="flex items-center gap-1.5">
        <span className="h-1.5 w-8 rounded-full bg-fg" />
        <span className="h-1.5 w-5 rounded-full bg-muted" />
        <span className="ml-auto h-3 w-6 rounded-full bg-accent" />
      </span>
      <span className="grid flex-1 grid-cols-3 gap-1">
        {(["english", "math", "science", "social", "language", "arts"] as const).map((s) => (
          <span key={s} className={`subject-${s} flex items-center rounded-[5px] bg-[var(--tile-fill)] px-1.5 text-[var(--tile-ink)]`}>
            <span className="h-1 w-full rounded-full bg-current opacity-80" />
          </span>
        ))}
      </span>
    </span>
  );
}

function Option({ choice, label, active, children }: { choice: ThemeChoice; label: string; active: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={() => choose(choice)}
      className="group/theme space-y-1.5 text-left"
    >
      <span className={cn("relative block h-[72px] overflow-hidden rounded-[12px] outline outline-2 outline-offset-2 transition-[outline-color]", active ? "outline-accent" : "outline-transparent group-hover/theme:outline-line-strong")}>
        {children}
        {active && (
          <span className="absolute bottom-1.5 right-1.5 grid size-5 place-content-center rounded-full bg-accent text-accent-fg">
            <Check size={13} strokeWidth={3} aria-hidden />
          </span>
        )}
      </span>
      <span className={cn("block text-[13px]", active ? "font-semibold text-fg" : "text-muted")}>{label}</span>
    </button>
  );
}

const GROUPS = [
  { title: "Dark", themes: THEMES.filter((t) => t.scheme === "dark") },
  { title: "Light", themes: THEMES.filter((t) => t.scheme === "light") },
];

export function ThemePicker() {
  const choice = useSyncExternalStore(subscribe, read, () => DEFAULT_THEME);
  return (
    <Section split title="Appearance" description="Pick a theme." hint="The theme is saved in this browser, not on your account, so each device can have its own. Printing a plan is always black on white.">
      <div role="radiogroup" aria-label="Theme" className="space-y-6">
        {GROUPS.map((g, i) => (
          <div key={g.title} className="space-y-2.5">
            <p className="text-[13px] text-muted">{g.title}</p>
            <div className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3 xl:grid-cols-4">
              {i === 0 && (
                <Option choice="system" label="Match device" active={choice === "system"}>
                  <span aria-hidden className="grid h-full grid-cols-2">
                    <Preview theme="dark" />
                    <Preview theme="light" />
                  </span>
                </Option>
              )}
              {g.themes.map((t) => (
                <Option key={t.id} choice={t.id} label={t.label} active={choice === t.id}>
                  <Preview theme={t.id} />
                </Option>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}
