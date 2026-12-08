/**
 * The agent a request is running for, if any. Set only by the MCP route after it has checked the token.
 * Server actions read the user through getCurrentUser(), which looks here first, so an agent passes through
 * exactly the same requireRole() and ownership checks as the website.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import type { AgentScope } from "./agent-token";
import type { SessionUser } from "./guards";

export interface AgentContext {
  user: SessionUser;
  tokenId: string;
  scope: AgentScope;
}

// One store per process, even when the dev server reloads this module.
const g = globalThis as unknown as { __agentContext?: AsyncLocalStorage<AgentContext> };
const store = (g.__agentContext ??= new AsyncLocalStorage<AgentContext>());

export function runAsAgent<T>(ctx: AgentContext, fn: () => Promise<T>): Promise<T> {
  return store.run(ctx, fn);
}

export function agentContext(): AgentContext | null {
  return store.getStore() ?? null;
}
