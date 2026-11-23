"use client";

import { useEffect } from "react";

// Pages a signed-out visitor can open. A tab that started anywhere else was signed in at some point.
const PUBLIC_PATHS = new Set(["/", "/privacy", "/terms"]);

/**
 * On the sign-in page: if this tab started on a signed-in page, reload it once. A session that ends without the
 * Sign out button (it expired, or an admin deleted the account) lands here through a soft navigation, and Next
 * keeps recent pages mounted but hidden for Back. Computers at school are shared, so the last student's pages and
 * half-typed text must not stay in the tab. The reload starts on "/", so it never repeats.
 */
export function FreshDocument() {
  useEffect(() => {
    const [entry] = performance.getEntriesByType("navigation");
    if (!entry) return;
    if (!PUBLIC_PATHS.has(new URL(entry.name).pathname)) window.location.replace(window.location.href);
  }, []);
  return null;
}
