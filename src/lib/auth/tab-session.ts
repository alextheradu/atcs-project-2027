/**
 * Pure tab-session and idle-timeout rules.
 *
 * A signed-in session belongs to the browser tab that opened it:
 * - Refreshing the tab or following in-app links keeps the session.
 * - Opening the site in a new tab, closing the tab and coming back, leaving for another site,
 *   or sitting idle past the timeout ends the session so the user must sign in again.
 */

export const TAB_CLAIMED_COOKIE = "pascack-tab-claimed";
export const OAUTH_RETURN_COOKIE = "pascack-oauth-return";

export const TAB_SESSION_KEY = "pascack:tab-session";
export const TAB_LEFT_AT_KEY = "pascack:left-at";
export const TAB_INTERNAL_UNTIL_KEY = "pascack:internal-until";
export const TAB_OAUTH_PENDING_KEY = "pascack:oauth-pending";
export const TAB_LAST_ACTIVITY_KEY = "pascack:last-activity";

export const SIGNING_OUT_EVENT = "pascack:signing-out";

export const SESSION_MAX_AGE_SECONDS = 20 * 60;
export const SESSION_UPDATE_AGE_SECONDS = 60;
export const IDLE_TIMEOUT_MS = 15 * 60 * 1000;
export const IDLE_WARN_MS = 14 * 60 * 1000;
export const SERVER_KEEPALIVE_MS = 5 * 60 * 1000;
export const LEAVE_GRACE_MS = 1500;
export const INTERNAL_NAV_WINDOW_MS = 5000;

export type SessionEndReason = "left" | "timeout";

export function parseSessionReason(value: string | null | undefined): SessionEndReason | null {
  if (value === "left" || value === "timeout") return value;
  return null;
}

export type NavType = "navigate" | "reload" | "back_forward" | "prerender" | undefined;

export interface TabEntryInput {
  sessionId: string;
  tabSessionId: string | null;
  claimedSessionId: string | null;
  oauthPending: boolean;
  internalNavUntil: number | null;
  leftAt: number | null;
  lastActivityAt: number | null;
  navType: NavType;
  sameOriginReferrer: boolean;
  now: number;
  navStart: number;
  idleTimeoutMs?: number;
  leaveGraceMs?: number;
}

export type TabEntryDecision = "keep" | "claim" | "end-left" | "end-timeout";

export function evaluateTabEntry(input: TabEntryInput): TabEntryDecision {
  const idleTimeoutMs = input.idleTimeoutMs ?? IDLE_TIMEOUT_MS;
  const leaveGraceMs = input.leaveGraceMs ?? LEAVE_GRACE_MS;

  if (
    input.tabSessionId === input.sessionId &&
    input.lastActivityAt !== null &&
    input.now - input.lastActivityAt >= idleTimeoutMs
  ) {
    return "end-timeout";
  }

  if (input.tabSessionId === input.sessionId) {
    if (input.navType === "reload") return "keep";
    if (input.leftAt !== null) {
      if (input.oauthPending || input.sameOriginReferrer) return "keep";
      if (input.internalNavUntil !== null && input.now <= input.internalNavUntil) return "keep";
      if (input.navType === "back_forward") return "end-left";
      if (input.navStart - input.leftAt > leaveGraceMs) return "end-left";
      return "keep";
    }
    return "keep";
  }

  if (input.oauthPending) return "claim";
  if (input.claimedSessionId !== input.sessionId) return "claim";
  return "end-left";
}

export interface PersistedReturnInput {
  internalNavUntil: number | null;
  leftAt: number | null;
  lastActivityAt: number | null;
  now: number;
  idleTimeoutMs?: number;
}

export function evaluatePersistedReturn(input: PersistedReturnInput): "keep" | "end-left" | "end-timeout" {
  const idleTimeoutMs = input.idleTimeoutMs ?? IDLE_TIMEOUT_MS;
  if (input.lastActivityAt !== null && input.now - input.lastActivityAt >= idleTimeoutMs) {
    return "end-timeout";
  }
  if (input.internalNavUntil !== null && input.now <= input.internalNavUntil) {
    return "keep";
  }
  if (input.leftAt !== null) {
    return "end-left";
  }
  return "keep";
}

const TAB_KEYS = [
  TAB_SESSION_KEY,
  TAB_LEFT_AT_KEY,
  TAB_INTERNAL_UNTIL_KEY,
  TAB_OAUTH_PENDING_KEY,
  TAB_LAST_ACTIVITY_KEY,
] as const;

/** Removes only this feature's tab-session keys, leaving unrelated storage intact. */
export function clearTabStorage(storage: () => Pick<Storage, "removeItem">): void {
  try {
    const s = storage();
    for (const key of TAB_KEYS) s.removeItem(key);
  } catch {}
}

/** Reads a named cookie from a document.cookie header string. */
export function readCookieValue(cookieHeader: string, name: string): string | null {
  if (!cookieHeader) return null;
  const prefix = `${name}=`;
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    if (!trimmed.startsWith(prefix)) continue;
    const raw = trimmed.slice(prefix.length);
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  return null;
}

export function parseStoredNumber(raw: string | null): number | null {
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}
