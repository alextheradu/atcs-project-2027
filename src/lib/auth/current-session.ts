import { cookies } from "next/headers";
import { db } from "@/lib/db";

export const SESSION_COOKIES = ["authjs.session-token", "__Secure-authjs.session-token"];

/** The live database session behind this request's cookie, or null. */
export async function currentSession(): Promise<{ id: string; userId: string } | null> {
  const jar = await cookies();
  for (const name of SESSION_COOKIES) {
    const token = jar.get(name)?.value;
    if (!token) continue;
    const s = await db.session.findUnique({ where: { sessionToken: token }, select: { id: true, userId: true, expires: true } });
    if (s && s.expires > new Date()) return { id: s.id, userId: s.userId };
  }
  return null;
}
