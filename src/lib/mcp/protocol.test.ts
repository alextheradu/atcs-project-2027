import { describe, expect, it, vi } from "vitest";
import { LATEST_PROTOCOL, RPC, handleMessage, toolText, type McpDeps } from "./protocol";

const deps = (over: Partial<McpDeps> = {}): McpDeps => ({
  serverInfo: { name: "test", title: "Test", version: "1" },
  instructions: "hello",
  listTools: () => [{ name: "a", title: "A", description: "does a", inputSchema: { type: "object" }, annotations: { readOnlyHint: true, destructiveHint: false } }],
  callTool: async (name) => (name === "a" ? toolText({ ok: true }) : null),
  ...over,
});
const req = (method: string, params?: unknown, id: unknown = 1) => ({ jsonrpc: "2.0", id, method, ...(params === undefined ? {} : { params }) });

describe("handleMessage", () => {
  it("initializes with the version the client asked for when it is known", async () => {
    const r = await handleMessage(req("initialize", { protocolVersion: "2025-06-18" }), deps());
    expect(r).toMatchObject({ id: 1, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "test" } } });
  });
  it("offers its latest version for an unknown one", async () => {
    const r = await handleMessage(req("initialize", { protocolVersion: "1999-01-01" }), deps());
    expect(r).toMatchObject({ result: { protocolVersion: LATEST_PROTOCOL } });
  });
  it("answers ping and lists tools", async () => {
    expect(await handleMessage(req("ping"), deps())).toEqual({ jsonrpc: "2.0", id: 1, result: {} });
    expect(await handleMessage(req("tools/list"), deps())).toMatchObject({ result: { tools: [{ name: "a" }] } });
  });
  it("calls a tool and returns its result", async () => {
    const callTool = vi.fn(async () => toolText({ n: 1 }));
    const r = await handleMessage(req("tools/call", { name: "a", arguments: { x: 1 } }, "abc"), deps({ callTool }));
    expect(callTool).toHaveBeenCalledWith("a", { x: 1 });
    expect(r).toEqual({ jsonrpc: "2.0", id: "abc", result: { content: [{ type: "text", text: '{"n":1}' }], isError: false } });
  });
  it("defaults missing arguments to an empty object", async () => {
    const callTool = vi.fn(async () => toolText("x"));
    await handleMessage(req("tools/call", { name: "a" }), deps({ callTool }));
    expect(callTool).toHaveBeenCalledWith("a", {});
  });
  it("refuses an unknown tool, bad arguments and a missing name", async () => {
    expect(await handleMessage(req("tools/call", { name: "nope" }), deps())).toMatchObject({ error: { code: RPC.INVALID_PARAMS } });
    expect(await handleMessage(req("tools/call", { name: "a", arguments: [1] }), deps())).toMatchObject({ error: { code: RPC.INVALID_PARAMS } });
    expect(await handleMessage(req("tools/call", {}), deps())).toMatchObject({ error: { code: RPC.INVALID_PARAMS } });
  });
  it("gives no reply to a notification and never runs a tool for one", async () => {
    const callTool = vi.fn(async () => toolText("x"));
    expect(await handleMessage({ jsonrpc: "2.0", method: "notifications/initialized" }, deps())).toBeNull();
    expect(await handleMessage({ jsonrpc: "2.0", method: "tools/call", params: { name: "a" } }, deps({ callTool }))).toBeNull();
    expect(callTool).not.toHaveBeenCalled();
  });
  it("rejects batches, wrong versions and unknown methods", async () => {
    expect(await handleMessage([req("ping")], deps())).toMatchObject({ id: null, error: { code: RPC.INVALID_REQUEST } });
    expect(await handleMessage({ id: 1, method: "ping" }, deps())).toMatchObject({ error: { code: RPC.INVALID_REQUEST } });
    expect(await handleMessage(req("ping", undefined, { a: 1 }), deps())).toMatchObject({ error: { code: RPC.INVALID_REQUEST } });
    expect(await handleMessage(req("resources/list"), deps())).toMatchObject({ id: 1, error: { code: RPC.METHOD_NOT_FOUND } });
  });
});
