/**
 * Agent tokens: pure helpers. No framework or database imports.
 * A token lets an AI agent act as the person who made it, with that person's live role and nothing more.
 */
import { createHash, randomBytes } from "node:crypto";
import type { Role } from "./policy";
import { isStaffRole } from "./policy";

export const TOKEN_PREFIX = "pcp_";
const TOKEN_PATTERN = /^pcp_[A-Za-z0-9_-]{43}$/;

export * from "./agent-limits";
import { AGENT_ACCESS_MODES, DEFAULT_AGENT_ACCESS, type AgentAccessMode, type AgentScope } from "./agent-limits";

export function isAgentAccessMode(v: unknown): v is AgentAccessMode {
  return typeof v === "string" && (AGENT_ACCESS_MODES as readonly string[]).includes(v);
}

export function parseAgentAccess(v: unknown): AgentAccessMode {
  return isAgentAccessMode(v) ? v : DEFAULT_AGENT_ACCESS;
}

/** Checked on every request, so turning access off stops tokens that already exist. */
export function agentAccessAllows(mode: AgentAccessMode, role: Role): boolean {
  switch (mode) {
    case "OFF":
      return false;
    case "ADMINS":
      return role === "ADMIN";
    case "STAFF":
      return isStaffRole(role);
    case "EVERYONE":
      return true;
  }
}

/** 256 random bits. Shown to the person once and never stored. */
export function generateToken(): string {
  return TOKEN_PREFIX + randomBytes(32).toString("base64url");
}

/** The token is already high entropy, so a plain hash is enough to keep the stored value useless. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Enough of the token to tell two apart in a list, not enough to use. */
export function tokenPrefix(token: string): string {
  return token.slice(0, TOKEN_PREFIX.length + 6);
}

/** The token from an Authorization header, or null when it is missing or not shaped like one of ours. */
export function parseBearer(header: string | null | undefined): string | null {
  if (!header) return null;
  const m = /^Bearer\s+(\S+)$/i.exec(header.trim());
  if (!m || !TOKEN_PATTERN.test(m[1])) return null;
  return m[1];
}

export function isExpired(expiresAt: Date, now = new Date()): boolean {
  return expiresAt.getTime() <= now.getTime();
}

export function expiryFor(days: number, now = new Date()): Date {
  return new Date(now.getTime() + days * 86_400_000);
}

/** A read token can look. Only a write token can change anything. */
export function scopeAllows(scope: AgentScope, write: boolean): boolean {
  return !write || scope === "WRITE";
}
