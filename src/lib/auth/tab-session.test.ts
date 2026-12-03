import { describe, expect, it } from "vitest";
import {
  IDLE_TIMEOUT_MS,
  NEVER_TIMEOUT_SECONDS,
  TAB_LEFT_AT_KEY,
  TAB_SESSION_KEY,
  clearTabStorage,
  evaluatePersistedReturn,
  evaluateTabEntry,
  isValidSessionTimeout,
  parseSessionReason,
  parseStoredNumber,
  readCookieValue,
  sessionExpiryFor,
  timeoutMsFor,
  warnMsFor,
  type TabEntryInput,
} from "./tab-session";

function base(overrides: Partial<TabEntryInput> = {}): TabEntryInput {
  return {
    sessionId: "s1",
    tabSessionId: "s1",
    claimedSessionId: "s1",
    signOutOnLeave: true,
    oauthPending: false,
    internalNavUntil: null,
    leftAt: null,
    lastActivityAt: 100_000,
    navType: "navigate",
    sameOriginReferrer: false,
    now: 110_000,
    navStart: 110_000,
    ...overrides,
  };
}

describe("evaluateTabEntry", () => {
  it("claims an unclaimed session on first visit in a tab", () => {
    expect(evaluateTabEntry(base({ tabSessionId: null, claimedSessionId: null, lastActivityAt: null }))).toBe("claim");
  });

  it("claims a newly created session when switching accounts in the same tab", () => {
    expect(evaluateTabEntry(base({ sessionId: "s2", tabSessionId: "s1", claimedSessionId: "s1" }))).toBe("claim");
  });

  it("ends the session when another tab opens an already-claimed session and signOutOnLeave is on", () => {
    expect(evaluateTabEntry(base({ tabSessionId: null, claimedSessionId: "s1", lastActivityAt: null }))).toBe("end-left");
  });

  it("keeps and claims new tabs when signOutOnLeave is off", () => {
    expect(evaluateTabEntry(base({ signOutOnLeave: false, tabSessionId: null, claimedSessionId: "s1", lastActivityAt: null }))).toBe("claim");
    expect(evaluateTabEntry(base({ signOutOnLeave: false, navType: "back_forward", leftAt: 109_900 }))).toBe("keep");
  });

  it("keeps the session when refreshing the owning tab", () => {
    expect(evaluateTabEntry(base({ navType: "reload", leftAt: 109_000 }))).toBe("keep");
  });

  it("keeps the session on same-origin full-page navigations such as print view", () => {
    expect(evaluateTabEntry(base({ leftAt: 105_000, sameOriginReferrer: true }))).toBe("keep");
  });

  it("keeps the session when internal navigation window is active", () => {
    expect(evaluateTabEntry(base({ leftAt: 105_000, internalNavUntil: 112_000 }))).toBe("keep");
  });

  it("keeps the session when returning from Google OAuth", () => {
    expect(evaluateTabEntry(base({ leftAt: 90_000, oauthPending: true }))).toBe("keep");
    expect(evaluateTabEntry(base({ tabSessionId: null, claimedSessionId: "s1", oauthPending: true }))).toBe("claim");
  });

  it("keeps the session on immediate same-tab navigation with no external detour", () => {
    expect(evaluateTabEntry(base({ leftAt: 109_800, navStart: 110_000 }))).toBe("keep");
  });

  it("ends the session when returning via browser Back from outside the app", () => {
    expect(evaluateTabEntry(base({ navType: "back_forward", leftAt: 109_900 }))).toBe("end-left");
  });

  it("ends the session when returning after spending time off-site", () => {
    expect(evaluateTabEntry(base({ leftAt: 100_000, navStart: 105_000 }))).toBe("end-left");
  });

  it("ends the session as timeout when idle past the configured limit", () => {
    expect(
      evaluateTabEntry(base({ lastActivityAt: 100_000, now: 100_000 + IDLE_TIMEOUT_MS })),
    ).toBe("end-timeout");
    expect(
      evaluateTabEntry(base({ signOutOnLeave: false, idleTimeoutMs: 5 * 60_000, lastActivityAt: 100_000, now: 100_000 + 5 * 60_000 })),
    ).toBe("end-timeout");
  });

  it("never times out when idleTimeoutMs is null", () => {
    expect(
      evaluateTabEntry(base({ signOutOnLeave: false, idleTimeoutMs: null, lastActivityAt: 100_000, now: 100_000 + 24 * 3600_000 })),
    ).toBe("keep");
  });
});

describe("evaluatePersistedReturn", () => {
  it("ends the session on bfcache restore after leaving the page when signOutOnLeave is on", () => {
    expect(
      evaluatePersistedReturn({ signOutOnLeave: true, internalNavUntil: null, leftAt: 105_000, lastActivityAt: 100_000, now: 106_000 }),
    ).toBe("end-left");
  });

  it("keeps the session on bfcache restore when signOutOnLeave is off", () => {
    expect(
      evaluatePersistedReturn({ signOutOnLeave: false, internalNavUntil: null, leftAt: 105_000, lastActivityAt: 100_000, now: 106_000 }),
    ).toBe("keep");
  });

  it("keeps the session on bfcache restore from an internal link", () => {
    expect(
      evaluatePersistedReturn({ signOutOnLeave: true, internalNavUntil: 110_000, leftAt: 105_000, lastActivityAt: 100_000, now: 106_000 }),
    ).toBe("keep");
  });

  it("ends as timeout if idle past the limit", () => {
    expect(
      evaluatePersistedReturn({ signOutOnLeave: false, internalNavUntil: 110_000, leftAt: null, lastActivityAt: 1_000, now: 1_000 + IDLE_TIMEOUT_MS }),
    ).toBe("end-timeout");
  });
});

describe("timeout and storage helpers", () => {
  it("computes expiry and millisecond helpers for allowed timeouts", () => {
    expect(isValidSessionTimeout(15)).toBe(true);
    expect(isValidSessionTimeout(0)).toBe(true);
    expect(isValidSessionTimeout(42)).toBe(false);
    expect(sessionExpiryFor(15, 1_000).getTime()).toBe(1_000 + 15 * 60_000);
    expect(sessionExpiryFor(0, 1_000).getTime()).toBe(1_000 + NEVER_TIMEOUT_SECONDS * 1000);
    expect(timeoutMsFor(30)).toBe(30 * 60_000);
    expect(timeoutMsFor(0)).toBeNull();
    expect(warnMsFor(5 * 60_000)).toBe(4 * 60_000);
  });

  it("clearTabStorage removes only tab-session keys and keeps unrelated entries", () => {
    const map = new Map<string, string>([
      [TAB_SESSION_KEY, "s1"],
      [TAB_LEFT_AT_KEY, "123"],
      ["unrelated", "kept"],
    ]);
    clearTabStorage(() => ({ removeItem: (k) => { map.delete(k); } }));
    expect([...map.entries()]).toEqual([["unrelated", "kept"]]);
  });

  it("readCookieValue decodes matching cookies and ignores missing ones", () => {
    expect(readCookieValue("a=1; pascack-tab-claimed=s1%3Aa; b=2", "pascack-tab-claimed")).toBe("s1:a");
    expect(readCookieValue("a=1; b=2", "pascack-tab-claimed")).toBeNull();
  });

  it("parseSessionReason and parseStoredNumber validate inputs", () => {
    expect(parseSessionReason("left")).toBe("left");
    expect(parseSessionReason("timeout")).toBe("timeout");
    expect(parseSessionReason("other")).toBeNull();
    expect(parseStoredNumber("1234")).toBe(1234);
    expect(parseStoredNumber("bad")).toBeNull();
  });
});
