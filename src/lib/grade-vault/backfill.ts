import { db } from "@/lib/db";
import { openVault, type Vault } from "./index";

type Client = Pick<typeof db, "gradeKey" | "planEntry" | "studentProfile" | "appeal">;

/**
 * Seals every grade still stored as plain text, then empties the plain column. Runs at start-up with the seed.
 * Safe to run again: a row with nothing plain is not touched, and a value that is already sealed is kept.
 * Counts only are returned, so nothing about a student reaches the log.
 */
export async function backfillGrades(client: Client = db): Promise<{ students: number; values: number }> {
  const vaults = new Map<string, Promise<Vault>>();
  const vaultOf = (userId: string) => {
    if (!vaults.has(userId)) vaults.set(userId, openVault(userId, { create: true, client }));
    return vaults.get(userId)!;
  };
  let values = 0;

  const entries = await client.planEntry.findMany({ where: { gradePlain: { not: null } }, select: { id: true, gradePlain: true, gradeEnc: true, plan: { select: { ownerId: true } } } });
  for (const e of entries) {
    const vault = await vaultOf(e.plan.ownerId);
    await client.planEntry.update({ where: { id: e.id }, data: { gradeEnc: e.gradeEnc ?? vault.seal("PlanEntry.grade", e.gradePlain), gradePlain: null } });
    values++;
  }

  const profiles = await client.studentProfile.findMany({
    where: { OR: [{ eighthMathGradePlain: { not: null } }, { scienceGradePlain: { not: null } }, { englishGradePlain: { not: null } }, { historyGradePlain: { not: null } }] },
  });
  for (const p of profiles) {
    const vault = await vaultOf(p.userId);
    await client.studentProfile.update({
      where: { id: p.id },
      data: {
        eighthMathGradeEnc: p.eighthMathGradeEnc ?? vault.seal("StudentProfile.eighthMathGrade", p.eighthMathGradePlain),
        scienceGradeEnc: p.scienceGradeEnc ?? vault.seal("StudentProfile.scienceGrade", p.scienceGradePlain),
        englishGradeEnc: p.englishGradeEnc ?? vault.seal("StudentProfile.englishGrade", p.englishGradePlain),
        historyGradeEnc: p.historyGradeEnc ?? vault.seal("StudentProfile.historyGrade", p.historyGradePlain),
        eighthMathGradePlain: null, scienceGradePlain: null, englishGradePlain: null, historyGradePlain: null,
      },
    });
    values++;
  }

  const appeals = await client.appeal.findMany({
    where: { OR: [{ reportedGradePlain: { not: null } }, { reportedAveragePlain: { not: null } }] },
    select: { id: true, studentId: true, reportedGradePlain: true, reportedAveragePlain: true, reportedGradeEnc: true, reportedAverageEnc: true },
  });
  for (const a of appeals) {
    const vault = await vaultOf(a.studentId);
    await client.appeal.update({
      where: { id: a.id },
      data: {
        reportedGradeEnc: a.reportedGradeEnc ?? vault.seal("Appeal.reportedGrade", a.reportedGradePlain),
        reportedAverageEnc: a.reportedAverageEnc ?? vault.seal("Appeal.reportedAverage", a.reportedAveragePlain === null ? null : Number(a.reportedAveragePlain)),
        reportedGradePlain: null, reportedAveragePlain: null,
      },
    });
    values++;
  }

  return { students: vaults.size, values };
}

/**
 * Start-up check. Throws when GRADE_VAULT_KEY is missing, or is not the secret the stored keys were sealed with,
 * so a release with the wrong secret fails before it serves a page instead of showing every student an error.
 */
export async function checkVaultKey(client: Pick<typeof db, "gradeKey"> = db): Promise<void> {
  const any = await client.gradeKey.findFirst({ select: { userId: true } });
  try {
    if (any) await openVault(any.userId, { client });
    else await openVault("start-up-check", { client });
  } catch (e) {
    const missing = e instanceof Error && e.message.includes("GRADE_VAULT_KEY");
    throw new Error(missing ? (e as Error).message : "grade vault: GRADE_VAULT_KEY is not the secret these grades were sealed with. Restore the original value.");
  }
}
