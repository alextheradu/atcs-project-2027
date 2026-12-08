import { describe, expect, it } from "vitest";
import {
  DEFAULT_AGENT_ACCESS, agentAccessAllows, expiryFor, generateToken, hashToken, isExpired, parseAgentAccess, parseBearer, scopeAllows, tokenPrefix,
} from "./agent-token";

describe("generateToken", () => {
  it("makes a different, well-formed token each time", () => {
    const a = generateToken();
    const b = generateToken();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^pcp_[A-Za-z0-9_-]{43}$/);
  });
  it("hashes to a stable value that is not the token", () => {
    const t = generateToken();
    expect(hashToken(t)).toBe(hashToken(t));
    expect(hashToken(t)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(t)).not.toContain(t);
  });
  it("shows only a short prefix", () => {
    const t = generateToken();
    expect(tokenPrefix(t)).toHaveLength(10);
    expect(t.startsWith(tokenPrefix(t))).toBe(true);
  });
});

describe("parseBearer", () => {
  const t = generateToken();
  it("reads a bearer token", () => {
    expect(parseBearer(`Bearer ${t}`)).toBe(t);
    expect(parseBearer(`bearer   ${t} `)).toBe(t);
  });
  it("rejects anything else", () => {
    expect(parseBearer(null)).toBeNull();
    expect(parseBearer("")).toBeNull();
    expect(parseBearer(t)).toBeNull();
    expect(parseBearer(`Basic ${t}`)).toBeNull();
    expect(parseBearer("Bearer pcp_short")).toBeNull();
    expect(parseBearer(`Bearer ${t}x`)).toBeNull();
    expect(parseBearer(`Bearer ${t} extra`)).toBeNull();
    expect(parseBearer(`Bearer xyz_${t.slice(4)}`)).toBeNull();
  });
});

describe("agentAccessAllows", () => {
  it("off allows nobody", () => {
    for (const r of ["STUDENT", "INCOMING", "COUNSELOR", "SUPERVISOR", "ADMIN"] as const) expect(agentAccessAllows("OFF", r)).toBe(false);
  });
  it("admins only", () => {
    expect(agentAccessAllows("ADMINS", "ADMIN")).toBe(true);
    expect(agentAccessAllows("ADMINS", "COUNSELOR")).toBe(false);
    expect(agentAccessAllows("ADMINS", "STUDENT")).toBe(false);
  });
  it("staff excludes students", () => {
    expect(agentAccessAllows("STAFF", "SUPERVISOR")).toBe(true);
    expect(agentAccessAllows("STAFF", "COUNSELOR")).toBe(true);
    expect(agentAccessAllows("STAFF", "STUDENT")).toBe(false);
    expect(agentAccessAllows("STAFF", "INCOMING")).toBe(false);
  });
  it("everyone includes students", () => {
    expect(agentAccessAllows("EVERYONE", "INCOMING")).toBe(true);
  });
  it("falls back to the default for a bad stored value", () => {
    expect(parseAgentAccess("nonsense")).toBe(DEFAULT_AGENT_ACCESS);
    expect(parseAgentAccess(undefined)).toBe(DEFAULT_AGENT_ACCESS);
    expect(parseAgentAccess("EVERYONE")).toBe("EVERYONE");
  });
});

describe("expiry and scope", () => {
  const now = new Date("2026-12-07T12:00:00Z");
  it("expires at the stated time", () => {
    const exp = expiryFor(7, now);
    expect(isExpired(exp, now)).toBe(false);
    expect(isExpired(exp, exp)).toBe(true);
    expect(isExpired(exp, new Date(exp.getTime() + 1))).toBe(true);
  });
  it("a read token cannot write", () => {
    expect(scopeAllows("READ", false)).toBe(true);
    expect(scopeAllows("READ", true)).toBe(false);
    expect(scopeAllows("WRITE", true)).toBe(true);
    expect(scopeAllows("WRITE", false)).toBe(true);
  });
});
