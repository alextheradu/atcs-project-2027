# AI agents (MCP)

`POST /api/mcp` is a Model Context Protocol server. An AI agent that holds a person's token can read and change what that person can read and change on the website, and nothing more.

## How access works

- A token belongs to one account. The agent **acts as that person**: the route looks the token up, loads the person's current role and departments, and runs the request inside `runAsAgent()` (`src/lib/auth/agent-context.ts`). `getCurrentUser()` returns that person, so every existing `requireRole()` and ownership check applies unchanged. There is no agent role and no second set of rules.
- Every tool that changes something calls the **same server action** the website calls (`src/lib/mcp/tools/write.ts`). Validation, rate limits, notifications and the audit log are the existing ones. The tool files never write to the database.
- Read tools (`src/lib/mcp/tools/read.ts`) show what the matching page shows the same person. Each starts with `requireRole()` and scopes its query by owner or department.
- A token is **read only** or **read and write**. A read token is not even shown the tools that change things.
- Tokens are 256 random bits, shown once. Only a SHA-256 hash is stored. They expire (7 days to 1 year) and can be removed at any time in Settings, under Security.
- An admin chooses who may connect an agent in Admin settings: off, admins only (the default), staff, or everyone. It is checked on every request, so turning it off stops tokens that already exist. A demoted or deleted account loses its access on the next call.
- Audit rows written through a token carry `via = "agent:<token id>"`.

## What an agent cannot do

It cannot do anything its owner cannot do. On top of that, these stay with a person in a browser (`NOT_FOR_AGENTS` in `src/lib/mcp/tools/tools.test.ts`): signing in and out, the 13 or older question, linking an email (a Google redirect), turning on push for a browser, making or removing tokens, and the agent access setting itself.

## Connecting

1. Sign in, open Settings, Security, AI agents. Name the token, pick read only or read and write, create it and copy it.
2. Point the agent at `https://<your domain>/api/mcp` with the header `Authorization: Bearer <token>`.

Keep the token private. Anyone who has it can act as its owner, subject to the access controls above.

```bash
# Claude Code
claude mcp add --transport http pascack https://<your domain>/api/mcp --header "Authorization: Bearer pcp_..."
```

Any client that speaks MCP over HTTP with a custom header works. Clients that only support OAuth sign-in do not: there is no OAuth flow.

## Protocol

Stateless streamable HTTP: one JSON-RPC message per POST, one JSON reply. `initialize`, `ping`, `tools/list` and `tools/call` are supported. No sessions, no server stream (`GET` is 405), no resources or prompts, no batches. The handler is `src/lib/mcp/protocol.ts`, written by hand so there is no new dependency.

Limits: 300 calls per 5 minutes per token, 20 failed sign-ins per 10 minutes per IP, plus every per-action limit the website has. Request bodies up to 2.2 MB (the catalog CSV import).

## Adding a feature

A new server action must be offered as a tool or listed in `NOT_FOR_AGENTS` with a reason. `tools.test.ts` fails otherwise. The same file checks that every tool refuses an anonymous caller and every role it is not for, before anything is written. Describe the tool for an agent that has never seen the site, mark it `destructive` when it cannot be undone, and reuse the action's zod schema as the input.
