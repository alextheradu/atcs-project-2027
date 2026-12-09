export const instant = false;

import Link from "next/link";
import { redirect } from "next/navigation";
import { Board } from "@/components/board/board";
import { StarterNote, StudentNotes, UnreadNotes } from "@/components/board/notes";
import { StartBoard } from "@/components/board/start-board";
import { PlacementTests } from "@/components/board/placement-tests";
import { SpecialCases } from "@/components/board/special-cases";
import { ReviewPanel } from "@/components/plan-review/review-panel";
import { EmptyState } from "@/components/ui/empty-state";
import { requirePageUser } from "@/lib/auth/page";
import { canUseStudentWorkspace } from "@/lib/auth/student-access";
import { db } from "@/lib/db";
import { openVault, profileGrades } from "@/lib/grade-vault";
import { loadGuidance } from "@/lib/guidance/load";
import { homeFor } from "@/lib/nav";
import { loadComments } from "@/lib/plan-review/load";
import { boardPlanId, loadOwnedPlan, loadPickerCourses } from "@/lib/plans/load";
import { parsePlanPrefs } from "@/lib/recommend";
import { loadWorkload } from "@/lib/recommend/load";
import { getGraduationConfig } from "@/lib/requirements/config";
import { cn } from "@/lib/utils";

type BoardView = "plan" | "special-cases" | "placement-tests";

/** Placement tests are for students who have not started 9th grade. Admins see every student page. */
const seesPlacementTests = (role: string) => role === "INCOMING" || role === "ADMIN";

function BoardTabs({ view = "plan", role }: { view?: BoardView; role: string }) {
  return (
    <nav aria-label="Board view" className="mb-6 flex flex-wrap gap-1">
      {[
        { href: "/board", label: "Plan", active: view === "plan" },
        ...(seesPlacementTests(role) ? [{ href: "/board?view=placement-tests", label: "Placement tests", active: view === "placement-tests" }] : []),
        { href: "/board?view=special-cases", label: "Special cases", active: view === "special-cases" },
      ].map(({ href, label, active }) => (
        <Link key={href} href={href} aria-current={active ? "page" : undefined} className={cn(
          "flex h-9 items-center rounded-full px-4 text-[14px] transition-colors",
          active ? "bg-fill-2 font-semibold text-fg" : "text-muted hover:text-fg",
        )}>
          {label}
        </Link>
      ))}
    </nav>
  );
}

/** The student's one plan. The primary plan if there is one, otherwise their most recent. */
export default async function BoardPage({ searchParams }: { searchParams: Promise<{ tour?: string; view?: string }> }) {
  const user = await requirePageUser();
  if (!canUseStudentWorkspace(user.role)) redirect(homeFor(user.role));
  const { tour, view } = await searchParams;
  // Notes are the only in-app place for notifications, so every Board view shows them, not only a filled plan.
  const notes = (
    <ul className="mb-6 space-y-1.5 text-[14px] empty:hidden">
      <UnreadNotes userId={user.id} />
      <StudentNotes userId={user.id} role={user.role} />
      <StarterNote userId={user.id} />
    </ul>
  );

  if (view === "placement-tests" && seesPlacementTests(user.role)) {
    return (
      <div>
        <h1 className="mb-4 text-[28px] font-bold leading-[1.15] tracking-[-0.025em]">My board</h1>
        <BoardTabs view="placement-tests" role={user.role} />
        {notes}
        <PlacementTests userId={user.id} />
      </div>
    );
  }

  if (view === "special-cases") {
    return (
      <div>
        <h1 className="mb-4 text-[28px] font-bold leading-[1.15] tracking-[-0.025em]">My board</h1>
        <BoardTabs view="special-cases" role={user.role} />
        {notes}
        <SpecialCases studentName={user.name} />
      </div>
    );
  }

  const planId = await boardPlanId(user.id);
  const data = planId ? await loadOwnedPlan(planId, user.id) : null;

  if (!data) {
    return (
      <div>
        <h1 className="mb-4 text-[28px] font-bold leading-[1.15] tracking-[-0.025em]">My board</h1>
        <BoardTabs role={user.role} />
        {notes}
        <EmptyState
          title="Your board is empty"
          description="Start one to see what you need to graduate."
          action={<StartBoard />}
        />
      </div>
    );
  }

  const [courses, interests, config, profile, guidanceConfig, comments, workload, commented, vault] = await Promise.all([
    loadPickerCourses(data.plan.gradYear),
    db.interestTag.findMany({ orderBy: { label: "asc" }, select: { slug: true, label: true } }),
    getGraduationConfig(),
    db.studentProfile.findUnique({
      where: { userId: user.id },
      select: {
        eighthMath: true, eighthMathGradeEnc: true, intendedMajor: true, currentGrade: true, planPrefs: true, scienceGradeEnc: true, englishGradeEnc: true,
        historyGradeEnc: true, languageStudied: true, languageLevel: true, interests: { select: { slug: true } },
      },
    }),
    loadGuidance(),
    loadComments(data.plan.id),
    loadWorkload(),
    db.planComment.findMany({ where: { planId: data.plan.id, entryId: { not: null } }, select: { entryId: true }, distinct: ["entryId"] }),
    openVault(user.id),
  ]);
  // The signed-in student's own grades, opened with their own key.
  const grades = profileGrades(vault, profile);
  const mine = profile?.interests.map((i) => i.slug) ?? [];
  const LANGS = ["chinese", "french", "italian", "spanish"] as const;
  const studied = LANGS.find((l) => l === profile?.languageStudied) ?? null;
  const { plan, entries } = data;

  return (
    <div>
      <Board
        title="My board"
        plan={plan}
        entries={entries}
        courses={courses}
        interests={interests}
        rules={config.rules}
        settings={config.settings}
        prior={{ eighthMath: profile?.eighthMath ?? null, eighthMathGrade: grades.eighthMathGrade }}
        suggest={{
          prefs: parsePlanPrefs(profile?.planPrefs),
          answered: profile?.planPrefs != null,
          interests: mine,
          language: studied,
          starter: profile ? {
            interests: mine, eighthMath: profile.eighthMath, mathGrade: grades.eighthMathGrade, scienceGrade: grades.scienceGrade, englishGrade: grades.englishGrade,
            historyGrade: grades.historyGrade, language: studied && profile.languageLevel ? { name: studied, level: profile.languageLevel } : null,
          } : null,
          about: {
            intendedMajor: profile?.intendedMajor ?? "", eighthMath: profile?.eighthMath ?? "", eighthMathGrade: grades.eighthMathGrade ?? "", scienceGrade: grades.scienceGrade ?? "",
            englishGrade: grades.englishGrade ?? "", historyGrade: grades.historyGrade ?? "", languageStudied: studied ?? "none", languageLevel: profile?.languageLevel ?? 1,
          },
          incoming: user.role === "INCOMING",
          workload,
          canSave: !!profile,
        }}
        commented={commented.flatMap((c) => (c.entryId ? [c.entryId] : []))}
        currentGrade={profile?.currentGrade ?? null}
        navigation={<BoardTabs role={user.role} />}
        guidance={{ config: guidanceConfig, intendedMajor: profile?.intendedMajor ?? null }}
        tour={tour === "1"}
        footer={<ReviewPanel planId={plan.id} status={plan.status} isOwner canReview={false} comments={comments} entries={entries.map((e) => ({ id: e.id, name: e.name }))} />}
        notes={
          <>
            <UnreadNotes userId={user.id} />
            <StudentNotes userId={user.id} role={user.role} />
            <StarterNote userId={user.id} />
          </>
        }
      />
    </div>
  );
}
