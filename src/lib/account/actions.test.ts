import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnauthenticatedError } from "@/lib/auth/guards";

const state = vi.hoisted(() => ({ user: null as unknown, session: null as { id: string; userId: string } | null }));
vi.mock("@/lib/auth", () => ({
  requireUser: async () => {
    const { UnauthenticatedError } = await import("@/lib/auth/guards");
    if (!state.user) throw new UnauthenticatedError();
    return state.user;
  },
  signIn: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock("@/lib/auth/current-session", () => ({ currentSession: async () => state.session }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
const audit = vi.hoisted(() => vi.fn());
vi.mock("@/lib/audit", () => ({ writeAudit: audit }));
const fakeDb = vi.hoisted(() => {
  const db = {
    linkedEmail: { findFirst: vi.fn(), delete: vi.fn() },
    account: { deleteMany: vi.fn() },
    session: { deleteMany: vi.fn() },
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(db)),
  };
  return db;
});
vi.mock("@/lib/db", () => ({ db: fakeDb }));

import { removeLinkedEmail } from "./actions";

beforeEach(() => {
  vi.clearAllMocks();
  state.user = { id: "u1", role: "STUDENT", departments: [], email: "u@pascack.org", name: null };
  state.session = { id: "s1", userId: "u1" };
  fakeDb.linkedEmail.findFirst.mockResolvedValue({ id: "le1", userId: "u1", email: "old@example.test", providerAccountId: "google-sub-2" });
});

describe("removeLinkedEmail", () => {
  it("needs a signed in user", async () => {
    state.user = null;
    await expect(removeLinkedEmail("le1")).rejects.toBeInstanceOf(UnauthenticatedError);
    expect(fakeDb.linkedEmail.delete).not.toHaveBeenCalled();
  });

  it("only finds the caller's own linked email, and does nothing for someone else's", async () => {
    fakeDb.linkedEmail.findFirst.mockResolvedValue(null);
    await removeLinkedEmail("le-of-someone-else");
    expect(fakeDb.linkedEmail.findFirst).toHaveBeenCalledWith({ where: { id: "le-of-someone-else", userId: "u1" } });
    expect(fakeDb.linkedEmail.delete).not.toHaveBeenCalled();
    expect(fakeDb.account.deleteMany).not.toHaveBeenCalled();
    expect(fakeDb.session.deleteMany).not.toHaveBeenCalled();
  });

  it("ignores bad ids", async () => {
    await removeLinkedEmail("");
    await removeLinkedEmail("x".repeat(65));
    await removeLinkedEmail(42 as never);
    expect(fakeDb.linkedEmail.findFirst).not.toHaveBeenCalled();
  });

  it("removes the Google sign-in along with the address, so the unlinked account cannot sign in", async () => {
    await removeLinkedEmail("le1");
    expect(fakeDb.linkedEmail.delete).toHaveBeenCalledWith({ where: { id: "le1" } });
    expect(fakeDb.account.deleteMany).toHaveBeenCalledWith({ where: { provider: "google", providerAccountId: "google-sub-2", userId: "u1" } });
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: "user.email_unlinked", entityId: "u1" }), fakeDb);
  });

  it("closes every other session of the user and keeps the one unlinking", async () => {
    await removeLinkedEmail("le1");
    expect(fakeDb.session.deleteMany).toHaveBeenCalledWith({ where: { userId: "u1", id: { not: "s1" } } });
  });

  it("never deletes an account when an old row does not name one", async () => {
    fakeDb.linkedEmail.findFirst.mockResolvedValue({ id: "le1", userId: "u1", email: "old@example.test", providerAccountId: null });
    await removeLinkedEmail("le1");
    expect(fakeDb.linkedEmail.delete).toHaveBeenCalled();
    expect(fakeDb.account.deleteMany).not.toHaveBeenCalled();
    expect(fakeDb.session.deleteMany).toHaveBeenCalled();
  });
});
