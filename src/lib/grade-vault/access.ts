/**
 * Who may read a grade. Pure, so the rule has one home and a test.
 *
 * Grades on the Board, from a transcript import and from onboarding belong to the student alone. Counselors,
 * supervisors and admins never receive them, not even for a plan they are reviewing.
 */
export const canSeeGrades = (viewerId: string, ownerId: string) => viewerId === ownerId;

/**
 * The one exception. A placement review asks the student for a grade so the reviewer can read it, and the student
 * chooses to send it. The people who decide that request (the supervisor of its department, or an admin) see that
 * one grade once it is sent, never a draft. Counselors can read a request but do not decide it, so they do not.
 * Set this to false to hide it from every member of staff.
 */
export const REVIEWERS_SEE_APPEAL_GRADE = true;

export function canSeeAppealGrade(viewerId: string, appeal: { studentId: string; status: string }, decidesAppeal: boolean): boolean {
  if (canSeeGrades(viewerId, appeal.studentId)) return true;
  return REVIEWERS_SEE_APPEAL_GRADE && decidesAppeal && appeal.status !== "DRAFT";
}
