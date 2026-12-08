import { beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({
  agentToken: { findUnique: vi.fn(), updateMany: vi.fn() },
  appSetting: { findUnique: vi.fn() },
}));
vi.mock("@/lib/db", () => ({ db: fake }));

import { authenticateAgent } from "./agent";
import { generateToken, hashToken } from "./agent-token";

const now = new Date("2026-12-07T12:00:00Z");
const token = generateToken();
const row = (over: Record<string, unknown> = {}) => ({
  id: "t1", scope: "WRITE", expiresAt: new Date("2027-01-01T00:00:00Z"), lastUsedAt: null,
  user: { id: "u1", email: "a@pascack.org", name: "A", role: "ADMIN", departments: [] },
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  fake.appSetting.findUnique.mockResolvedValue(null);
  fake.agentToken.findUnique.mockResolvedValue(row());
});

describe("authenticateAgent", () => {
  it("rejects a missing or malformed header without touching the database", async () => {
    expect(await authenticateAgent(null, now)).toEqual({ ok: false, reason: "invalid" });
    expect(await authenticateAgent("Bearer nope", now)).toEqual({ ok: false, reason: "invalid" });
    expect(fake.agentToken.findUnique).not.toHaveBeenCalled();
  });
  it("looks the token up by its hash, never by the token", async () => {
    await authenticateAgent(`Bearer ${token}`, now);
    const arg = JSON.stringify(fake.agentToken.findUnique.mock.calls[0][0]);
    expect(arg).toContain(hashToken(token));
    expect(arg).not.toContain(token);
  });
  it("rejects an unknown and an expired token the same way", async () => {
    fake.agentToken.findUnique.mockResolvedValue(null);
    expect(await authenticateAgent(`Bearer ${token}`, now)).toEqual({ ok: false, reason: "invalid" });
    fake.agentToken.findUnique.mockResolvedValue(row({ expiresAt: now }));
    expect(await authenticateAgent(`Bearer ${token}`, now)).toEqual({ ok: false, reason: "invalid" });
  });
  it("acts as the token's owner with their current role and departments", async () => {
    fake.agentToken.findUnique.mockResolvedValue(row({ scope: "READ", user: { id: "u9", email: "s@pascack.org", name: null, role: "SUPERVISOR", departments: ["MATH"] } }));
    fake.appSetting.findUnique.mockResolvedValue({ value: "STAFF" });
    expect(await authenticateAgent(`Bearer ${token}`, now)).toEqual({
      ok: true,
      ctx: { tokenId: "t1", scope: "READ", user: { id: "u9", email: "s@pascack.org", name: null, role: "SUPERVISOR", departments: ["MATH"] } },
    });
  });
  it("defaults to admins only", async () => {
    expect((await authenticateAgent(`Bearer ${token}`, now)).ok).toBe(true);
    fake.agentToken.findUnique.mockResolvedValue(row({ user: { id: "u2", email: "s@x.org", name: null, role: "STUDENT", departments: [] } }));
    expect(await authenticateAgent(`Bearer ${token}`, now)).toEqual({ ok: false, reason: "disabled" });
  });
  it("stops an existing token when access is turned off, and a demoted owner's token", async () => {
    fake.appSetting.findUnique.mockResolvedValue({ value: "OFF" });
    expect(await authenticateAgent(`Bearer ${token}`, now)).toEqual({ ok: false, reason: "disabled" });
    fake.appSetting.findUnique.mockResolvedValue({ value: "STAFF" });
    fake.agentToken.findUnique.mockResolvedValue(row({ user: { id: "u1", email: "a@pascack.org", name: "A", role: "STUDENT", departments: [] } }));
    expect(await authenticateAgent(`Bearer ${token}`, now)).toEqual({ ok: false, reason: "disabled" });
  });
  it("records use at most once a minute", async () => {
    await authenticateAgent(`Bearer ${token}`, now);
    expect(fake.agentToken.updateMany).toHaveBeenCalledTimes(1);
    fake.agentToken.findUnique.mockResolvedValue(row({ lastUsedAt: new Date(now.getTime() - 30_000) }));
    await authenticateAgent(`Bearer ${token}`, now);
    expect(fake.agentToken.updateMany).toHaveBeenCalledTimes(1);
    fake.agentToken.findUnique.mockResolvedValue(row({ lastUsedAt: new Date(now.getTime() - 61_000) }));
    await authenticateAgent(`Bearer ${token}`, now);
    expect(fake.agentToken.updateMany).toHaveBeenCalledTimes(2);
  });
});
