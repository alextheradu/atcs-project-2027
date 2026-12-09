"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { requireRole } from "@/lib/auth";
import { STUDENT_WORKSPACE_ROLES } from "@/lib/auth/student-access";
import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { openVault } from "@/lib/grade-vault";
import { snapshotExpiry } from "@/lib/onboarding/placement";
import { MAX_WANTED, WORKLOAD_KEY, aboutSchema, parsePlanPrefs, parseWorkload, planPrefsSchema, workloadSchema, type About } from "./prefs";

export type ActionResult = { ok: true } | { ok: false; error: string };
const fail = (error: string): ActionResult => ({ ok: false, error });
const NO_PROFILE = "Finish setting up your account first.";
const slug = z.string().regex(/^[a-z0-9-]{1,120}$/);

/** The caller's own profile id, or null. Ownership is the query: nobody can name another student's profile. */
const ownProfile = (userId: string) => db.studentProfile.findUnique({ where: { userId }, select: { id: true, planPrefs: true, snapshotExpiresAt: true } });

/** Wanted electives that are real, plannable classes. Anything else is dropped quietly. */
async function knownSlugs(slugs: string[]): Promise<string[]> {
  if (slugs.length === 0) return [];
  const rows = await db.course.findMany({ where: { slug: { in: slugs }, archived: false, plannable: true }, select: { slug: true } });
  const known = new Set(rows.map((r) => r.slug));
  return [...new Set(slugs)].filter((s) => known.has(s));
}

/** Free time per year, level preference per subject and wanted electives, for the suggestions on the Board. */
export async function savePlanPrefs(input: unknown): Promise<ActionResult> {
  const user = await requireRole(...STUDENT_WORKSPACE_ROLES);
  const p = planPrefsSchema.safeParse(input);
  if (!p.success) return fail("Those answers could not be saved. Check them and try again.");
  const profile = await ownProfile(user.id);
  if (!profile) return fail(NO_PROFILE);
  const data = { ...p.data, wanted: await knownSlugs(p.data.wanted) };
  await db.studentProfile.update({ where: { userId: user.id }, data: { planPrefs: data as unknown as Prisma.InputJsonValue } });
  revalidatePath("/board");
  return { ok: true };
}

/**
 * The onboarding answers as profile columns. Grades are sealed with the student's own key. An 8th grader's
 * grades are a snapshot that expires, so a grade typed after the first snapshot was cleared gets an expiry of its own.
 */
async function aboutData(user: { id: string; role: string }, about: About, snapshotExpiresAt: Date | null | undefined) {
  const vault = await openVault(user.id, { create: true });
  const anyGrade = !!(about.eighthMathGrade || about.scienceGrade || about.englishGrade || about.historyGrade);
  let expiry: { snapshotExpiresAt: Date } | undefined;
  if (user.role === "INCOMING" && anyGrade && !snapshotExpiresAt) {
    const windows = await db.timelineEvent.findMany({ where: { kind: "APPEAL_WINDOW", audience: { in: ["ALL", "INCOMING"] } }, select: { closesAt: true } });
    expiry = { snapshotExpiresAt: snapshotExpiry(windows) };
  }
  return {
    intendedMajor: about.intendedMajor || null,
    eighthMath: about.eighthMath,
    eighthMathGradeEnc: vault.seal("StudentProfile.eighthMathGrade", about.eighthMathGrade),
    scienceGradeEnc: vault.seal("StudentProfile.scienceGrade", about.scienceGrade),
    englishGradeEnc: vault.seal("StudentProfile.englishGrade", about.englishGrade),
    historyGradeEnc: vault.seal("StudentProfile.historyGrade", about.historyGrade),
    ...(about.languageStudied === "none" ? { languageStudied: null, languageLevel: null } : { languageStudied: about.languageStudied, languageLevel: about.languageLevel ?? 1 }),
    ...expiry,
  };
}

/**
 * The questions on the Board, saved together: interests plus the preferences above, and with `about` the
 * answers from onboarding too. One write, so a student never ends up with half of their answers. Only
 * interest tags that exist are kept.
 */
export async function saveAnswers(input: unknown): Promise<ActionResult> {
  const user = await requireRole(...STUDENT_WORKSPACE_ROLES);
  const p = z.object({ prefs: planPrefsSchema, interests: z.array(slug).max(40), about: aboutSchema.optional() }).safeParse(input);
  if (!p.success) return fail("Those answers could not be saved. Check them and try again.");
  const profile = await ownProfile(user.id);
  if (!profile) return fail(NO_PROFILE);
  const [wanted, tags] = await Promise.all([
    knownSlugs(p.data.prefs.wanted),
    db.interestTag.findMany({ where: { slug: { in: p.data.interests } }, select: { id: true } }),
  ]);
  await db.studentProfile.update({
    where: { userId: user.id },
    data: {
      planPrefs: { ...p.data.prefs, wanted } as unknown as Prisma.InputJsonValue, interests: { set: tags.map((t) => ({ id: t.id })) },
      ...(p.data.about ? await aboutData(user, p.data.about, profile.snapshotExpiresAt) : {}),
    },
  });
  revalidatePath("/board");
  return { ok: true };
}

/** "I want to take this" on a class page: adds or removes one class on the wanted list. */
export async function setWanted(input: unknown): Promise<ActionResult> {
  const user = await requireRole(...STUDENT_WORKSPACE_ROLES);
  const p = z.object({ slug, wanted: z.boolean() }).safeParse(input);
  if (!p.success) return fail("That class could not be saved.");
  const profile = await ownProfile(user.id);
  if (!profile) return fail(NO_PROFILE);
  const prefs = parsePlanPrefs(profile.planPrefs);
  const rest = prefs.wanted.filter((s) => s !== p.data.slug);
  if (p.data.wanted) {
    if (rest.length >= MAX_WANTED) return fail(`You can list up to ${MAX_WANTED} classes. Remove one first.`);
    if ((await knownSlugs([p.data.slug])).length === 0) return fail("That class is not available.");
    rest.push(p.data.slug);
  }
  await db.studentProfile.update({ where: { userId: user.id }, data: { planPrefs: { ...prefs, wanted: rest } as unknown as Prisma.InputJsonValue } });
  revalidatePath("/board");
  revalidatePath(`/courses/${p.data.slug}`);
  return { ok: true };
}

/** Admins edit the workload estimate behind "This year looks heavy" and the free time budgets. */
export async function saveWorkload(input: unknown): Promise<ActionResult> {
  const actor = await requireRole("ADMIN");
  const p = workloadSchema.safeParse(input);
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the numbers.");
  const before = await db.appSetting.findUnique({ where: { key: WORKLOAD_KEY } });
  await db.$transaction(async (tx) => {
    await tx.appSetting.upsert({
      where: { key: WORKLOAD_KEY },
      create: { key: WORKLOAD_KEY, value: p.data as unknown as Prisma.InputJsonValue, updatedById: actor.id },
      update: { value: p.data as unknown as Prisma.InputJsonValue, updatedById: actor.id },
    });
    await writeAudit({ actor, action: "settings.workload", entityType: "AppSetting", entityId: WORKLOAD_KEY, before: before ? (parseWorkload(before.value) as unknown as Prisma.InputJsonValue) : null, after: p.data as unknown as Prisma.InputJsonValue }, tx);
  });
  revalidatePath("/board");
  revalidatePath("/admin/major-guidance");
  return { ok: true };
}
