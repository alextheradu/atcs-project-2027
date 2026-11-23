"use client";

import { useEffect } from "react";

/**
 * Sets `data-hydrated` on <html> once React has hydrated the page. Next fires the `load` event before it calls
 * `hydrateRoot` (it still decodes the server payload), and a click in that gap is lost. Browser tests wait for
 * this mark after every full page load (`e2e/fixtures.ts`). It changes nothing for people using the app.
 */
export function HydrationMark() {
  useEffect(() => {
    document.documentElement.dataset.hydrated = "";
  }, []);
  return null;
}
