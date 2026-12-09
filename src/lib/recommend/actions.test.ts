import { beforeEach, describe, expect, it, vi } from "vitest";
import { ForbiddenError, UnauthenticatedError, type SessionUser } from "@/lib/auth/guards";

const state = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", async () => {
  const guards = await import("@/lib/auth/guards");
  return { requireRole: async (...roles: SessionUser["role"][]) => guards.assertRole(state.user as never, roles) };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/audit", () => ({ writeAudit: vi.fn() }));

const fakeDb = vi.hoisted(() => {
  const m = () => ({ findMany: vi.fn(), findUnique: vi.fn(), update: vi.fn(), upsert: vi.fn() });
  const db = { studentProfile: m(), course: m(), interestTag: m(), appSetting: m(), timelineEvent: m(), $transaction: vi.fn() };
  return db;
});
vi.mock("@/lib/db", () => ({ db: fakeDb }));

import { writeAudit } from "@/lib/audit";
import { DEFAULT_WORKLOAD } from "./prefs";
import * as actions from "./actions";

const me: SessionUser = { id: "me", role: "STUDENT", departments: [], email: "me@example.test", name: null };
const as = (role: SessionUser["role"]) => ({ ...me, role });

beforeEach(() => {
  vi.clearAllMocks();
  state.user = me;
  fakeDb.$transaction.mockImplementation(async (cb: (tx: typeof fakeDb) => unknown) => cb(fakeDb));
  fakeDb.studentProfile.findUnique.mockResolvedValue({ id: "prof", planPrefs: null });
  fakeDb.course.findMany.mockResolvedValue([{ slug: "robotics" }]);
  fakeDb.interestTag.findMany.mockResolvedValue([{ id: "t1" }]);
  fakeDb.appSetting.findUnique.mockResolvedValue(null);
  fakeDb.timelineEvent.findMany.mockResolvedValue([]);
});

const calls: [string, () => Promise<unknown>][] = [
  ["savePlanPrefs", () => actions.savePlanPrefs({})],
  ["saveAnswers", () => actions.saveAnswers({ prefs: {}, interests: [] })],
  ["setWanted", () => actions.setWanted({ slug: "robotics", wanted: true })],
  ["saveWorkload", () => actions.saveWorkload(DEFAULT_WORKLOAD)],
];

describe("who may call", () => {
  it.each(calls)("%s rejects anonymous callers", async (_n, run) => {
    state.user = null;
    await expect(run()).rejects.toBeInstanceOf(UnauthenticatedError);
    expect(fakeDb.studentProfile.update).not.toHaveBeenCalled();
    expect(fakeDb.appSetting.upsert).not.toHaveBeenCalled();
  });
  it.each(calls.slice(0, 3))("%s rejects counselors and supervisors", async (_n, run) => {
    for (const role of ["COUNSELOR", "SUPERVISOR"] as const) {
      state.user = as(role);
      await expect(run()).rejects.toBeInstanceOf(ForbiddenError);
    }
    expect(fakeDb.studentProfile.update).not.toHaveBeenCalled();
  });
  it("saveWorkload is for admins only", async () => {
    for (const role of ["STUDENT", "INCOMING", "COUNSELOR", "SUPERVISOR"] as const) {
      state.user = as(role);
      await expect(actions.saveWorkload(DEFAULT_WORKLOAD)).rejects.toBeInstanceOf(ForbiddenError);
    }
    expect(fakeDb.appSetting.upsert).not.toHaveBeenCalled();
  });
  it.each(calls.slice(0, 3))("%s needs a profile of the caller's own", async (_n, run) => {
    fakeDb.studentProfile.findUnique.mockResolvedValue(null);
    expect(await run()).toEqual({ ok: false, error: "Finish setting up your account first." });
    expect(fakeDb.studentProfile.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: "me" } }));
    expect(fakeDb.studentProfile.update).not.toHaveBeenCalled();
  });
});

describe("savePlanPrefs", () => {
  it("writes only the caller's profile and drops classes that do not exist", async () => {
    const r = await actions.savePlanPrefs({ time: { "11": "LITTLE" }, push: { math: "PUSH" }, wanted: ["robotics", "made-up", "robotics"] });
    expect(r).toEqual({ ok: true });
    expect(fakeDb.studentProfile.update).toHaveBeenCalledWith({
      where: { userId: "me" },
      data: { planPrefs: { time: { "11": "LITTLE" }, push: { math: "PUSH" }, wanted: ["robotics"] } },
    });
  });
  it("rejects values outside the lists and too many classes", async () => {
    expect((await actions.savePlanPrefs({ time: { "11": "NONE" } })).ok).toBe(false);
    expect((await actions.savePlanPrefs({ wanted: Array.from({ length: 13 }, (_, i) => `class-${i}`) })).ok).toBe(false);
    expect((await actions.savePlanPrefs({ wanted: ["Not A Slug"] })).ok).toBe(false);
    expect(fakeDb.studentProfile.update).not.toHaveBeenCalled();
  });
});

describe("saveAnswers", () => {
  it("saves interests and preferences in one write, keeping only tags and classes that exist", async () => {
    expect(await actions.saveAnswers({ prefs: { time: { "12": "LOTS" }, wanted: ["robotics", "made-up"] }, interests: ["coding-cs", "nope"] })).toEqual({ ok: true });
    expect(fakeDb.studentProfile.update).toHaveBeenCalledOnce();
    expect(fakeDb.studentProfile.update).toHaveBeenCalledWith({
      where: { userId: "me" },
      data: { planPrefs: { time: { "12": "LOTS" }, push: {}, wanted: ["robotics"] }, interests: { set: [{ id: "t1" }] } },
    });
  });
  it("changes the onboarding answers too, with every grade sealed", async () => {
    const about = { intendedMajor: " nursing ", eighthMath: "ALGEBRA_I", eighthMathGrade: "A", scienceGrade: "", englishGrade: "A_MINUS", historyGrade: null, languageStudied: "spanish", languageLevel: 2 };
    expect(await actions.saveAnswers({ prefs: {}, interests: [], about })).toEqual({ ok: true });
    expect(fakeDb.studentProfile.update.mock.calls[0][0].data).toMatchObject({
      intendedMajor: "nursing", eighthMath: "ALGEBRA_I", eighthMathGradeEnc: "sealed:A", scienceGradeEnc: null, englishGradeEnc: "sealed:A_MINUS", historyGradeEnc: null,
      languageStudied: "spanish", languageLevel: 2,
    });
    expect(fakeDb.studentProfile.update.mock.calls[0][0].data).not.toHaveProperty("snapshotExpiresAt");
    expect(JSON.stringify(fakeDb.studentProfile.update.mock.calls[0][0].data)).not.toContain('"A_MINUS"');
  });
  it("clears what the student emptied", async () => {
    await actions.saveAnswers({ prefs: {}, interests: [], about: { languageStudied: "none", languageLevel: 3 } });
    expect(fakeDb.studentProfile.update.mock.calls[0][0].data).toMatchObject({ intendedMajor: null, eighthMath: null, eighthMathGradeEnc: null, languageStudied: null, languageLevel: null });
  });
  it("gives an 8th grader's new grade an expiry, and keeps one that is set", async () => {
    state.user = as("INCOMING");
    const closes = new Date(Date.now() + 30 * 86_400_000);
    fakeDb.timelineEvent.findMany.mockResolvedValue([{ closesAt: closes }]);
    await actions.saveAnswers({ prefs: {}, interests: [], about: { englishGrade: "A" } });
    expect(fakeDb.studentProfile.update.mock.calls[0][0].data.snapshotExpiresAt).toEqual(closes);
    fakeDb.studentProfile.findUnique.mockResolvedValue({ id: "prof", planPrefs: null, snapshotExpiresAt: new Date() });
    await actions.saveAnswers({ prefs: {}, interests: [], about: { englishGrade: "A" } });
    await actions.saveAnswers({ prefs: {}, interests: [], about: {} });
    for (const c of fakeDb.studentProfile.update.mock.calls.slice(1)) expect(c[0].data).not.toHaveProperty("snapshotExpiresAt");
  });
  it("rejects a made-up grade, class or language, and a major that is too long", async () => {
    for (const about of [{ englishGrade: "Z" }, { eighthMath: "CALCULUS" }, { languageStudied: "latin" }, { intendedMajor: "x".repeat(121) }]) {
      expect((await actions.saveAnswers({ prefs: {}, interests: [], about })).ok).toBe(false);
    }
    expect(fakeDb.studentProfile.update).not.toHaveBeenCalled();
  });
  it("rejects anything that is not a list of slugs", async () => {
    expect((await actions.saveAnswers({ prefs: {}, interests: "coding-cs" })).ok).toBe(false);
    expect((await actions.saveAnswers({ prefs: {}, interests: ["<script>"] })).ok).toBe(false);
    expect((await actions.saveAnswers({ prefs: { push: { math: "HARDER" } }, interests: [] })).ok).toBe(false);
    expect(fakeDb.studentProfile.update).not.toHaveBeenCalled();
  });
});

describe("setWanted", () => {
  it("adds and removes one class", async () => {
    await actions.setWanted({ slug: "robotics", wanted: true });
    expect(fakeDb.studentProfile.update).toHaveBeenLastCalledWith({ where: { userId: "me" }, data: { planPrefs: { time: {}, push: {}, wanted: ["robotics"] } } });
    fakeDb.studentProfile.findUnique.mockResolvedValue({ id: "prof", planPrefs: { wanted: ["robotics", "drawing"] } });
    await actions.setWanted({ slug: "robotics", wanted: false });
    expect(fakeDb.studentProfile.update).toHaveBeenLastCalledWith({ where: { userId: "me" }, data: { planPrefs: { time: {}, push: {}, wanted: ["drawing"] } } });
  });
  it("refuses a class that is not plannable and a full list", async () => {
    fakeDb.course.findMany.mockResolvedValue([]);
    expect((await actions.setWanted({ slug: "gone", wanted: true })).ok).toBe(false);
    fakeDb.studentProfile.findUnique.mockResolvedValue({ id: "prof", planPrefs: { wanted: Array.from({ length: 12 }, (_, i) => `class-${i}`) } });
    expect((await actions.setWanted({ slug: "robotics", wanted: true })).ok).toBe(false);
    expect(fakeDb.studentProfile.update).not.toHaveBeenCalled();
  });
});

describe("saveWorkload", () => {
  it("saves and audits for an admin", async () => {
    state.user = as("ADMIN");
    expect(await actions.saveWorkload(DEFAULT_WORKLOAD)).toEqual({ ok: true });
    expect(fakeDb.appSetting.upsert).toHaveBeenCalledOnce();
    expect(writeAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "settings.workload" }), fakeDb);
  });
  it("rejects numbers out of range", async () => {
    state.user = as("ADMIN");
    expect((await actions.saveWorkload({ ...DEFAULT_WORKLOAD, levels: { ...DEFAULT_WORKLOAD.levels, AP: 500 } })).ok).toBe(false);
    expect(fakeDb.appSetting.upsert).not.toHaveBeenCalled();
  });
});
