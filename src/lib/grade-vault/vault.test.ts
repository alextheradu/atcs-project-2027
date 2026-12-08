import { beforeEach, describe, expect, it, vi } from "vitest";

// This file tests the real vault, so it undoes the see-through one from test-setup.ts.
vi.unmock("@/lib/grade-vault");

const rows = vi.hoisted(() => new Map<string, { sealed: Uint8Array }>());
const fakeDb = vi.hoisted(() => {
  const m = () => ({ findMany: vi.fn(async (): Promise<unknown[]> => []), update: vi.fn() });
  return {
    gradeKey: {
      findUnique: vi.fn(async ({ where }: { where: { userId: string } }) => rows.get(where.userId) ?? null),
      createMany: vi.fn(async ({ data }: { data: { userId: string; sealed: Uint8Array }[] }) => {
        for (const d of data) if (!rows.has(d.userId)) rows.set(d.userId, { sealed: d.sealed });
      }),
    },
    planEntry: m(), studentProfile: m(), appeal: m(),
  };
});
vi.mock("@/lib/db", () => ({ db: fakeDb }));

import { backfillGrades } from "./backfill";
import { CLOSED_VAULT, appealGrades, assertVaultConfigured, openVault, profileGrades } from "./index";

beforeEach(() => {
  rows.clear();
  vi.clearAllMocks();
  process.env.GRADE_VAULT_KEY = Buffer.alloc(32, 3).toString("base64");
});

describe("openVault", () => {
  it("makes one key per student on the first write and reuses it", async () => {
    const a = await openVault("s1", { create: true });
    const sealed = a.seal("PlanEntry.grade", "A_MINUS")!;
    expect(sealed).toMatch(/^gv1\./);
    expect(rows.size).toBe(1);
    const again = await openVault("s1");
    expect(again.grade("PlanEntry.grade", sealed)).toBe("A_MINUS");
    expect(fakeDb.gradeKey.createMany).toHaveBeenCalledTimes(1);
  });

  it("writes nothing on a read, and a student with no key has nothing to read", async () => {
    const v = await openVault("s1");
    expect(fakeDb.gradeKey.createMany).not.toHaveBeenCalled();
    expect(v.grade("PlanEntry.grade", "gv1.anything")).toBeNull();
    expect(() => v.seal("PlanEntry.grade", "A")).toThrow();
  });

  it("cannot open one student's grade with another student's vault", async () => {
    const sealed = (await openVault("s1", { create: true })).seal("PlanEntry.grade", "F")!;
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await openVault("s2", { create: true })).grade("PlanEntry.grade", sealed)).toBeNull();
    // The log names the column, never the student or the value.
    expect(spy.mock.calls.flat().join(" ")).not.toMatch(/s1|s2|"F"/);
    spy.mockRestore();
  });

  it("cannot open anything once the server secret changes", async () => {
    (await openVault("s1", { create: true })).seal("PlanEntry.grade", "A");
    process.env.GRADE_VAULT_KEY = Buffer.alloc(32, 4).toString("base64");
    await expect(openVault("s1")).rejects.toThrow();
  });

  it("refuses to work without the secret", async () => {
    delete process.env.GRADE_VAULT_KEY;
    expect(() => assertVaultConfigured()).toThrow(/GRADE_VAULT_KEY/);
    await expect(openVault("s1")).rejects.toThrow(/GRADE_VAULT_KEY/);
  });

  it("stores empty values as null and rejects text that is not a letter grade", async () => {
    const v = await openVault("s1", { create: true });
    expect(v.seal("PlanEntry.grade", null)).toBeNull();
    expect(v.seal("PlanEntry.grade", "")).toBeNull();
    expect(v.grade("PlanEntry.grade", v.seal("PlanEntry.grade", "Z"))).toBeNull();
    expect(v.grade("PlanEntry.grade", null)).toBeNull();
  });

  it("reads a profile and a placement review through the helpers", async () => {
    const v = await openVault("s1", { create: true });
    expect(profileGrades(v, { eighthMathGradeEnc: v.seal("StudentProfile.eighthMathGrade", "B"), scienceGradeEnc: null })).toEqual({ eighthMathGrade: "B", scienceGrade: null, englishGrade: null, historyGrade: null });
    expect(appealGrades(v, { reportedGradeEnc: v.seal("Appeal.reportedGrade", "A"), reportedAverageEnc: v.seal("Appeal.reportedAverage", 93.5) })).toEqual({ reportedGrade: "A", reportedAverage: 93.5 });
  });
});

describe("the closed vault", () => {
  it("reads nothing, even real sealed text", async () => {
    const sealed = (await openVault("s1", { create: true })).seal("PlanEntry.grade", "A");
    expect(CLOSED_VAULT.grade("PlanEntry.grade", sealed)).toBeNull();
    expect(appealGrades(CLOSED_VAULT, { reportedGradeEnc: sealed, reportedAverageEnc: sealed })).toEqual({ reportedGrade: null, reportedAverage: null });
    expect(() => CLOSED_VAULT.seal("PlanEntry.grade", "A")).toThrow();
  });
});

describe("backfillGrades", () => {
  it("seals each plain grade with its owner's key and empties the plain column", async () => {
    fakeDb.planEntry.findMany.mockResolvedValueOnce([{ id: "e1", gradePlain: "B_PLUS", gradeEnc: null, plan: { ownerId: "s1" } }]);
    fakeDb.studentProfile.findMany.mockResolvedValueOnce([{ id: "p1", userId: "s2", eighthMathGradePlain: "A", scienceGradePlain: null, englishGradePlain: null, historyGradePlain: null, eighthMathGradeEnc: null, scienceGradeEnc: null, englishGradeEnc: null, historyGradeEnc: null }]);
    fakeDb.appeal.findMany.mockResolvedValueOnce([{ id: "a1", studentId: "s1", reportedGradePlain: "C", reportedAveragePlain: "71.25", reportedGradeEnc: null, reportedAverageEnc: null }]);

    expect(await backfillGrades()).toEqual({ students: 2, values: 3 });

    const entry = fakeDb.planEntry.update.mock.calls[0][0];
    expect(entry.data.gradePlain).toBeNull();
    expect((await openVault("s1")).grade("PlanEntry.grade", entry.data.gradeEnc)).toBe("B_PLUS");
    const profile = fakeDb.studentProfile.update.mock.calls[0][0];
    expect(profile.data).toMatchObject({ eighthMathGradePlain: null, scienceGradeEnc: null });
    expect((await openVault("s2")).grade("StudentProfile.eighthMathGrade", profile.data.eighthMathGradeEnc)).toBe("A");
    const appeal = fakeDb.appeal.update.mock.calls[0][0];
    expect(appeal.data).toMatchObject({ reportedGradePlain: null, reportedAveragePlain: null });
    expect(appealGrades(await openVault("s1"), appeal.data)).toEqual({ reportedGrade: "C", reportedAverage: 71.25 });
  });

  it("keeps a value that is already sealed, and does nothing when nothing is plain", async () => {
    fakeDb.planEntry.findMany.mockResolvedValueOnce([{ id: "e1", gradePlain: "B", gradeEnc: "gv1.kept", plan: { ownerId: "s1" } }]);
    await backfillGrades();
    expect(fakeDb.planEntry.update.mock.calls[0][0].data).toEqual({ gradeEnc: "gv1.kept", gradePlain: null });
    vi.clearAllMocks();
    expect(await backfillGrades()).toEqual({ students: 0, values: 0 });
    expect(fakeDb.planEntry.update).not.toHaveBeenCalled();
  });
});
