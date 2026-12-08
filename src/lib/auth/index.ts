import { cache } from "react";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { agentContext } from "./agent-context";
import { auth } from "./config";
import { currentSession } from "./current-session";
import { assertRole, type SessionUser } from "./guards";
import type { Role } from "./policy";
import { DEFAULT_SESSION_TIMEOUT_MINUTES } from "./tab-session";

export { handlers, signIn, signOut } from "./config";
export * from "./guards";
export * from "./policy";

/** Request-scoped live session record behind the current cookie, if any. */
export const getCurrentSession = cache(async () => {
  await connection();
  return currentSession();
});

/** Request-scoped security preferences for the signed-in user. */
export const getUserSecurityPrefs = cache(async (userId: string) => {
  const row = await db.user.findUnique({
    where: { id: userId },
    select: { signOutOnLeave: true, sessionTimeoutMinutes: true },
  });
  return {
    signOutOnLeave: row?.signOutOnLeave ?? false,
    sessionTimeoutMinutes: row?.sessionTimeoutMinutes ?? DEFAULT_SESSION_TIMEOUT_MINUTES,
  };
});

const sessionUser = cache(async (): Promise<SessionUser | null> => {
  // Auth.js generates random values before touching request data. Opt out of prerendering first.
  await connection();
  const session = await auth();
  const u = session?.user;
  if (!u?.id) return null;
  return { id: u.id, email: u.email, name: u.name ?? null, role: u.role, departments: u.departments };
});

/**
 * The signed-in user or null. Reads cookies, so call it behind a Suspense boundary.
 * Inside an agent request (see ./agent-context) it is the person whose token the agent presented.
 */
export async function getCurrentUser(): Promise<SessionUser | null> {
  return agentContext()?.user ?? sessionUser();
}

export async function requireUser(): Promise<SessionUser> {
  return assertRole(await getCurrentUser(), ["STUDENT", "INCOMING", "COUNSELOR", "SUPERVISOR", "ADMIN"]);
}

/** Call first in every server action and route handler. Throws Unauthenticated or Forbidden. */
export async function requireRole(...roles: Role[]): Promise<SessionUser> {
  return assertRole(await getCurrentUser(), roles);
}
