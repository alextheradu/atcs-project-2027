"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { SAVE_INTERRUPTED, useDraftState } from "@/components/draft-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Row, Rows, Section } from "@/components/ui/page";
import { DEFAULT_TOKEN_LIFETIME_DAYS, MAX_TOKENS_PER_USER, MAX_TOKEN_NAME, TOKEN_LIFETIME_DAYS, type AgentScope } from "@/lib/auth/agent-limits";
import { createAgentToken, revokeAgentToken } from "@/lib/mcp/actions";

export interface TokenRow {
  id: string;
  name: string;
  prefix: string;
  scope: AgentScope;
  expired: boolean;
  expires: string;
  lastUsed: string | null;
}

const LIFETIME_LABEL: Record<number, string> = { 7: "7 days", 30: "30 days", 90: "90 days", 365: "1 year" };

/** Tokens that let an AI agent act as the signed-in person. A new token is shown once, right after it is made. */
export function AgentTokens({ tokens }: { tokens: TokenRow[] }) {
  const router = useRouter();
  const [name, setName, nameDraft] = useDraftState("settings:agent-token-name", "");
  const [scope, setScope] = useState<AgentScope>("READ");
  const [days, setDays] = useState<number>(DEFAULT_TOKEN_LIFETIME_DAYS);
  const [fresh, setFresh] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const full = tokens.length >= MAX_TOKENS_PER_USER;

  function create() {
    setError(null);
    const submitted = name;
    start(async () => {
      try {
        const r = await createAgentToken({ name: submitted, scope, days });
        if (r.ok && r.data) {
          nameDraft.commit(submitted);
          setName("");
          setFresh(r.data.token);
          setCopied(false);
          router.refresh();
        } else if (!r.ok) {
          setError(r.error);
        }
      } catch {
        setError(SAVE_INTERRUPTED);
      }
    });
  }

  function revoke(id: string) {
    setError(null);
    start(async () => {
      try {
        const r = await revokeAgentToken(id);
        if (r.ok) router.refresh();
        else setError(r.error);
      } catch {
        setError(SAVE_INTERRUPTED);
      }
    });
  }

  const endpoint = typeof window === "undefined" ? "/api/mcp" : `${window.location.origin}/api/mcp`;

  return (
    <Section
      split
      title="AI agents"
      description="Let an AI agent work on this site as you."
      hint="An agent with a token can do what you can do here and nothing more. A read token can only look. Treat a token like a password: anyone who has it acts as you until you remove it."
    >
      {fresh && (
        <div role="status" className="soft mb-4 px-4 py-3">
          <p className="text-[14px] font-medium">Copy this token now. It will not be shown again.</p>
          <p className="num mt-2 break-all text-[13px]">{fresh}</p>
          <p className="mt-2 text-[13px] text-muted">Server address: <span className="num">{endpoint}</span>. Send the token as a bearer token.</p>
          <div className="mt-3 flex items-center gap-2">
            <Button
              size="sm"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(fresh);
                  setCopied(true);
                } catch {
                  setCopied(false);
                }
              }}
            >
              {copied ? "Copied" : "Copy token"}
            </Button>
            <Button size="sm" onClick={() => setFresh(null)}>Done</Button>
          </div>
        </div>
      )}

      <Rows>
        {tokens.map((t) => (
          <Row
            key={t.id}
            title={t.name}
            description={<><span className="num">{t.prefix}…</span> · {t.lastUsed ? `Last used ${t.lastUsed}` : "Never used"} · {t.expired ? "Expired" : "Expires"} {t.expires}</>}
          >
            <Badge tone={t.expired ? "neutral" : t.scope === "WRITE" ? "warning" : "neutral"}>{t.expired ? "Expired" : t.scope === "WRITE" ? "Read and write" : "Read only"}</Badge>
            <Button size="sm" variant="danger" disabled={pending} onClick={() => revoke(t.id)}>Remove</Button>
          </Row>
        ))}
        <Row title={tokens.length ? "New token" : "No tokens yet"} description={full ? `You can have up to ${MAX_TOKENS_PER_USER} tokens. Remove one first.` : "Name it after the agent that will use it."}>
          <input
            aria-label="Token name"
            className="input w-auto min-w-[160px]"
            placeholder="Name"
            maxLength={MAX_TOKEN_NAME}
            value={name}
            disabled={full}
            onChange={(e) => setName(e.target.value)}
          />
          <select aria-label="What the agent can do" className="input w-auto" value={scope} disabled={full} onChange={(e) => setScope(e.target.value === "WRITE" ? "WRITE" : "READ")}>
            <option value="READ">Read only</option>
            <option value="WRITE">Read and write</option>
          </select>
          <select aria-label="How long the token lasts" className="input w-auto" value={days} disabled={full} onChange={(e) => setDays(Number(e.target.value))}>
            {TOKEN_LIFETIME_DAYS.map((d) => (
              <option key={d} value={d}>{LIFETIME_LABEL[d]}</option>
            ))}
          </select>
          <Button size="sm" variant="primary" disabled={pending || full || !name.trim()} onClick={create}>Create</Button>
        </Row>
      </Rows>
      {error && <p role="alert" className="mt-3 text-[13px] text-red">{error}</p>}
    </Section>
  );
}
