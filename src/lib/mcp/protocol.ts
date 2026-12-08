/**
 * Model Context Protocol over stateless HTTP: one JSON-RPC message in, one out. Pure, no framework imports.
 * Only tools are offered. There are no sessions, streams, resources or prompts.
 */

export const PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"] as const;
export const LATEST_PROTOCOL = PROTOCOL_VERSIONS[0];

export const RPC = { PARSE: -32700, INVALID_REQUEST: -32600, METHOD_NOT_FOUND: -32601, INVALID_PARAMS: -32602, INTERNAL: -32603 } as const;

export interface ToolInfo {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: { readOnlyHint: boolean; destructiveHint: boolean };
}

export interface ToolResult {
  content: { type: "text"; text: string }[];
  isError: boolean;
}

export interface McpDeps {
  serverInfo: { name: string; title: string; version: string };
  instructions: string;
  listTools(): ToolInfo[];
  /** Null means there is no such tool for this caller. */
  callTool(name: string, args: unknown): Promise<ToolResult | null>;
}

type Id = string | number;
export type RpcResponse = { jsonrpc: "2.0"; id: Id | null; result: unknown } | { jsonrpc: "2.0"; id: Id | null; error: { code: number; message: string } };

export const rpcError = (id: Id | null, code: number, message: string): RpcResponse => ({ jsonrpc: "2.0", id, error: { code, message } });
const ok = (id: Id, result: unknown): RpcResponse => ({ jsonrpc: "2.0", id, result });

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isId = (v: unknown): v is Id => typeof v === "string" || (typeof v === "number" && Number.isFinite(v));

export function toolText(value: unknown, isError = false): ToolResult {
  return { content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value) }], isError };
}

/** Answers one message. Null means it was a notification, which gets no reply. */
export async function handleMessage(msg: unknown, deps: McpDeps): Promise<RpcResponse | null> {
  // Batches left the protocol in 2025-06-18, and one call at a time keeps rate limits honest.
  if (!isRecord(msg) || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return rpcError(null, RPC.INVALID_REQUEST, "Send one JSON-RPC 2.0 request.");
  if (!("id" in msg)) return null;
  if (!isId(msg.id)) return rpcError(null, RPC.INVALID_REQUEST, "The id must be a string or a number.");
  const id = msg.id;
  const params = isRecord(msg.params) ? msg.params : {};

  switch (msg.method) {
    case "initialize": {
      const asked = params.protocolVersion;
      const version = (PROTOCOL_VERSIONS as readonly unknown[]).includes(asked) ? asked : LATEST_PROTOCOL;
      return ok(id, { protocolVersion: version, capabilities: { tools: { listChanged: false } }, serverInfo: deps.serverInfo, instructions: deps.instructions });
    }
    case "ping":
      return ok(id, {});
    case "tools/list":
      return ok(id, { tools: deps.listTools() });
    case "tools/call": {
      if (typeof params.name !== "string") return rpcError(id, RPC.INVALID_PARAMS, "Name the tool to call.");
      const args = params.arguments === undefined ? {} : params.arguments;
      if (!isRecord(args)) return rpcError(id, RPC.INVALID_PARAMS, "Tool arguments must be an object.");
      const result = await deps.callTool(params.name, args);
      if (!result) return rpcError(id, RPC.INVALID_PARAMS, `Unknown tool: ${params.name.slice(0, 80)}`);
      return ok(id, result);
    }
    default:
      return rpcError(id, RPC.METHOD_NOT_FOUND, "Method not found.");
  }
}
