import { courseFit, parseRule, rulesFor, type EvalResult, type PlanCourse, type VersionedRules } from "@/lib/eligibility";
import { bestFit } from "@/lib/pathways";
import { db } from "@/lib/db";
import { openVault } from "@/lib/grade-vault";

/**
 * How a course fits the student's primary plan, at the grade where it fits best. Null when no 9 to 12 grade offers it.
 * It reads the student's grades, so `userId` must be the signed-in user.
 */
export async function bestFitOf(
  userId: string,
  course: { slug: string; gradesOffered: number[]; prereqText: string | null } & VersionedRules,
): Promise<EvalResult | null> {
  const [plan, row, vault] = await Promise.all([
    db.plan.findFirst({ where: { ownerId: userId, isPrimary: true }, include: { entries: { include: { course: { select: { slug: true, name: true } } } } } }),
    db.studentProfile.findUnique({ where: { userId }, select: { eighthMath: true, eighthMathGradeEnc: true, gradYear: true } }),
    openVault(userId),
  ]);
  const profile = row ? { eighthMath: row.eighthMath, eighthMathGrade: vault.grade("StudentProfile.eighthMathGrade", row.eighthMathGradeEnc), gradYear: row.gradYear } : null;
  const rules = parseRule(rulesFor(course, profile?.gradYear));
  const placements: PlanCourse[] = (plan?.entries ?? []).map((e) => ({
    key: e.id, slug: e.course.slug, name: e.course.name, gradeLevel: e.gradeLevel, status: e.status, grade: vault.grade("PlanEntry.grade", e.gradeEnc),
    rules: null, prereqText: null, approvedAppeal: e.overrideAppealId !== null,
  }));
  const names = Object.fromEntries(placements.map((p) => [p.slug, p.name]));
  return bestFit(courseFit({ slug: course.slug, gradesOffered: course.gradesOffered, rules, prereqText: course.prereqText }, placements, { prior: profile ?? {}, names }))?.result ?? null;
}
