"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AGE_COOKIE, verifyAge } from "@/lib/age-gate";
import { revalidatePath } from "next/cache";
import { signIn, signOut, requireUser } from "@/lib/auth";
import { currentSession } from "@/lib/auth/current-session";
import { LINK_INTENT_COOKIE, LINK_INTENT_TTL_MS, signLinkIntent } from "@/lib/auth/link-intent";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

export async function signInWithGoogle() {
  // The age gate is enforced here too, not only in the button state. Staff and returning users who
  // already confirmed are covered by the cookie lasting a few hours; anyone else must answer first.
  const answer = verifyAge((await cookies()).get(AGE_COOKIE)?.value, process.env.AUTH_SECRET ?? "");
  if (answer !== "over13") redirect("/?error=age_required");
  await signIn("google", { redirectTo: "/dashboard" });
}

/**
 * Ends the session without redirecting, so the client can load a fresh document. A redirect from a server action
 * is a soft navigation: the hidden pages Next keeps for Back (the last student's Board, half-typed text) would stay
 * in the tab. Computers at school are shared, so sign-out must not leave them behind.
 */
export async function endSession() {
  await signOut({ redirect: false });
}

/** Step 1 of linking a second email: remember the intent, then send the user to Google's account chooser. */
export async function startLinkEmail() {
  const user = await requireUser();
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not set");

  (await cookies()).set(LINK_INTENT_COOKIE, signLinkIntent(user.id, secret), {
    httpOnly: true,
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
