"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { ForbiddenError, requireRole, requireUser } from "@/lib/auth";
import { getAgentAccess } from "@/lib/auth/agent";
import { agentContext } from "@/lib/auth/agent-context";
import {
  AGENT_ACCESS_KEY, AGENT_ACCESS_MODES, AGENT_SCOPES, MAX_TOKENS_PER_USER, MAX_TOKEN_NAME, TOKEN_LIFETIME_DAYS, agentAccessAllows, expiryFor, generateToken,
  hashToken, tokenPrefix,
} from "@/lib/auth/agent-token";
import { db } from "@/lib/db";

export type ActionResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };
const fail = (error: string): ActionResult => ({ ok: false, error });

/**
 * The controls on the agent channel belong to a person in a browser. An agent that could mint tokens
 * would outlive its own token being removed, so these actions refuse to run for one.
 */
function humanOnly() {
  if (agentContext()) throw new ForbiddenError();
}

const createSchema = z.object({
  name: z.string().trim().min(1, "Give the token a name.").max(MAX_TOKEN_NAME),
  scope: z.enum(AGENT_SCOPES),
  days: z.union(TOKEN_LIFETIME_DAYS.map((d) => z.literal(d))),
});

/** Makes a token for the signed-in person. The token is returned once, here, and only its hash is kept. */
export async function createAgentToken(input: unknown): Promise<ActionResult<{ token: string }>> {
  humanOnly();
  const user = await requireUser();
  const p = createSchema.safeParse(input);
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the token settings.");
  if (!agentAccessAllows(await getAgentAccess(), user.role)) return fail("Agent access is not turned on for your account.");
  if ((await db.agentToken.count({ where: { userId: user.id } })) >= MAX_TOKENS_PER_USER) return fail(`You can have up to ${MAX_TOKENS_PER_USER} tokens. Remove one first.`);

  const token = generateToken();
  await db.$transaction(async (tx) => {
    const row = await tx.agentToken.create({
      data: { userId: user.id, name: p.data.name, tokenHash: hashToken(token), prefix: tokenPrefix(token), scope: p.data.scope, expiresAt: expiryFor(p.data.days) },
      select: { id: true },
    });
    await writeAudit({ actor: user, action: "agent_token.created", entityType: "AgentToken", entityId: row.id, after: { scope: p.data.scope, days: p.data.days } }, tx);
  });
  revalidatePath("/settings");
  return { ok: true, data: { token } };
}

/** Removes one of the signed-in person's own tokens. It stops working on the next request. */
export async function revokeAgentToken(tokenId: unknown): Promise<ActionResult> {
  humanOnly();
  const user = await requireUser();
  const id = z.string().regex(/^[a-z0-9]{1,64}$/i).safeParse(tokenId);
  if (!id.success) return fail("Token not found.");
  // Ownership is part of the query, so someone else's token is simply not found.
  const row = await db.agentToken.findFirst({ where: { id: id.data, userId: user.id }, select: { id: true } });
  if (!row) return fail("Token not found.");
  await db.$transaction(async (tx) => {
    await tx.agentToken.delete({ where: { id: row.id } });
    await writeAudit({ actor: user, action: "agent_token.revoked", entityType: "AgentToken", entityId: row.id }, tx);
  });
  revalidatePath("/settings");
  return { ok: true };
}

/** Admins choose who may connect an agent. Checked on every agent request, so it also stops existing tokens. */
export async function setAgentAccess(input: unknown): Promise<ActionResult> {
  humanOnly();
  const actor = await requireRole("ADMIN");
  const p = z.enum(AGENT_ACCESS_MODES).safeParse(input);
  if (!p.success) return fail("Invalid choice.");
  const before = await getAgentAccess();
  await db.$transaction(async (tx) => {
    await tx.appSetting.upsert({
      where: { key: AGENT_ACCESS_KEY },
      create: { key: AGENT_ACCESS_KEY, value: p.data, updatedById: actor.id },
      update: { value: p.data, updatedById: actor.id },
    });
    await writeAudit({ actor, action: "settings.agent_access", entityType: "AppSetting", entityId: AGENT_ACCESS_KEY, before: { value: before }, after: { value: p.data } }, tx);
  });
  revalidatePath("/admin/settings");
  revalidatePath("/settings");
  return { ok: true };
}
