import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth/guards";

const state = vi.hoisted(() => ({ user: null as unknown, mode: "ADMINS" as string }));
const audit = vi.hoisted(() => vi.fn());
const fake = vi.hoisted(() => {
  const db = {
    agentToken: { count: vi.fn(), create: vi.fn(), findFirst: vi.fn(), delete: vi.fn() },
    appSetting: { upsert: vi.fn() },
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(db)),
  };
  return db;
});
vi.mock("@/lib/db", () => ({ db: fake }));
vi.mock("@/lib/audit", () => ({ writeAudit: audit }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/agent", () => ({ getAgentAccess: async () => state.mode }));
vi.mock("@/lib/auth", async () => {
  const guards = await vi.importActual<typeof import("@/lib/auth/guards")>("@/lib/auth/guards");
  return {
    ...guards,
    requireUser: async () => guards.assertRole(state.user as SessionUser | null, ["STUDENT", "INCOMING", "COUNSELOR", "SUPERVISOR", "ADMIN"]),
    requireRole: async (...roles: SessionUser["role"][]) => guards.assertRole(state.user as SessionUser | null, roles),
  };
});

import { runAsAgent } from "@/lib/auth/agent-context";
import { hashToken } from "@/lib/auth/agent-token";
import { ForbiddenError, UnauthenticatedError } from "@/lib/auth/guards";
import { createAgentToken, revokeAgentToken, setAgentAccess } from "./actions";

const as = (role: SessionUser["role"], id = "u1"): SessionUser => ({ id, email: `${id}@pascack.org`, name: null, role, departments: [] });
const good = { name: "My agent", scope: "READ", days: 30 };

beforeEach(() => {
  vi.clearAllMocks();
  state.user = as("ADMIN");
  state.mode = "ADMINS";
  fake.agentToken.count.mockResolvedValue(0);
  fake.agentToken.create.mockResolvedValue({ id: "t1" });
});

describe("createAgentToken", () => {
  it("needs a signed-in person", async () => {
    state.user = null;
    await expect(createAgentToken(good)).rejects.toBeInstanceOf(UnauthenticatedError);
  });
  it("returns the token once and stores only its hash", async () => {
    const r = await createAgentToken(good);
    if (!r.ok || !r.data) throw new Error("expected a token");
    const data = fake.agentToken.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ userId: "u1", name: "My agent", scope: "READ", tokenHash: hashToken(r.data.token) });
    expect(JSON.stringify(data)).not.toContain(r.data.token);
    expect(JSON.stringify(audit.mock.calls)).not.toContain(r.data.token);
    expect(audit.mock.calls[0][0]).toMatchObject({ action: "agent_token.created", entityId: "t1" });
  });
  it("is refused when the admin has not allowed this role", async () => {
    state.user = as("STUDENT");
    expect(await createAgentToken(good)).toMatchObject({ ok: false });
    expect(fake.agentToken.create).not.toHaveBeenCalled();
    state.mode = "EVERYONE";
    expect(await createAgentToken(good)).toMatchObject({ ok: true });
  });
  it("validates the name, scope and lifetime, and caps the count", async () => {
    expect(await createAgentToken({ ...good, name: " " })).toMatchObject({ ok: false });
    expect(await createAgentToken({ ...good, scope: "ROOT" })).toMatchObject({ ok: false });
    expect(await createAgentToken({ ...good, days: 9999 })).toMatchObject({ ok: false });
    fake.agentToken.count.mockResolvedValue(5);
    expect(await createAgentToken(good)).toMatchObject({ ok: false });
    expect(fake.agentToken.create).not.toHaveBeenCalled();
  });
  it("cannot be called by an agent", async () => {
    const ctx = { user: as("ADMIN"), tokenId: "t0", scope: "WRITE" as const };
    await expect(runAsAgent(ctx, () => createAgentToken(good))).rejects.toBeInstanceOf(ForbiddenError);
    await expect(runAsAgent(ctx, () => revokeAgentToken("t0"))).rejects.toBeInstanceOf(ForbiddenError);
    await expect(runAsAgent(ctx, () => setAgentAccess("EVERYONE"))).rejects.toBeInstanceOf(ForbiddenError);
    expect(fake.agentToken.create).not.toHaveBeenCalled();
    expect(fake.appSetting.upsert).not.toHaveBeenCalled();
  });
});

describe("revokeAgentToken", () => {
  it("removes only the caller's own token", async () => {
    fake.agentToken.findFirst.mockResolvedValue(null);
    expect(await revokeAgentToken("other")).toEqual({ ok: false, error: "Token not found." });
    expect(fake.agentToken.findFirst.mock.calls[0][0].where).toEqual({ id: "other", userId: "u1" });
    expect(fake.agentToken.delete).not.toHaveBeenCalled();

    fake.agentToken.findFirst.mockResolvedValue({ id: "t1" });
    expect(await revokeAgentToken("t1")).toEqual({ ok: true });
    expect(fake.agentToken.delete).toHaveBeenCalledWith({ where: { id: "t1" } });
    expect(audit.mock.calls[0][0]).toMatchObject({ action: "agent_token.revoked" });
  });
});

describe("setAgentAccess", () => {
  it("is for admins only", async () => {
    for (const role of ["STUDENT", "INCOMING", "COUNSELOR", "SUPERVISOR"] as const) {
      state.user = as(role);
      await expect(setAgentAccess("EVERYONE")).rejects.toBeInstanceOf(ForbiddenError);
    }
    expect(fake.appSetting.upsert).not.toHaveBeenCalled();
  });
  it("saves a valid choice with an audit row", async () => {
    expect(await setAgentAccess("nonsense")).toMatchObject({ ok: false });
    expect(await setAgentAccess("OFF")).toEqual({ ok: true });
    expect(audit.mock.calls[0][0]).toMatchObject({ action: "settings.agent_access", before: { value: "ADMINS" }, after: { value: "OFF" } });
  });
});
