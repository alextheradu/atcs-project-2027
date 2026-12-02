"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { endSession } from "@/lib/account/actions";
import {
  IDLE_TIMEOUT_MS,
  IDLE_WARN_MS,
  INTERNAL_NAV_WINDOW_MS,
  OAUTH_RETURN_COOKIE,
  SERVER_KEEPALIVE_MS,
  SIGNING_OUT_EVENT,
  TAB_CLAIMED_COOKIE,
  TAB_INTERNAL_UNTIL_KEY,
  TAB_LAST_ACTIVITY_KEY,
  TAB_LEFT_AT_KEY,
  TAB_OAUTH_PENDING_KEY,
  TAB_SESSION_KEY,
  clearTabStorage,
  evaluatePersistedReturn,
  evaluateTabEntry,
  parseStoredNumber,
  readCookieValue,
  type SessionEndReason,
} from "@/lib/auth/tab-session";
import { clearDrafts } from "@/lib/drafts/store";
import { dropPush } from "@/lib/notify/drop-push";

function setCookie(name: string, value: string) {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/; SameSite=Lax${secure}`;
}

function deleteCookie(name: string) {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${name}=; path=/; max-age=0; SameSite=Lax${secure}`;
}

function getNavType(): PerformanceNavigationTiming["type"] | undefined {
  const entry = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  return entry?.type;
}

function isSameOriginReferrer(): boolean {
  if (!document.referrer) return false;
  try {
    return new URL(document.referrer).origin === window.location.origin;
  } catch {
    return false;
  }
}

/**
 * Cleans up a stale server session when a returning user lands on "/" with an already-used session cookie.
 */
export function EndStaleSession() {
  useEffect(() => {
    clearDrafts(() => window.sessionStorage);
    clearTabStorage(() => window.sessionStorage);
    deleteCookie(TAB_CLAIMED_COOKIE);
    deleteCookie(OAUTH_RETURN_COOKIE);
    void endSession().catch(() => {});
  }, []);
  return null;
}

/**
 * Guards every signed-in tab:
 * - Refreshing or following in-app links stays signed in.
 * - Opening the site in a new tab, leaving for another site, or sitting idle ends the session cleanly.
 */
export function SessionGuard({ sessionId }: { sessionId: string }) {
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const signingOutRef = useRef(false);
  const warningOpenRef = useRef(false);
  const lastActivityRef = useRef<number>(0);
  const lastKeepaliveRef = useRef<number>(0);

  useEffect(() => {
    warningOpenRef.current = secondsLeft !== null;
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (secondsLeft !== null && !dialog.open) dialog.showModal();
    else if (secondsLeft === null && dialog.open) dialog.close();
  }, [secondsLeft]);

  async function terminate(reason: SessionEndReason | "signed-out") {
    if (signingOutRef.current) return;
    signingOutRef.current = true;
    document.documentElement.style.visibility = "hidden";
    await dropPush();
    clearDrafts(() => window.sessionStorage);
    clearTabStorage(() => window.sessionStorage);
    deleteCookie(TAB_CLAIMED_COOKIE);
    deleteCookie(OAUTH_RETURN_COOKIE);
    try {
      await endSession();
    } catch {}
    window.location.replace(reason === "signed-out" ? "/" : `/?reason=${reason}`);
  }

  useEffect(() => {
    const storage = window.sessionStorage;
    const now = Date.now();
    const oauthReturn = readCookieValue(document.cookie, OAUTH_RETURN_COOKIE) === "1";
    const oauthPending = oauthReturn || storage.getItem(TAB_OAUTH_PENDING_KEY) === "1";
    const storedLastActivity = parseStoredNumber(storage.getItem(TAB_LAST_ACTIVITY_KEY));

    const decision = evaluateTabEntry({
      sessionId,
      tabSessionId: storage.getItem(TAB_SESSION_KEY),
      claimedSessionId: readCookieValue(document.cookie, TAB_CLAIMED_COOKIE),
      oauthPending,
      internalNavUntil: parseStoredNumber(storage.getItem(TAB_INTERNAL_UNTIL_KEY)),
      leftAt: parseStoredNumber(storage.getItem(TAB_LEFT_AT_KEY)),
      lastActivityAt: storedLastActivity,
      navType: getNavType(),
      sameOriginReferrer: isSameOriginReferrer(),
      now,
      navStart: performance.timeOrigin,
    });

    if (decision === "end-left" || decision === "end-timeout") {
      void terminate(decision === "end-timeout" ? "timeout" : "left");
      return;
    }

    storage.setItem(TAB_SESSION_KEY, sessionId);
    setCookie(TAB_CLAIMED_COOKIE, sessionId);
    storage.removeItem(TAB_LEFT_AT_KEY);
    storage.removeItem(TAB_INTERNAL_UNTIL_KEY);
    storage.removeItem(TAB_OAUTH_PENDING_KEY);
    if (oauthReturn) deleteCookie(OAUTH_RETURN_COOKIE);

    const initialActivity = decision === "claim" || storedLastActivity === null ? now : storedLastActivity;
    lastActivityRef.current = initialActivity;
    lastKeepaliveRef.current = now;
    storage.setItem(TAB_LAST_ACTIVITY_KEY, String(initialActivity));

    const onSigningOut = () => {
      signingOutRef.current = true;
    };

    const recordActivity = () => {
      if (signingOutRef.current || warningOpenRef.current) return;
      const t = Date.now();
      if (t - lastActivityRef.current < 5000) return;
      lastActivityRef.current = t;
      storage.setItem(TAB_LAST_ACTIVITY_KEY, String(t));
    };

    const markInternalNav = () => {
      if (signingOutRef.current) return;
      storage.setItem(TAB_INTERNAL_UNTIL_KEY, String(Date.now() + INTERNAL_NAV_WINDOW_MS));
    };

    const onDocumentClick = (e: MouseEvent) => {
      const target = e.target instanceof Element ? e.target.closest("a[href]") : null;
      if (!target) return;
      const href = target.getAttribute("href");
      if (!href) return;
      try {
        if (new URL(href, window.location.href).origin === window.location.origin) {
          markInternalNav();
        }
      } catch {}
    };

    const onPageHide = () => {
      if (signingOutRef.current) return;
      storage.setItem(TAB_LEFT_AT_KEY, String(Date.now()));
    };

    const onPageShow = (e: PageTransitionEvent) => {
      if (!e.persisted || signingOutRef.current) return;
      const persistedDecision = evaluatePersistedReturn({
        internalNavUntil: parseStoredNumber(storage.getItem(TAB_INTERNAL_UNTIL_KEY)),
        leftAt: parseStoredNumber(storage.getItem(TAB_LEFT_AT_KEY)),
        lastActivityAt: parseStoredNumber(storage.getItem(TAB_LAST_ACTIVITY_KEY)),
        now: Date.now(),
      });
      if (persistedDecision === "end-left" || persistedDecision === "end-timeout") {
        void terminate(persistedDecision === "end-timeout" ? "timeout" : "left");
        return;
      }
      storage.removeItem(TAB_LEFT_AT_KEY);
      storage.removeItem(TAB_INTERNAL_UNTIL_KEY);
    };

    const checkIdle = () => {
      if (signingOutRef.current) return;
      const t = Date.now();
      const elapsed = t - lastActivityRef.current;
      if (elapsed >= IDLE_TIMEOUT_MS) {
        setSecondsLeft(null);
        void terminate("timeout");
        return;
      }
      if (elapsed >= IDLE_WARN_MS) {
        const remaining = Math.max(1, Math.ceil((IDLE_TIMEOUT_MS - elapsed) / 1000));
        setSecondsLeft((prev) => (prev === remaining ? prev : remaining));
      } else {
        setSecondsLeft((prev) => (prev === null ? prev : null));
      }

      if (
        lastActivityRef.current > lastKeepaliveRef.current &&
        t - lastKeepaliveRef.current >= SERVER_KEEPALIVE_MS &&
        elapsed < IDLE_WARN_MS
      ) {
        lastKeepaliveRef.current = t;
        void fetch("/api/auth/session", { credentials: "same-origin" }).catch(() => {});
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") checkIdle();
    };

    window.addEventListener(SIGNING_OUT_EVENT, onSigningOut);
    window.addEventListener("pointerdown", recordActivity, { passive: true });
    window.addEventListener("keydown", recordActivity, { passive: true });
    window.addEventListener("touchstart", recordActivity, { passive: true });
    window.addEventListener("scroll", recordActivity, { passive: true });
    document.addEventListener("click", onDocumentClick, true);
    document.addEventListener("submit", markInternalNav, true);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", onVisibilityChange);
    const timer = window.setInterval(checkIdle, 1000);

    return () => {
      window.removeEventListener(SIGNING_OUT_EVENT, onSigningOut);
      window.removeEventListener("pointerdown", recordActivity);
      window.removeEventListener("keydown", recordActivity);
      window.removeEventListener("touchstart", recordActivity);
      window.removeEventListener("scroll", recordActivity);
      document.removeEventListener("click", onDocumentClick, true);
      document.removeEventListener("submit", markInternalNav, true);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.clearInterval(timer);
    };
  }, [sessionId]);

  function staySignedIn() {
    const t = Date.now();
    lastActivityRef.current = t;
    lastKeepaliveRef.current = t;
    try {
      window.sessionStorage.setItem(TAB_LAST_ACTIVITY_KEY, String(t));
    } catch {}
    setSecondsLeft(null);
    void fetch("/api/auth/session", { credentials: "same-origin" }).catch(() => {});
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="idle-warning-title"
      onCancel={(e) => {
        e.preventDefault();
        staySignedIn();
      }}
      className="m-auto w-[calc(100%-32px)] max-w-[380px] rounded-[20px] bg-fill p-6 text-fg backdrop:bg-black/60"
    >
      <h2 id="idle-warning-title" className="text-[20px] font-bold tracking-[-0.02em]">Still there?</h2>
      <p className="mt-1.5 text-[14px] leading-relaxed text-muted">
        You have not used the planner for a while. You will be signed out in{" "}
        <span className="num font-semibold text-fg">{secondsLeft ?? 60}</span>{" "}
        {secondsLeft === 1 ? "second" : "seconds"} to keep your account safe.
      </p>
      <div className="mt-6 flex flex-col gap-2.5">
        <Button variant="primary" size="lg" className="w-full" onClick={staySignedIn}>
          Stay signed in
        </Button>
        <Button size="lg" className="w-full" onClick={() => void terminate("signed-out")}>
          Sign out
        </Button>
      </div>
    </dialog>
  );
}
