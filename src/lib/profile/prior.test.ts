import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth/guards";

const state = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({
  requireUser: async () => {
    const { UnauthenticatedError } = await import("@/lib/auth/guards");
    if (!state.user) throw new UnauthenticatedError();
    return state.user;
  },
}));
const fakeDb = vi.hoisted(() => ({ studentProfile: { findUnique: vi.fn(), update: vi.fn() }, timelineEvent: { findMany: vi.fn() } }));
vi.mock("@/lib/db", () => ({ db: fakeDb }));

import { savePriorMath } from "./prior";

const make = (role: SessionUser["role"]): SessionUser => ({ id: "u1", role, departments: [], email: "u@pascack.org", name: null });

beforeEach(() => {
  vi.clearAllMocks();
  state.user = make("STUDENT");
  fakeDb.studentProfile.findUnique.mockResolvedValue({ userId: "u1", snapshotExpiresAt: null });
  fakeDb.timelineEvent.findMany.mockResolvedValue([]);
});

describe("savePriorMath", () => {
  it("saves the signed-in student's own 8th grade math and grade", async () => {
    expect(await savePriorMath({ eighthMath: "ALGEBRA_I", eighthMathGrade: "B_PLUS" })).toEqual({ ok: true });
    expect(fakeDb.studentProfile.update).toHaveBeenCalledWith({ where: { userId: "u1" }, data: { eighthMath: "ALGEBRA_I", eighthMathGradeEnc: "sealed:B_PLUS" } });
  });
  it("stores no grade when the student leaves it blank", async () => {
    await savePriorMath({ eighthMath: "PRE_ALGEBRA", eighthMathGrade: "" });
    expect(fakeDb.studentProfile.update).toHaveBeenCalledWith({ where: { userId: "u1" }, data: { eighthMath: "PRE_ALGEBRA", eighthMathGradeEnc: null } });
  });
  it("gives an 8th grader's grade an expiry when the snapshot has none", async () => {
    state.user = make("INCOMING");
    const closes = new Date(Date.now() + 30 * 86_400_000);
    fakeDb.timelineEvent.findMany.mockResolvedValue([{ closesAt: closes }]);
    await savePriorMath({ eighthMath: "ALGEBRA_I", eighthMathGrade: "A" });
    expect(fakeDb.studentProfile.update.mock.calls[0][0].data.snapshotExpiresAt).toEqual(closes);
  });
  it("keeps an expiry that is already set, and adds none without a grade", async () => {
    state.user = make("INCOMING");
    fakeDb.studentProfile.findUnique.mockResolvedValue({ userId: "u1", snapshotExpiresAt: new Date() });
    await savePriorMath({ eighthMath: "ALGEBRA_I", eighthMathGrade: "A" });
    fakeDb.studentProfile.findUnique.mockResolvedValue({ userId: "u1", snapshotExpiresAt: null });
    await savePriorMath({ eighthMath: "ALGEBRA_I", eighthMathGrade: "" });
    for (const c of fakeDb.studentProfile.update.mock.calls) expect(c[0].data).not.toHaveProperty("snapshotExpiresAt");
  });
  it("refuses staff without a student workspace, and bad input", async () => {
    state.user = make("COUNSELOR");
    expect(await savePriorMath({ eighthMath: "ALGEBRA_I" })).toMatchObject({ ok: false });
    state.user = make("STUDENT");
    expect(await savePriorMath({ eighthMath: "CALCULUS" })).toMatchObject({ ok: false });
    expect(await savePriorMath({ eighthMath: "ALGEBRA_I", eighthMathGrade: "Z" })).toMatchObject({ ok: false });
    expect(fakeDb.studentProfile.update).not.toHaveBeenCalled();
  });
  it("needs a profile, and never touches anyone else's", async () => {
    fakeDb.studentProfile.findUnique.mockResolvedValue(null);
    expect(await savePriorMath({ eighthMath: "ALGEBRA_I" })).toMatchObject({ ok: false });
    expect(fakeDb.studentProfile.findUnique).toHaveBeenCalledWith({ where: { userId: "u1" }, select: { userId: true, snapshotExpiresAt: true } });
    expect(fakeDb.studentProfile.update).not.toHaveBeenCalled();
  });
  it("rejects a signed-out caller", async () => {
    state.user = null;
    await expect(savePriorMath({ eighthMath: "ALGEBRA_I" })).rejects.toThrow();
  });
});
