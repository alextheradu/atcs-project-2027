import { db } from "@/lib/db";
import { CLOSED_VAULT, openVault, type Vault } from "@/lib/grade-vault";
import type { PickerCourse } from "@/lib/catalog/filter";
import { parseRule, rulesFor, type Rule } from "@/lib/eligibility";
import type { RequirementKind } from "@/lib/requirements";
import type { EntryView } from "./view";

function present(plan: NonNullable<Awaited<ReturnType<typeof findPlan>>>, vault: Vault) {
  // The owner's graduating class picks the rule set when a class's requirements have changed.
  const gradYear = plan.owner.profile?.gradYear ?? null;
  const entries: EntryView[] = plan.entries.map((e) => ({
    id: e.id,
    courseId: e.courseId,
    slug: e.course.slug,
    name: e.course.name,
    department: e.course.department,
    level: e.course.level,
    duration: e.course.duration,
    gradeLevel: e.gradeLevel,
    status: e.status,
    grade: vault.grade("PlanEntry.grade", e.gradeEnc),
    credits: Number(e.credits),
    courseCredits: Number(e.course.credits),
    gradesOffered: e.course.gradesOffered,
    tags: e.course.requirements.map((r) => ({ kind: r.kind as RequirementKind, credits: Number(r.credits), provisional: r.provisional })),
    rules: parseRule(rulesFor(e.course, gradYear)),
    prereqText: e.course.prereqText,
    approvedAppeal: e.overrideAppealId !== null,
    specialCase: e.specialCase,
  }));
  return { plan: { id: plan.id, name: plan.name, isPrimary: plan.isPrimary, status: plan.status, ownerId: plan.ownerId, gradYear }, entries };
}

const findPlan = (where: { id: string; ownerId?: string }) =>
  db.plan.findFirst({
    where,
    include: {
      owner: { select: { profile: { select: { gradYear: true } } } },
      entries: { include: { course: { include: { requirements: true } } }, orderBy: [{ gradeLevel: "asc" }, { createdAt: "asc" }] },
    },
  });

/**
 * The owner's plan with its entries and their grades, or null. Ownership is part of the query.
 * `ownerId` must be the signed-in user: this is the only loader that opens the grades.
 */
export async function loadOwnedPlan(planId: string, ownerId: string) {
  const plan = await findPlan({ id: planId, ownerId });
  return plan ? present(plan, await openVault(ownerId)) : null;
}

/**
 * Any plan, for the counselor and admin read-only view. Callers must check the role first.
 * Grades belong to the student, so every `grade` here is null and the vault is never opened.
 */
export async function loadPlanForReview(planId: string) {
  const plan = await findPlan({ id: planId });
  return plan ? present(plan, CLOSED_VAULT) : null;
}

/**
 * Everything the add-course panel can search, as a slim list. `gradYear` is the plan owner's graduating class,
 * so each class carries the requirements that apply to that student.
 */
export async function loadPickerCourses(gradYear: number | null = null): Promise<(PickerCourse & { tags: { kind: RequirementKind; credits: number; provisional: boolean }[]; courseCredits: number; rules: Rule | null; prereqText: string | null })[]> {
  const rows = await db.course.findMany({
    where: { archived: false, plannable: true },
    orderBy: { name: "asc" },
    include: { interests: { select: { slug: true } }, requirements: true },
  });
  return rows.map((c) => ({
    id: c.id,
    slug: c.slug,
    name: c.name,
    department: c.department,
    level: c.level,
    duration: c.duration,
    credits: Number(c.credits),
    courseCredits: Number(c.credits),
    gradesOffered: c.gradesOffered,
    interests: c.interests.map((i) => i.slug),
    tags: c.requirements.map((r) => ({ kind: r.kind as RequirementKind, credits: Number(r.credits), provisional: r.provisional })),
    rules: parseRule(rulesFor(c, gradYear)),
    prereqText: c.prereqText,
  }));
}

/** The plan shown on a student's Board: their primary plan, otherwise the one they changed most recently. */
export async function boardPlanId(ownerId: string): Promise<string | null> {
  const plan = await db.plan.findFirst({ where: { ownerId }, orderBy: [{ isPrimary: "desc" }, { updatedAt: "desc" }], select: { id: true } });
  return plan?.id ?? null;
}
