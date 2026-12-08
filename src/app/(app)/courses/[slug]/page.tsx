export const instant = false;

import { WantButton } from "@/components/catalog/want-button";
import { parsePlanPrefs } from "@/lib/recommend/prefs";
import Link from "next/link";
import { Hint } from "@/components/ui/hint";
import { HINTS } from "@/lib/learn/content";
import { notFound } from "next/navigation";
import { StartAppealButton } from "@/components/appeals/start-button";
import { AddToBoardButton } from "@/components/catalog/add-to-board-button";
import { CourseFitList } from "@/components/eligibility/course-fit";
import { PriorMathField } from "@/components/eligibility/prior-math-field";
import { WaysIn } from "@/components/eligibility/ways-in";
import { Badge } from "@/components/ui/badge";
import { Dl } from "@/components/ui/page";
import { requirePageUser } from "@/lib/auth/page";
import { canUseStudentWorkspace } from "@/lib/auth/student-access";
import { prereqLines } from "@/lib/catalog/prereq-lines";
import { ROWS, rowFor } from "@/lib/board";
import { DEPT_LABEL, KIND_LABEL, LEVEL_LABEL, fmtCredits } from "@/lib/catalog/labels";
import { TEACHER_ASSISTANT_CREDITS, TEACHER_ASSISTANT_SLUG } from "@/lib/catalog/teacher-assistant";
import { db } from "@/lib/db";
import { openVault, profileGrades } from "@/lib/grade-vault";
import { an, canTakeAnswer, courseFit, gradeNeeded, gradeText, onEarlierRules, parseRule, ruleSlugs, rulesFor, waysIn, type PlanCourse } from "@/lib/eligibility";
import { levelRulesFor } from "@/lib/pathways/maps";
import { studentGrade } from "@/lib/pathways";
import { boardPlanId } from "@/lib/plans/load";
import { isEditable } from "@/lib/plans/schemas";
import type { RequirementKind } from "@/lib/requirements";
import { describeRule } from "@/lib/rules/describe";
import { cn } from "@/lib/utils";

const APPEAL_STATE: Record<string, string> = {
  DRAFT: "is not sent yet.", SUBMITTED: "was sent and is waiting.", UNDER_REVIEW: "is being reviewed.",
  APPROVED: "was approved.", DENIED: "was not approved. Open it to read why.",
};
/** The first grade the class is offered in from `from` on, or the last one offered. */
const suggestGrade = (grades: number[], from: number) => grades.find((g) => g >= Math.min(12, Math.max(9, from))) ?? grades[grades.length - 1] ?? 9;

const DOT = { eligible: "bg-green", warning: "bg-yellow", appeal: "bg-orange", locked: "bg-red" } as const;

export default async function CoursePage({ params }: { params: Promise<{ slug: string }> }) {
  const user = await requirePageUser();
  const { slug } = await params;
  if (!/^[a-z0-9-]{1,100}$/.test(slug)) notFound();
  const course = await db.course.findUnique({
    where: { slug },
    include: {
      requirements: true,
      interests: true,
      edgesTo: { include: { from: { select: { slug: true, name: true, archived: true } } } },
      edgesFrom: { include: { to: { select: { slug: true, name: true, archived: true, rules: true, priorRules: true, priorRulesThroughGradYear: true } } } },
    },
  });
  if (!course || (course.archived && user.role !== "COUNSELOR" && user.role !== "ADMIN")) notFound();
  const canEdit = user.role === "COUNSELOR" || user.role === "ADMIN";
  const student = canUseStudentWorkspace(user.role);

  // Check the class against the student's Board. Staff have no Board, so they see the requirement text only.
  // A student who was already partway through when the requirements changed keeps the earlier ones.
  const gradYear = student ? ((await db.studentProfile.findUnique({ where: { userId: user.id }, select: { gradYear: true } }))?.gradYear ?? null) : null;
  const earlier = onEarlierRules(course, gradYear);
  const rules = parseRule(rulesFor(course, gradYear));
  const planId = student ? await boardPlanId(user.id) : null;
  const plan = planId
    ? await db.plan.findUnique({ where: { id: planId }, include: { entries: { include: { course: { select: { slug: true, name: true } } } } } })
    : null;
  const wanted = rules ? ruleSlugs(rules) : [];
  const nameRows = wanted.length ? await db.course.findMany({ where: { slug: { in: wanted } }, select: { slug: true, name: true } }) : [];
  // Names of the rule's classes plus the student's own, so "You took X, but this needs Y" can name both.
  const names = { ...Object.fromEntries((plan?.entries ?? []).map((e) => [e.course.slug, e.course.name])), ...Object.fromEntries(nameRows.map((c) => [c.slug, c.name])) };
  // Only the signed-in student's own plan and profile are read here, so their own vault opens the grades.
  const vault = plan ? await openVault(user.id) : null;
  const profileRow = plan ? await db.studentProfile.findUnique({ where: { userId: user.id }, select: { eighthMath: true, eighthMathGradeEnc: true, currentGrade: true, planPrefs: true } }) : null;
  const profile = profileRow && vault ? { eighthMath: profileRow.eighthMath, eighthMathGrade: profileGrades(vault, profileRow).eighthMathGrade, currentGrade: profileRow.currentGrade, planPrefs: profileRow.planPrefs } : null;
  const placements: PlanCourse[] = (plan?.entries ?? []).map((e) => ({
    key: e.id, slug: e.course.slug, name: e.course.name, gradeLevel: e.gradeLevel, status: e.status, grade: vault?.grade("PlanEntry.grade", e.gradeEnc) ?? null,
    rules: null, prereqText: null, approvedAppeal: e.overrideAppealId !== null,
  }));
  // The student's most recent placement review for this class, so the page can point back to it.
  const appeal = student
    ? await db.appeal.findFirst({ where: { studentId: user.id, targetCourseId: course.id, status: { not: "WITHDRAWN" } }, orderBy: { updatedAt: "desc" }, select: { id: true, status: true } })
    : null;
  const approved = appeal?.status === "APPROVED";
  // Every class gets an answer once there is a Board; a class with no listed rule is checked by grade alone.
  const fits = plan ? courseFit({ slug: course.slug, gradesOffered: course.gradesOffered, rules, prereqText: earlier ? null : course.prereqText }, placements, { prior: profile ?? {}, names, approved }) : [];
  const onBoard = plan?.entries.find((e) => e.courseId === course.id);
  // Agree with the Board: a class you took is not judged again, and a planned one is judged in the grade it sits in.
  const taken = onBoard && onBoard.status !== "PLANNED" ? onBoard.status : undefined;
  const answer = canTakeAnswer(fits, { approved, currentGrade: profile?.currentGrade ?? null, taken, plannedGrade: onBoard?.status === "PLANNED" ? onBoard.gradeLevel : undefined });
  // The routes in, for the grade the answer is about: the planned grade, or the first grade still ahead.
  const nowGrade = studentGrade(profile?.currentGrade ?? null, plan?.entries ?? []);
  const focusFit = onBoard?.status === "PLANNED" ? fits.find((f) => f.grade === onBoard.gradeLevel) : fits.find((f) => f.grade >= (nowGrade ?? 9));
  const ways = !taken && !approved && focusFit && focusFit.result.status !== "ELIGIBLE" ? waysIn(focusFit.result.tree) : [];
  const boardSlugs = new Set((plan?.entries ?? []).map((e) => e.course.slug));
  const askPrior = !!focusFit?.result.leaves.some((l) => l.rule.type === "priorCoursework" && l.state === "missing");
  // Offer a review when the student is close (appealable, not just a missing partner class) or when a person decides
  // (a recommendation they may not get), never for a class they took, and only when no review is open already.
  const openAppeal = appeal && ["DRAFT", "SUBMITTED", "UNDER_REVIEW"].includes(appeal.status);
  const judged = onBoard?.status === "PLANNED" ? fits.filter((f) => f.grade === onBoard.gradeLevel) : fits;
  const coreqOnly = (f: (typeof fits)[number]) => f.result.unmet.length > 0 && f.result.unmet.every((l) => l.rule.type === "coreq");
  const canAsk = judged.length > 0 && !taken && !approved && !openAppeal &&
    (judged.some((f) => f.result.status === "NOT_ELIGIBLE_APPEALABLE" && !coreqOnly(f)) || judged.every((f) => f.result.status === "ELIGIBLE" && f.result.notes.length > 0));

  const grades = course.gradesOffered.filter((g) => g >= 9 && g <= 12);
  const teacherAssistant = course.slug === TEACHER_ASSISTANT_SLUG;
  const canAdd = !!plan && isEditable(plan.status) && !onBoard && !course.archived && course.plannable && grades.length > 0;
  const tags = course.requirements.map((r) => ({ kind: r.kind as RequirementKind, credits: Number(r.credits), provisional: r.provisional }));
  const row = ROWS.find((r) => r.key === rowFor(tags, course.department))!;
  const leadsFrom = course.edgesTo.filter((e) => !e.from.archived);
  // The grade each next class asks for in this one, read from that class's own rule.
  const leadsTo = course.edgesFrom.filter((e) => !e.to.archived).map((e) => ({ ...e, need: gradeNeeded(parseRule(rulesFor(e.to, gradYear)), course.slug) }));
  const estimated = leadsTo.some((e) => e.need?.basis === "initialAverage");
  const levelRules = levelRulesFor(course.slug, course.level);

  return (
    <article>
      <Link href="/courses" className="mb-3 inline-block text-sm text-muted transition-colors hover:text-fg">← Classes</Link>
      <header className={cn("mb-6", `subject-${row.key}`)}>
        <p className="ink text-sm font-semibold">{DEPT_LABEL[course.department]}</p>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-[28px] font-bold leading-[1.15] tracking-[-0.025em]">{course.name}</h1>
          {course.archived && <Badge tone="locked">Archived</Badge>}
        </div>
        <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[15px] text-muted">
          <span>{LEVEL_LABEL[course.level]}, <span className="num">{teacherAssistant ? TEACHER_ASSISTANT_CREDITS : fmtCredits(course.credits)}</span> credits, {teacherAssistant ? "half or full year" : course.duration === "HALF" ? "half year" : "full year"}
          {grades.length > 0 && <>, grades <span className="num">{grades.join(", ")}</span></>}</span>
          {/* The onboarding explainers, as the spec asks: the same words as the learn cards and Help. */}
          <Hint label="About levels and credits">{HINTS.levels} {HINTS.credits}</Hint>
        </p>
      </header>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-16">
      <div className="min-w-0">
      {student && !plan && (
        <p className="mb-6 text-[15px] text-muted">
          <Link href="/board" className="font-medium text-accent-ink hover:underline">Start your board</Link> to see if you can take this.
        </p>
      )}
      {answer && (
        <div className="soft mb-6 p-5">
          <p className="flex items-start gap-3 text-[17px] font-semibold leading-snug">
            <span aria-hidden className={cn("mt-[7px] size-2.5 shrink-0 rounded-full", DOT[answer.tone])} />
            {answer.text}
          </p>
          {/* With routes listed, they already say what is missing; the detail would repeat the first one. */}
          {answer.detail && !(focusFit && ways.length > 0) && <p className="mt-1.5 pl-[22px] text-[15px] text-muted">{answer.detail}</p>}
          {answer.note && <p className="mt-1.5 pl-[22px] text-[15px] text-muted">The school also decides: {answer.note}</p>}
          {answer.missing && <p className="mt-1.5 pl-[22px] text-[15px] text-muted">{answer.missing}</p>}
          {askPrior && <div className="mt-3 pl-[22px]"><PriorMathField initial={profile ? { eighthMath: profile.eighthMath, eighthMathGrade: profile.eighthMathGrade } : undefined} /></div>}
          {focusFit && ways.length > 0 && <div className="mt-4 pl-[22px]"><WaysIn ways={ways} names={names} gradeLevel={focusFit.grade} onBoard={boardSlugs} /></div>}
        </div>
      )}

      {appeal && (
        <p className="mb-4 text-[15px]">
          <Link href={`/appeals/${appeal.id}`} className="font-medium text-accent-ink hover:underline">Your placement review</Link>
          <span className="text-muted"> for this class {APPEAL_STATE[appeal.status]}</span>
        </p>
      )}

      {(canAdd || onBoard || canAsk || canEdit) && (
        <div className="mb-8 flex flex-wrap items-center gap-3">
          {canAdd && plan && (
            <AddToBoardButton planId={plan.id} courseId={course.id} grades={grades} suggested={suggestGrade(grades, profile?.currentGrade ? profile.currentGrade + 1 : (nowGrade ?? 9))} teacherAssistant={teacherAssistant} />
          )}
          {onBoard && (
            <p className="text-[15px]">
              On your board in {onBoard.gradeLevel}th grade. <Link href="/board" className="font-medium text-accent-ink hover:underline">Open my board</Link>
            </p>
          )}
          {canAdd && profile && <WantButton slug={course.slug} initial={parsePlanPrefs(profile.planPrefs).wanted.includes(course.slug)} />}
          {canAsk && <StartAppealButton slug={course.slug} className="btn" />}
          {canEdit && <Link className="btn btn-ghost" href={`/admin/catalog/${course.id}`}>Edit in catalog</Link>}
        </div>
      )}

        <div className="space-y-8">
          {course.description && <p className="max-w-[65ch] text-[15px] leading-relaxed">{course.description}</p>}

          {(course.prereqText || rules || earlier) && (
            <section>
              <div className="mb-2 flex items-center gap-1.5">
                <h2 className="eyebrow">What it takes</h2>
                <Hint label="About these requirements">From the Program of Studies. The school decides placement. {HINTS.pathways}</Hint>
              </div>
              {earlier && (
                <p className="soft mb-2 max-w-[65ch] px-4 py-2.5 text-[15px] leading-relaxed">
                  The requirements for this class changed. You started under the earlier ones, so those still apply to you{course.priorRulesThroughGradYear ? `, like everyone graduating in ${course.priorRulesThroughGradYear} or earlier` : ""}.
                </p>
              )}
              {course.prereqText && !earlier ? (
                <ul className="flex max-w-[65ch] flex-col gap-0.5">
                  {prereqLines(course.prereqText).map((line) => (
                    <li key={line.text} className="soft px-4 py-2.5 text-[15px] leading-relaxed">
                      {line.label && <span className="block text-[13px] text-muted">{line.label}</span>}
                      {line.text}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="max-w-[65ch] text-[15px] leading-relaxed">{rules ? describeRule(rules, names) : earlier ? "No requirement was listed before the change." : null}</p>
              )}
            </section>
          )}

          {fits.length > 1 && (
            <details className="group/grades">
              <summary className="cursor-pointer list-none text-sm font-medium text-accent-ink hover:underline [&::-webkit-details-marker]:hidden">
                <span className="group-open/grades:hidden">Check each grade</span>
                <span className="hidden group-open/grades:inline">Hide the grade by grade check</span>
              </summary>
              <div className="mt-3"><CourseFitList fits={fits} /></div>
            </details>
          )}

          {(leadsFrom.length > 0 || leadsTo.length > 0) && (
            <section>
              <h2 className="eyebrow mb-2">Pathway</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                {leadsFrom.length > 0 && (
                  <div>
                    <p className="mb-1.5 text-sm text-muted">Usually comes after</p>
                    <ul className="space-y-1">
                      {leadsFrom.map((e) => <li key={e.id}><Link href={`/courses/${e.from.slug}`} className="text-[15px] font-medium text-accent-ink hover:underline">{e.from.name}</Link></li>)}
                    </ul>
                  </div>
                )}
                {leadsTo.length > 0 && (
                  <div>
                    <p className="mb-1.5 text-sm text-muted">Leads to</p>
                    <ul className="space-y-1">
                      {leadsTo.map((e) => (
                        <li key={e.id} className="text-[15px]">
                          <Link href={`/courses/${e.to.slug}`} className="font-medium text-accent-ink hover:underline">{e.to.name}</Link>
                          {e.need && <span className="text-muted">, with {an(gradeText(e.need.grade))} or higher here</span>}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </section>
          )}

          {(levelRules.length > 0 || leadsTo.some((e) => e.need)) && (
            <section>
              <div className="mb-2 flex items-center gap-1.5">
                <h2 className="eyebrow">Grades you need</h2>
                <Hint label="About these grades">
                  From the Program of Studies. A grade gets you considered, and the school still decides placement.
                  {estimated && " Math looks at your first tests and quizzes, so your final grade is only an estimate."}
                </Hint>
              </div>
              {levelRules.length > 0 ? (
                <ul className="flex max-w-[65ch] flex-col gap-0.5">
                  {levelRules.map((r) => (
                    <li key={r.text} className="soft px-4 py-2.5 text-[15px] leading-relaxed">
                      <span className="block text-[13px] text-muted">{r.about === "stay" ? "To stay at your level" : "To move up a level"}</span>
                      {r.text} <span className="num whitespace-nowrap text-[13px] text-muted">p. {r.page}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="max-w-[65ch] text-[15px] text-muted">The grade each next class asks for is listed beside it under Leads to.</p>
              )}
            </section>
          )}

          {course.dualEnrollment && (
            <section>
              <h2 className="eyebrow mb-1">Dual enrollment</h2>
              <p className="text-[15px] text-muted">{course.dualEnrollmentNote || "Dual enrollment is available. Ask your counselor about college credit and registration."}</p>
            </section>
          )}
        </div>

      </div>

        <aside className="space-y-8 lg:sticky lg:top-24 lg:self-start">
          {course.requirements.length > 0 && (
            <section>
              <h2 className="eyebrow mb-3">Counts toward graduation</h2>
              <ul className="space-y-1">
                {course.requirements.map((r) => {
                  const key = ROWS.find((x) => x.kinds.includes(r.kind as RequirementKind))?.key ?? "elective";
                  return (
                    <li key={r.id} className={cn("text-sm", `subject-${key}`)}>
                      <span className="ink font-semibold">{KIND_LABEL[r.kind]}</span> <span className="num">{fmtCredits(r.credits)}</span> cr
                      {r.provisional && <span className="text-muted">, not confirmed yet</span>}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {course.requirements.length === 0 && (
            <section>
              <h2 className="eyebrow mb-1">Counts toward graduation</h2>
              <p className="text-sm text-muted">Total credits only, as an elective.</p>
            </section>
          )}
          {(course.sourcePage || course.interests.length > 0) && (
            <Dl
              items={[
                ...(course.sourcePage ? [{ label: "Program of Studies", value: <span className="num">p. {course.sourcePage}</span> }] : []),
                ...(course.interests.length ? [{ label: "Interests", value: course.interests.map((i) => i.label).join(", ") }] : []),
              ]}
            />
          )}
        </aside>
      </div>
    </article>
  );
}
