import { NextResponse } from "next/server";
import { authenticateAgent } from "@/lib/auth/agent";
import { runAsAgent } from "@/lib/auth/agent-context";
import { RPC, handleMessage, rpcError } from "@/lib/mcp/protocol";
import { depsFor } from "@/lib/mcp/server";
import { TOOLS } from "@/lib/mcp/tools";
import { RateLimitError, enforceLimit } from "@/lib/rate-limit";

/** The catalog CSV import is the largest thing an agent sends: 2 MB of text plus the JSON around it. */
const MAX_BODY_BYTES = 2_200_000;
const NO_STORE = { "Cache-Control": "no-store" };

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => NextResponse.json(body, { status, headers: { ...NO_STORE, ...headers } });
const clientKey = (req: Request) => req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
const tooMany = (e: RateLimitError) => json(rpcError(null, RPC.INVALID_REQUEST, e.message), 429, { "Retry-After": String(Math.ceil(e.retryAfterMs / 1000)) });

/**
 * The MCP endpoint for AI agents. A bearer token names a person, and the agent then acts as that person
 * through the same server actions as the website. No cookie is ever read here, so a web page cannot
 * make a signed-in browser call it, and no CORS headers are sent, so a browser script cannot read it.
 */
export async function POST(req: Request) {
  const auth = await authenticateAgent(req.headers.get("authorization"));
  if (!auth.ok) {
    try {
      enforceLimit("agentAuth", clientKey(req));
    } catch (e) {
      if (e instanceof RateLimitError) return tooMany(e);
      throw e;
    }
    if (auth.reason === "disabled") return json(rpcError(null, RPC.INVALID_REQUEST, "Agent access is turned off for this account."), 403);
    return json(rpcError(null, RPC.INVALID_REQUEST, "Send a valid agent token as a bearer token."), 401, { "WWW-Authenticate": 'Bearer realm="mcp"' });
  }
  const { ctx } = auth;

  try {
    enforceLimit("agent", ctx.tokenId);
  } catch (e) {
    if (e instanceof RateLimitError) return tooMany(e);
    throw e;
  }

  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return json(rpcError(null, RPC.INVALID_REQUEST, "The request is too large."), 413);
  const text = await req.text();
  if (text.length > MAX_BODY_BYTES) return json(rpcError(null, RPC.INVALID_REQUEST, "The request is too large."), 413);
  let message: unknown;
  try {
    message = JSON.parse(text);
  } catch {
    return json(rpcError(null, RPC.PARSE, "The body is not valid JSON."), 400);
  }

  const reply = await runAsAgent(ctx, () => handleMessage(message, depsFor(TOOLS, ctx)));
  if (!reply) return new NextResponse(null, { status: 202, headers: NO_STORE });
  return json(reply);
}

/** No server-to-client stream and no sessions: every call is one POST. */
const notAllowed = () => json(rpcError(null, RPC.INVALID_REQUEST, "Use POST."), 405, { Allow: "POST" });
export { notAllowed as GET, notAllowed as DELETE };
