"use client";

/**
 * The browser offers its install prompt once per page load, usually before the student has opened Settings.
 * The root layout keeps the event here so the Install button works whichever page loaded first.
 */
export type InstallPrompt = Event & { prompt: () => Promise<void> };

let saved: InstallPrompt | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

/** Called once from the root layout. Returns the cleanup. */
export function watchInstallPrompt(): () => void {
  const onPrompt = (e: Event) => { e.preventDefault(); saved = e as InstallPrompt; tell(); };
  const onInstalled = () => { saved = null; tell(); };
  window.addEventListener("beforeinstallprompt", onPrompt);
  window.addEventListener("appinstalled", onInstalled);
  return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); };
}

export const subscribeInstall = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const getInstall = () => saved;
/** A prompt can be shown once. Drop it after use. */
export const clearInstall = () => { saved = null; tell(); };
