"use client";

import { useEffect } from "react";
import { watchInstallPrompt } from "./pwa-install";

/** Registers the service worker once the page has loaded, and keeps the install prompt for Settings. */
export function PwaRegister() {
  useEffect(() => watchInstallPrompt(), []);
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const go = () => navigator.serviceWorker.register("/sw.js").catch(() => {});
    if (document.readyState === "complete") go();
    else window.addEventListener("load", go, { once: true });
  }, []);
  return null;
}
