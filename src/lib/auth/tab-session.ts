/**
 * Pure tab-session and idle-timeout rules.
 *
 * Users configure both options in Settings under Security:
 * - `signOutOnLeave`: when enabled, refreshing or following in-app links keeps the session, while
 *   opening a new tab, closing the tab and returning, or leaving for another site ends it.
 * - `sessionTimeoutMinutes`: inactivity timeout (5, 15, 30, 60, 240, or 0 for never).
 */

export const TAB_CLAIMED_COOKIE = "pascack-tab-claimed";
export const OAUTH_RETURN_COOKIE = "pascack-oauth-return";

export const TAB_SESSION_KEY = "pascack:tab-session";
export const TAB_LEFT_AT_KEY = "pascack:left-at";
export const TAB_INTERNAL_UNTIL_KEY = "pascack:internal-until";
export const TAB_OAUTH_PENDING_KEY = "pascack:oauth-pending";
export const TAB_LAST_ACTIVITY_KEY = "pascack:last-activity";

export const SIGNING_OUT_EVENT = "pascack:signing-out";

export const SESSION_TIMEOUT_OPTIONS = [5, 15, 30, 60, 240, 0] as const;
export type SessionTimeoutMinutes = (typeof SESSION_TIMEOUT_OPTIONS)[number];
export const DEFAULT_SESSION_TIMEOUT_MINUTES: SessionTimeoutMinutes = 15;

export const SESSION_TIMEOUT_LABELS: Record<SessionTimeoutMinutes, string> = {
  5: "5 minutes",
  15: "15 minutes",
  30: "30 minutes",
  60: "1 hour",
  240: "4 hours",
  0: "Never",
};

export const NEVER_TIMEOUT_SECONDS = 30 * 24 * 60 * 60;
export const SESSION_UPDATE_AGE_SECONDS = 60;
export const IDLE_TIMEOUT_MS = DEFAULT_SESSION_TIMEOUT_MINUTES * 60 * 1000;
export const IDLE_WARN_MS = IDLE_TIMEOUT_MS - 60_000;
export const SERVER_KEEPALIVE_MS = 5 * 60 * 1000;
export const LEAVE_GRACE_MS = 1500;
export const INTERNAL_NAV_WINDOW_MS = 5000;

export type SessionEndReason = "left" | "timeout";

export function parseSessionReason(value: string | null | undefined): SessionEndReason | null {
  if (value === "left" || value === "timeout") return value;
  return null;
}

export function isValidSessionTimeout(minutes: number): minutes is SessionTimeoutMinutes {
  return (SESSION_TIMEOUT_OPTIONS as readonly number[]).includes(minutes);
}

export function sessionExpiryFor(timeoutMinutes: number, now = Date.now()): Date {
  if (timeoutMinutes <= 0) return new Date(now + NEVER_TIMEOUT_SECONDS * 1000);
  return new Date(now + timeoutMinutes * 60_000);
}

export function timeoutMsFor(timeoutMinutes: number): number | null {
  if (timeoutMinutes <= 0) return null;
  return timeoutMinutes * 60_000;
}

export function warnMsFor(timeoutMs: number): number {
  return Math.max(0, timeoutMs - 60_000);
}

export type NavType = "navigate" | "reload" | "back_forward" | "prerender" | undefined;

export interface TabEntryInput {
  sessionId: string;
  tabSessionId: string | null;
  claimedSessionId: string | null;
  signOutOnLeave: boolean;
  oauthPending: boolean;
  internalNavUntil: number | null;
  leftAt: number | null;
  lastActivityAt: number | null;
  navType: NavType;
  sameOriginReferrer: boolean;
  now: number;
  navStart: number;
  /** Pass null when inactivity timeout is disabled ("Never"). */
  idleTimeoutMs?: number | null;
  leaveGraceMs?: number;
}

export type TabEntryDecision = "keep" | "claim" | "end-left" | "end-timeout";

export function evaluateTabEntry(input: TabEntryInput): TabEntryDecision {
  const idleTimeoutMs = input.idleTimeoutMs === undefined ? IDLE_TIMEOUT_MS : input.idleTimeoutMs;
  const leaveGraceMs = input.leaveGraceMs ?? LEAVE_GRACE_MS;

  if (
    idleTimeoutMs !== null &&
    input.tabSessionId === input.sessionId &&
    input.lastActivityAt !== null &&
    input.now - input.lastActivityAt >= idleTimeoutMs
  ) {
    return "end-timeout";
  }

  if (!input.signOutOnLeave) {
    return input.tabSessionId === input.sessionId ? "keep" : "claim";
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
  signOutOnLeave: boolean;
  internalNavUntil: number | null;
  leftAt: number | null;
  lastActivityAt: number | null;
  now: number;
  idleTimeoutMs?: number | null;
}

export function evaluatePersistedReturn(input: PersistedReturnInput): "keep" | "end-left" | "end-timeout" {
  const idleTimeoutMs = input.idleTimeoutMs === undefined ? IDLE_TIMEOUT_MS : input.idleTimeoutMs;
  if (idleTimeoutMs !== null && input.lastActivityAt !== null && input.now - input.lastActivityAt >= idleTimeoutMs) {
    return "end-timeout";
  }
  if (!input.signOutOnLeave) return "keep";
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
