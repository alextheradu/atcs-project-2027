import { db } from "@/lib/db";
import type { AgentContext } from "./agent-context";
import { AGENT_ACCESS_KEY, agentAccessAllows, hashToken, isExpired, parseAgentAccess, parseBearer, type AgentAccessMode } from "./agent-token";
import type { Department, Role } from "./policy";

export async function getAgentAccess(): Promise<AgentAccessMode> {
  const row = await db.appSetting.findUnique({ where: { key: AGENT_ACCESS_KEY } });
  return parseAgentAccess(row?.value);
}

export type AgentAuth = { ok: true; ctx: AgentContext } | { ok: false; reason: "invalid" | "disabled" };

/** How stale lastUsedAt may get. Saves a write on every call of a busy agent. */
const TOUCH_EVERY_MS = 60_000;

/**
 * Turns an Authorization header into the person the agent acts as. The role and departments are read
 * from the database on every request, so a demotion or a deleted account takes effect on the next call.
 * A wrong, expired or removed token all look the same from outside.
 */
export async function authenticateAgent(header: string | null, now = new Date()): Promise<AgentAuth> {
  const token = parseBearer(header);
  if (!token) return { ok: false, reason: "invalid" };

  const row = await db.agentToken.findUnique({
    where: { tokenHash: hashToken(token) },
    select: { id: true, scope: true, expiresAt: true, lastUsedAt: true, user: { select: { id: true, email: true, name: true, role: true, departments: true } } },
  });
  if (!row || isExpired(row.expiresAt, now)) return { ok: false, reason: "invalid" };

  const role = row.user.role as Role;
  if (!agentAccessAllows(await getAgentAccess(), role)) return { ok: false, reason: "disabled" };

  if (!row.lastUsedAt || now.getTime() - row.lastUsedAt.getTime() > TOUCH_EVERY_MS) {
    await db.agentToken.updateMany({ where: { id: row.id }, data: { lastUsedAt: now } });
  }

  return {
    ok: true,
    ctx: {
      tokenId: row.id,
      scope: row.scope,
      user: { id: row.user.id, email: row.user.email, name: row.user.name, role, departments: row.user.departments as Department[] },
    },
  };
}
