export const instant = false;

import { redirect } from "next/navigation";
import { Wizard } from "@/components/onboarding/wizard";
import { DraftProvider } from "@/components/draft-state";
import { SessionGuard } from "@/components/session-guard";
import { getCurrentSession, getUserSecurityPrefs } from "@/lib/auth";
import { requirePageUser } from "@/lib/auth/page";
import { canUseStudentWorkspace } from "@/lib/auth/student-access";
import { db } from "@/lib/db";
import { openVault, profileGrades } from "@/lib/grade-vault";
import { needsOnboarding, latestPolicies } from "@/lib/onboarding/gate";

const SUMMARY: Record<string, string> = {
  PRIVACY: "What we collect (name, email, grade, your plan), who sees it, and how to delete it. We never store your age.",
  TERMS: "This is an unofficial tool. It does not place you in courses and suggestions can be wrong.",
};

export default async function Onboarding() {
  const [user, session] = await Promise.all([requirePageUser(), getCurrentSession()]);
  if (!session) redirect("/");
  if (!canUseStudentWorkspace(user.role)) redirect("/dashboard");
  if (user.role !== "ADMIN" && !(await needsOnboarding(user))) redirect("/dashboard");

  const [progress, profile, policies, interests, row, acceptances, security] = await Promise.all([
    db.onboardingProgress.findUnique({ where: { userId: user.id } }),
    db.studentProfile.findUnique({
      where: { userId: user.id },
      select: {
        cohort: true,
        currentGrade: true,
        intendedMajor: true,
        eighthMath: true,
        eighthMathGradeEnc: true,
        scienceGradeEnc: true,
        englishGradeEnc: true,
        historyGradeEnc: true,
        languageStudied: true,
        languageLevel: true,
        honestyConfirmedAt: true,
        interests: { select: { slug: true } },
      },
    }),
    latestPolicies(),
    db.interestTag.findMany({ orderBy: { label: "asc" }, select: { slug: true, label: true } }),
    db.user.findUnique({ where: { id: user.id }, select: { onboardedAt: true, ageConfirmed13At: true } }),
    db.policyAcceptance.findMany({ where: { userId: user.id }, select: { documentId: true } }),
    getUserSecurityPrefs(user.id),
  ]);

  const grades = profileGrades(await openVault(user.id), profile);
  const acceptedIds = new Set(acceptances.map((a) => a.documentId));
  const policiesAccepted = policies.length > 0 && policies.every((p) => acceptedIds.has(p.id));
  const reprompt = !!row?.onboardedAt && !!profile && user.role !== "ADMIN";

  // A new policy version re-prompts onboarded users at the policy step only.
  let startStep = row?.onboardedAt ? 1 : (progress?.step ?? 0);
  if (user.role === "ADMIN") startStep = progress?.step === 7 ? 0 : (progress?.step ?? 0);
  return (
    <main className="min-h-dvh px-4 py-14">
      <DraftProvider userId={user.id}>
        <SessionGuard sessionId={session.id} signOutOnLeave={security.signOutOnLeave} timeoutMinutes={security.sessionTimeoutMinutes} />
        <Wizard
        startStep={profile ? Math.max(startStep, 0) : 0}
        reprompt={reprompt}
        cohort={profile?.cohort ?? null}
        initial={{
          grade: profile?.currentGrade ?? null,
          ageConfirmed: !!row?.ageConfirmed13At && !!profile,
          policiesAccepted: !reprompt && policiesAccepted,
          eighthMath: profile?.eighthMath ?? "",
          eighthMathGrade: grades.eighthMathGrade ?? "",
          scienceGrade: grades.scienceGrade ?? "",
          englishGrade: grades.englishGrade ?? "",
          historyGrade: grades.historyGrade ?? "",
          languageStudied: profile?.languageStudied ?? "none",
          languageLevel: profile?.languageLevel ?? 1,
          interests: profile?.interests.map((i) => i.slug) ?? [],
          honestyConfirmed: !!profile?.honestyConfirmedAt,
          intendedMajor: profile?.intendedMajor ?? "",
        }}
        needsAgeBox
        interests={interests}
        policies={policies.map((p) => ({ id: p.id, kind: p.kind, title: p.title, summary: SUMMARY[p.kind] ?? "", href: p.kind === "PRIVACY" ? "/privacy" : "/terms" }))}
      /></DraftProvider>
    </main>
  );
}
