import { describe, expect, it } from "vitest";
import { canSeeAppealGrade, canSeeGrades } from "./access";

describe("who may read a grade", () => {
  it("is the student and nobody else", () => {
    expect(canSeeGrades("s1", "s1")).toBe(true);
    expect(canSeeGrades("counselor", "s1")).toBe(false);
    expect(canSeeGrades("", "s1")).toBe(false);
  });
});

describe("the grade a student sends with a placement review", () => {
  const sent = { studentId: "s1", status: "SUBMITTED" };
  it("is always readable by the student", () => {
    expect(canSeeAppealGrade("s1", { studentId: "s1", status: "DRAFT" }, false)).toBe(true);
  });
  it("is readable by the staff who decide the request, once it is sent", () => {
    expect(canSeeAppealGrade("sup", sent, true)).toBe(true);
  });
  it("is hidden from staff who do not decide the request", () => {
    expect(canSeeAppealGrade("sup", sent, false)).toBe(false);
  });
  it("is hidden from staff while it is a draft", () => {
    expect(canSeeAppealGrade("sup", { studentId: "s1", status: "DRAFT" }, true)).toBe(false);
  });
});
