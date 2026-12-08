import { z } from "zod";
import { ForbiddenError, UnauthenticatedError } from "@/lib/auth/guards";
import type { AgentContext } from "@/lib/auth/agent-context";
import { scopeAllows } from "@/lib/auth/agent-token";
import { RateLimitError } from "@/lib/rate-limit";
import { toolText, type McpDeps, type ToolInfo, type ToolResult } from "./protocol";
import type { Tool } from "./tools/define";

export const SERVER_INFO = { name: "pascack-course-planner", title: "Pascack Course Planner", version: "1.0.0" };

export const INSTRUCTIONS = [
  "You act as one person on the Pascack Course Planner, an unofficial student-made planner, with exactly that person's access. Call whoami first.",
  "Find courses with list_courses and read a plan with get_plan before changing it.",
  "Warnings (credits, requirements, eligibility) are advice and never block a change. The school decides real placement.",
  "Tools marked destructive cannot be undone: confirm with the person before calling them.",
  "Names, emails and grades of students are private. Do not repeat them outside this conversation.",
].join(" ");

/** The tools this person, with this token, can use. A read token is not shown the tools that change things. */
export function toolsFor(tools: readonly Tool[], ctx: Pick<AgentContext, "user" | "scope">): Tool[] {
  return tools.filter((t) => t.roles.includes(ctx.user.role) && scopeAllows(ctx.scope, t.write));
}

const schemaCache = new WeakMap<Tool, Record<string, unknown>>();
export function inputSchemaOf(tool: Tool): Record<string, unknown> {
  let s = schemaCache.get(tool);
  if (!s) {
    s = { ...(z.toJSONSchema(tool.input, { io: "input", unrepresentable: "any" }) as Record<string, unknown>), type: "object" };
    delete s.$schema;
    schemaCache.set(tool, s);
  }
  return s;
}

export const describeTool = (t: Tool): ToolInfo => ({
  name: t.name, title: t.title, description: t.description, inputSchema: inputSchemaOf(t),
  annotations: { readOnlyHint: !t.write, destructiveHint: t.destructive },
});

const isFailure = (v: unknown): v is { ok: false; error: string } =>
  typeof v === "object" && v !== null && (v as { ok?: unknown }).ok === false && typeof (v as { error?: unknown }).error === "string";

/**
 * Runs one tool for the caller. Null means the caller has no such tool, which covers a tool that does
 * not exist, one for another role, and a write tool asked for with a read token.
 * Must be called inside runAsAgent(), so the server actions see the same person.
 */
export async function callTool(tools: readonly Tool[], ctx: Pick<AgentContext, "user" | "scope">, name: string, args: unknown): Promise<ToolResult | null> {
  const tool = toolsFor(tools, ctx).find((t) => t.name === name);
  if (!tool) return null;

  const parsed = tool.input.safeParse(args);
  if (!parsed.success) {
    // Paths and messages only: the values the agent sent are never echoed or logged.
    const issues = parsed.error.issues.slice(0, 8).map((i) => `${i.path.join(".") || "input"}: ${i.message}`);
    return toolText({ ok: false, error: "The arguments are not valid.", issues }, true);
  }

  try {
    const result = await tool.run(parsed.data, ctx.user);
    if (isFailure(result)) return toolText(result, true);
    return toolText(result === undefined ? { ok: true } : result);
  } catch (e) {
    if (e instanceof ForbiddenError || e instanceof UnauthenticatedError) return toolText({ ok: false, error: "You do not have access to this." }, true);
    if (e instanceof RateLimitError) return toolText({ ok: false, error: e.message, retryAfterSeconds: Math.ceil(e.retryAfterMs / 1000) }, true);
    // The name of the error only. Messages can carry student data.
    console.error(`[mcp] ${tool.name} failed: ${e instanceof Error ? e.name : "unknown error"}`);
    return toolText({ ok: false, error: "Something went wrong. Nothing was changed, or the change was rolled back." }, true);
  }
}

export function depsFor(tools: readonly Tool[], ctx: Pick<AgentContext, "user" | "scope">): McpDeps {
  return {
    serverInfo: SERVER_INFO,
    instructions: INSTRUCTIONS,
    listTools: () => toolsFor(tools, ctx).map(describeTool),
    callTool: (name, args) => callTool(tools, ctx, name, args),
  };
}
