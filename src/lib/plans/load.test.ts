import { beforeEach, describe, expect, it, vi } from "vitest";

const fakeDb = vi.hoisted(() => ({ plan: { findFirst: vi.fn() } }));
vi.mock("@/lib/db", () => ({ db: fakeDb }));

import { openVault } from "@/lib/grade-vault";
import { loadOwnedPlan, loadPlanForReview } from "./load";

const course = { slug: "algebra-i", name: "Algebra I", department: "MATH", level: "CP", duration: "FULL_YEAR", credits: 5, gradesOffered: [9], requirements: [], rules: null, priorRules: null, prereqText: null };
const row = { id: "p1", name: "Plan A", isPrimary: true, status: "SUBMITTED", ownerId: "s1", owner: { profile: { gradYear: 2028 } }, entries: [{ id: "e1", courseId: "c1", course, gradeLevel: 9, status: "COMPLETED", gradeEnc: "sealed:F", credits: 5, overrideAppealId: null, specialCase: null }] };

beforeEach(() => {
  vi.clearAllMocks();
  fakeDb.plan.findFirst.mockResolvedValue(row);
});

describe("grades on a plan", () => {
  it("are opened for the owner, with the owner's own vault", async () => {
    const data = await loadOwnedPlan("p1", "s1");
    expect(fakeDb.plan.findFirst.mock.calls[0][0].where).toEqual({ id: "p1", ownerId: "s1" });
    expect(openVault).toHaveBeenCalledWith("s1");
    expect(data?.entries[0].grade).toBe("F");
  });

  it("never reach a counselor or an admin reviewing the plan", async () => {
    const data = await loadPlanForReview("p1");
    expect(openVault).not.toHaveBeenCalled();
    expect(data?.entries[0].grade).toBeNull();
    expect(JSON.stringify(data)).not.toContain("sealed:");
  });
});
