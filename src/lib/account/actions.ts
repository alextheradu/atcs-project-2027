"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AGE_COOKIE, AGE_TTL_MS, signAge, verifyAge } from "@/lib/age-gate";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { signIn, signOut, requireUser } from "@/lib/auth";
import { SESSION_COOKIES, currentSession } from "@/lib/auth/current-session";
import { LINK_INTENT_COOKIE, LINK_INTENT_TTL_MS, signLinkIntent } from "@/lib/auth/link-intent";
import { OAUTH_RETURN_COOKIE, TAB_CLAIMED_COOKIE, isValidSessionTimeout, sessionExpiryFor } from "@/lib/auth/tab-session";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

export type SignInStep = { step: "ask" } | { step: "blocked" };

async function ageAnswer() {
  return verifyAge((await cookies()).get(AGE_COOKIE)?.value, process.env.AUTH_SECRET ?? "");
}

async function clearStaleSession() {
  const stale = await currentSession();
  const jar = await cookies();
  if (stale) await db.session.deleteMany({ where: { id: stale.id } });
  for (const name of SESSION_COOKIES) jar.delete(name);
  jar.delete(TAB_CLAIMED_COOKIE);
  jar.delete(OAUTH_RETURN_COOKIE);
}

/**
 * The sign-in button. A browser that already answered "13 or older" goes straight to Google. Any other is
 * told to ask first, so the age gate is enforced here and not only by what the page shows.
 */
export async function beginSignIn(): Promise<SignInStep> {
  const answer = await ageAnswer();
  if (answer === "under13") return { step: "blocked" };
  if (answer !== "over13") return { step: "ask" };
  await clearStaleSession();
  await signIn("google", { redirectTo: "/dashboard" });
  return { step: "ask" };
}

/** "Yes" in the age question: remember only that answer as a signed flag, then go to Google. An earlier "under 13" stays. */
export async function confirmAgeAndSignIn() {
  if ((await ageAnswer()) === "under13") redirect("/?error=under_13");
  (await cookies()).set(AGE_COOKIE, signAge("over13", process.env.AUTH_SECRET ?? ""), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: AGE_TTL_MS / 1000,
  });
  await clearStaleSession();
  await signIn("google", { redirectTo: "/dashboard" });
}

/**
 * Ends the session without redirecting, so the client can load a fresh document. A redirect from a server action
 * is a soft navigation: the hidden pages Next keeps for Back (the last student's Board, half-typed text) would stay
 * in the tab. Computers at school are shared, so sign-out must not leave them behind.
 */
export async function endSession() {
  await signOut({ redirect: false });
  const jar = await cookies();
  jar.delete(TAB_CLAIMED_COOKIE);
  jar.delete(OAUTH_RETURN_COOKIE);
}

/** Step 1 of linking a second email: remember the intent, then send the user to Google's account chooser. */
export async function startLinkEmail() {
  const user = await requireUser();
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not set");

  const jar = await cookies();
  jar.set(LINK_INTENT_COOKIE, signLinkIntent(user.id, secret), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: LINK_INTENT_TTL_MS / 1000,
  });
  jar.set(OAUTH_RETURN_COOKIE, "1", {
    httpOnly: false,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: LINK_INTENT_TTL_MS / 1000,
  });
  await signIn("google", { redirectTo: "/settings?link=ok" }, { prompt: "select_account" });
}

/**
 * Unlinking removes the address, the Google sign-in that came with it, and every other open session. Deleting
 * only the address would leave the Google account able to sign in as this user. Sessions do not record which
 * Google account opened them, so all but the one doing the unlinking are closed.
 */
export async function removeLinkedEmail(linkedEmailId: string) {
  const user = await requireUser();
  if (typeof linkedEmailId !== "string" || !linkedEmailId || linkedEmailId.length > 64) return;
  // Ownership check in the query itself.
  const row = await db.linkedEmail.findFirst({ where: { id: linkedEmailId, userId: user.id } });
  if (!row) return;
  const session = await currentSession();
  await db.$transaction(async (tx) => {
    await tx.linkedEmail.delete({ where: { id: row.id } });
    // Rows linked before providerAccountId was stored have no match here. Sign-in still turns their Google
    // account away, because its email no longer resolves to this user (see decideSignIn).
    if (row.providerAccountId) {
      await tx.account.deleteMany({ where: { provider: "google", providerAccountId: row.providerAccountId, userId: user.id } });
    }
    await tx.session.deleteMany({ where: { userId: user.id, ...(session ? { id: { not: session.id } } : {}) } });
    await writeAudit({ actor: user, action: "user.email_unlinked", entityType: "User", entityId: user.id }, tx);
  });
  revalidatePath("/settings");
}

const securitySchema = z.object({
  signOutOnLeave: z.boolean(),
  sessionTimeoutMinutes: z.number().int().refine(isValidSessionTimeout),
});

export async function saveSecuritySettings(input: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser();
  const parsed = securitySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check your choices and try again." };

  const { signOutOnLeave, sessionTimeoutMinutes } = parsed.data;
  const session = await currentSession();
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { signOutOnLeave, sessionTimeoutMinutes } });
    if (session) {
      await tx.session.updateMany({
        where: { id: session.id, userId: user.id },
        data: { expires: sessionExpiryFor(sessionTimeoutMinutes) },
      });
    }
  });
  revalidatePath("/settings");
  return { ok: true };
}
