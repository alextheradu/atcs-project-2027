/** The grade a class asks for in the one before it, read from its own rule. Pure. */
import { gradeRank, type Grade } from "./grades";
import type { Rule } from "./types";

export interface GradeNeeded {
  grade: Grade;
  /** "initialAverage": the school looks at early tests and quizzes, so a final grade is an estimate. */
  basis: "initialAverage" | "final";
}

/**
 * What `fromSlug` has to end with for a student to go on to the class these rules belong to. When more than
 * one route names the class, the lowest grade wins, since any one route is enough to be considered. Suggested
 * (advisory) leaves are skipped. Null when the rule sets no grade for that class.
 */
export function gradeNeeded(rules: Rule | null | undefined, fromSlug: string): GradeNeeded | null {
  if (!rules) return null;
  if (rules.type === "all" || rules.type === "any") {
    let low: GradeNeeded | null = null;
    for (const r of rules.rules) {
      const n = gradeNeeded(r, fromSlug);
      if (n && (!low || (gradeRank(n.grade) ?? 0) < (gradeRank(low.grade) ?? 0))) low = n;
    }
    return low;
  }
  if (rules.type !== "minGrade" || rules.advisory || !rules.courses.includes(fromSlug)) return null;
  return { grade: rules.grade, basis: rules.basis };
}
