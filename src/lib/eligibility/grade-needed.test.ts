import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { gradeNeeded } from "./grade-needed";
import type { Rule } from "./types";

const seeded = JSON.parse(readFileSync(path.resolve("prisma/seed/rules.json"), "utf8")) as { slug: string; rules: Rule }[];
const rulesOf = (slug: string) => seeded.find((r) => r.slug === slug)?.rules ?? null;

describe("gradeNeeded", () => {
  it("is null without a rule or without a grade on that class", () => {
    expect(gradeNeeded(null, "geometry")).toBeNull();
    expect(gradeNeeded({ type: "completed", courses: ["geometry"] }, "geometry")).toBeNull();
    expect(gradeNeeded({ type: "minGrade", courses: ["geometry"], grade: "A", basis: "final" }, "algebra-i")).toBeNull();
  });
  it("takes the lowest grade when several routes name the class", () => {
    const rule: Rule = { type: "any", rules: [
      { type: "minGrade", courses: ["x"], grade: "A", basis: "final" },
      { type: "all", rules: [{ type: "minGrade", courses: ["x", "y"], grade: "B_MINUS", basis: "initialAverage" }, { type: "manual", label: "exam" }] },
    ] };
    expect(gradeNeeded(rule, "x")).toEqual({ grade: "B_MINUS", basis: "initialAverage" });
    expect(gradeNeeded(rule, "y")).toEqual({ grade: "B_MINUS", basis: "initialAverage" });
  });
  it("skips suggested requirements", () => {
    expect(gradeNeeded({ type: "minGrade", courses: ["x"], grade: "A", basis: "final", advisory: true }, "x")).toBeNull();
  });
  it("reads the Program of Studies thresholds from the seeded rules", () => {
    // Stay in Honors math: B in Honors Geometry (p. 30). Move up from Enhanced: A.
    expect(gradeNeeded(rulesOf("honors-algebra-ii-with-trigonometry"), "honors-geometry")?.grade).toBe("B");
    expect(gradeNeeded(rulesOf("honors-algebra-ii-with-trigonometry"), "geometry-enhanced")?.grade).toBe("A");
    // Stay in Enhanced: C+. Move up from College prep: A.
    expect(gradeNeeded(rulesOf("algebra-i-enhanced"), "geometry-enhanced")?.grade).toBe("C_PLUS");
    expect(gradeNeeded(rulesOf("algebra-i-enhanced"), "geometry")?.grade).toBe("A");
    expect(gradeNeeded(rulesOf("honors-chemistry"), "honors-biology")).toEqual({ grade: "B", basis: "final" });
    expect(gradeNeeded(rulesOf("algebra-i"), "geometry")).toBeNull();
  });
});
