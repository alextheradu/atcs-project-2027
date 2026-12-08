import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ForbiddenError, type SessionUser } from "@/lib/auth/guards";
import { RateLimitError } from "@/lib/rate-limit";
import { callTool, describeTool, toolsFor } from "./server";
import { ADMINS, EVERYONE, read, write } from "./tools/define";

const user = (role: SessionUser["role"]): SessionUser => ({ id: "u1", email: "x@pascack.org", name: null, role, departments: [] });
const look = read({ name: "look", title: "Look", description: "Looks.", roles: EVERYONE, run: async () => ({ seen: true }) });
const change = write({ name: "change", title: "Change", description: "Changes.", roles: EVERYONE, input: z.object({ note: z.string().max(5) }), run: async (a) => ({ ok: true, data: a.note }) });
const adminOnly = write({ name: "admin_only", title: "Admin", description: "Admin.", roles: ADMINS, destructive: true, run: async () => ({ ok: true }) });
const tools = [look, change, adminOnly];
const text = (r: Awaited<ReturnType<typeof callTool>>) => JSON.parse(r!.content[0].text);

describe("toolsFor", () => {
  it("shows a read token only the tools that look", () => {
    expect(toolsFor(tools, { user: user("ADMIN"), scope: "READ" }).map((t) => t.name)).toEqual(["look"]);
  });
  it("shows a role only its own tools", () => {
    expect(toolsFor(tools, { user: user("STUDENT"), scope: "WRITE" }).map((t) => t.name)).toEqual(["look", "change"]);
    expect(toolsFor(tools, { user: user("ADMIN"), scope: "WRITE" }).map((t) => t.name)).toEqual(["look", "change", "admin_only"]);
  });
  it("describes a tool with an object schema and honest hints", () => {
    expect(describeTool(change)).toMatchObject({ name: "change", inputSchema: { type: "object", required: ["note"] }, annotations: { readOnlyHint: false, destructiveHint: false } });
    expect(describeTool(look).annotations).toEqual({ readOnlyHint: true, destructiveHint: false });
    expect(describeTool(adminOnly).annotations.destructiveHint).toBe(true);
  });
});

describe("callTool", () => {
  it("runs a tool with parsed arguments", async () => {
    const r = await callTool(tools, { user: user("STUDENT"), scope: "WRITE" }, "change", { note: "hi" });
    expect(r?.isError).toBe(false);
    expect(text(r)).toEqual({ ok: true, data: "hi" });
  });
  it("a read token cannot call a tool that changes things", async () => {
    const run = vi.fn(async () => ({ ok: true }));
    const t = write({ name: "w", title: "W", description: "W.", roles: EVERYONE, run });
    expect(await callTool([t], { user: user("ADMIN"), scope: "READ" }, "w", {})).toBeNull();
    expect(run).not.toHaveBeenCalled();
  });
  it("another role's tool does not exist for the caller", async () => {
    expect(await callTool(tools, { user: user("STUDENT"), scope: "WRITE" }, "admin_only", {})).toBeNull();
    expect(await callTool(tools, { user: user("STUDENT"), scope: "WRITE" }, "nope", {})).toBeNull();
  });
  it("rejects bad arguments without running or echoing them", async () => {
    const r = await callTool(tools, { user: user("STUDENT"), scope: "WRITE" }, "change", { note: "secret-and-too-long" });
    expect(r?.isError).toBe(true);
    expect(r!.content[0].text).not.toContain("secret");
    expect(text(r).issues[0]).toMatch(/^note: /);
  });
  it("marks a refused action as an error", async () => {
    const t = write({ name: "w", title: "W", description: "W.", roles: EVERYONE, run: async () => ({ ok: false, error: "Plan not found." }) });
    const r = await callTool([t], { user: user("STUDENT"), scope: "WRITE" }, "w", {});
    expect(r?.isError).toBe(true);
    expect(text(r).error).toBe("Plan not found.");
  });
  it("turns a forbidden action into a plain refusal", async () => {
    const t = write({ name: "w", title: "W", description: "W.", roles: EVERYONE, run: async () => { throw new ForbiddenError(); } });
    const r = await callTool([t], { user: user("STUDENT"), scope: "WRITE" }, "w", {});
    expect(text(r)).toEqual({ ok: false, error: "You do not have access to this." });
  });
  it("reports a rate limit with when to retry", async () => {
    const t = read({ name: "r", title: "R", description: "R.", roles: EVERYONE, run: async () => { throw new RateLimitError(4200); } });
    expect(text(await callTool([t], { user: user("STUDENT"), scope: "READ" }, "r", {}))).toMatchObject({ ok: false, retryAfterSeconds: 5 });
  });
  it("never leaks an unexpected error's message", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const t = read({ name: "r", title: "R", description: "R.", roles: EVERYONE, run: async () => { throw new Error("student jane@example.com has grade F"); } });
    const r = await callTool([t], { user: user("STUDENT"), scope: "READ" }, "r", {});
    expect(r?.isError).toBe(true);
    expect(r!.content[0].text).not.toContain("jane");
    expect(JSON.stringify(log.mock.calls)).not.toContain("jane");
    log.mockRestore();
  });
});
