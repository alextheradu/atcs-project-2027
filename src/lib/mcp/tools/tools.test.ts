import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth/guards";

const state = vi.hoisted(() => ({ user: null as unknown, calls: [] as string[] }));
vi.mock("@/lib/db", () => {
  const model = (name: string) => new Proxy({}, {
    get: (_t, op: string) => async () => {
      state.calls.push(`${name}.${op}`);
      return op === "findMany" ? [] : op === "count" ? 0 : null;
    },
  });
  const db: unknown = new Proxy({}, {
    get: (_t, name: string) => (name === "$transaction" ? async (arg: unknown) => (typeof arg === "function" ? arg(db) : Promise.all(arg as unknown[])) : model(name)),
  });
  return { db };
});
vi.mock("@/lib/auth", async () => {
  const guards = await vi.importActual<typeof import("@/lib/auth/guards")>("@/lib/auth/guards");
  const policy = await vi.importActual<typeof import("@/lib/auth/policy")>("@/lib/auth/policy");
  const all = ["STUDENT", "INCOMING", "COUNSELOR", "SUPERVISOR", "ADMIN"] as const;
  return {
    ...guards, ...policy,
    requireUser: async () => guards.assertRole(state.user as SessionUser | null, all),
    requireRole: async (...roles: SessionUser["role"][]) => guards.assertRole(state.user as SessionUser | null, roles),
    getCurrentUser: async () => state.user,
    getUserSecurityPrefs: async () => ({ signOutOnLeave: false, sessionTimeoutMinutes: 15 }),
    signIn: vi.fn(), signOut: vi.fn(),
  };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: vi.fn(), delete: vi.fn() }), headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), notFound: vi.fn() }));

import { ForbiddenError, UnauthenticatedError } from "@/lib/auth/guards";
import { describeTool } from "../server";
import { TOOLS } from "./index";

const ROLES = ["STUDENT", "INCOMING", "COUNSELOR", "SUPERVISOR", "ADMIN"] as const;
const as = (role: SessionUser["role"]): SessionUser => ({ id: "u1", email: "x@pascack.org", name: null, role, departments: [] });
const refused = (v: unknown) => typeof v === "object" && v !== null && (v as { ok?: unknown }).ok === false;
const CHANGES = /\.(create|createMany|update|updateMany|upsert|delete|deleteMany)$/;

beforeEach(() => {
  state.user = null;
  state.calls.length = 0;
  process.env.AUTH_SECRET = "test-secret-test-secret-test-secret";
});

describe("the tool list", () => {
  it("has unique snake_case names, a title and a description", () => {
    const names = TOOLS.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const t of TOOLS) {
      expect(t.name, t.name).toMatch(/^[a-z][a-z0-9_]{2,63}$/);
      expect(t.title.length, t.name).toBeGreaterThan(3);
      expect(t.description.length, t.name).toBeGreaterThan(10);
      expect(t.roles.length, t.name).toBeGreaterThan(0);
      // House rule: no em dashes anywhere.
      expect(t.title + t.description, t.name).not.toContain(String.fromCharCode(8212));
    }
  });
  it("gives every tool an object input schema an agent can read", () => {
    for (const t of TOOLS) {
      const info = describeTool(t);
      expect(info.inputSchema.type, t.name).toBe("object");
      expect(() => JSON.stringify(info), t.name).not.toThrow();
    }
  });
  it("only tools that change nothing are read tools", () => {
    for (const t of TOOLS.filter((x) => x.destructive)) expect(t.write, t.name).toBe(true);
  });
});

describe("authorization", () => {
  it("does nothing at all without a signed-in person", async () => {
    for (const t of TOOLS) {
      state.calls.length = 0;
      await expect(t.run({}, as("ADMIN")), t.name).rejects.toBeInstanceOf(UnauthenticatedError);
      expect(state.calls, t.name).toEqual([]);
    }
  });

  it("refuses every role a tool is not for, before changing anything", async () => {
    let checked = 0;
    for (const t of TOOLS) {
      for (const role of ROLES.filter((r) => !t.roles.includes(r))) {
        state.user = as(role);
        state.calls.length = 0;
        let result: unknown;
        let error: unknown;
        try {
          result = await t.run({}, as(role));
        } catch (e) {
          error = e;
        }
        expect(error instanceof ForbiddenError || refused(result), `${t.name} as ${role}`).toBe(true);
        expect(state.calls.filter((c) => CHANGES.test(c)), `${t.name} as ${role}`).toEqual([]);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(150);
  });
});

/** Server actions an agent cannot call, each with the reason. Everything else must be a tool. */
const NOT_FOR_AGENTS: Record<string, string> = {
  "account/actions.ts#beginSignIn": "Signing in is a Google redirect in a browser.",
  "account/actions.ts#confirmAgeAndSignIn": "The age question is answered by a person in a browser.",
  "account/actions.ts#endSession": "An agent has no browser session to end. Remove its token instead.",
  "account/actions.ts#startLinkEmail": "Linking an email is a Google redirect in a browser.",
  "onboarding/actions.ts#answerAge": "The age question is answered by a person, before sign-in.",
  "notify/actions.ts#savePushSubscription": "A push subscription belongs to a browser and its session.",
  "mcp/actions.ts#createAgentToken": "An agent must not be able to mint tokens.",
  "mcp/actions.ts#revokeAgentToken": "Tokens are managed by their owner in the browser.",
  "mcp/actions.ts#setAgentAccess": "The switch for agent access stays with a person.",
};

describe("coverage", () => {
  const lib = path.resolve(__dirname, "../..");
  const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : /\.ts$/.test(f) && !/\.test\.ts$/.test(f) ? [p] : [];
  });
  const actions = walk(lib)
    .filter((f) => /^\s*"use server";/.test(readFileSync(f, "utf8")))
    .flatMap((f) => [...readFileSync(f, "utf8").matchAll(/^export async function (\w+)/gm)].map((m) => ({ key: `${path.relative(lib, f)}#${m[1]}`, file: path.relative(lib, f).replace(/\.ts$/, ""), name: m[1] })));
  const toolSource = ["read.ts", "write.ts"].map((f) => readFileSync(path.join(__dirname, f), "utf8")).join("\n");
  /** The action is imported from its own module and called somewhere in the tool files. */
  const used = (a: { file: string; name: string }) =>
    new RegExp(`import \\{[^}]*\\b${a.name}\\b[^}]*\\} from "@/lib/${a.file}"`).test(toolSource) && new RegExp(`\\b${a.name}\\(`).test(toolSource);

  it("finds the server actions", () => {
    expect(actions.length).toBeGreaterThan(80);
  });
  it("offers every server action as a tool, or says why not", () => {
    const missing = actions.filter((a) => !used(a) && !(a.key in NOT_FOR_AGENTS)).map((a) => a.key);
    expect(missing).toEqual([]);
  });
  it("keeps the exclusion list honest", () => {
    const keys = new Set(actions.map((a) => a.key));
    expect(Object.keys(NOT_FOR_AGENTS).filter((k) => !keys.has(k))).toEqual([]);
    expect(actions.filter((a) => a.key in NOT_FOR_AGENTS && used(a)).map((a) => a.key)).toEqual([]);
  });
});
