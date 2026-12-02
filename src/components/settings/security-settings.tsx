"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { DraftNotice, SAVE_INTERRUPTED, useDraftState } from "@/components/draft-state";
import { Button } from "@/components/ui/button";
import { Row, Rows, Section } from "@/components/ui/page";
import { saveSecuritySettings } from "@/lib/account/actions";
import { SESSION_TIMEOUT_LABELS, SESSION_TIMEOUT_OPTIONS } from "@/lib/auth/tab-session";

interface Props {
  initial: {
    signOutOnLeave: boolean;
    sessionTimeoutMinutes: number;
  };
}

export function SecuritySettings({ initial }: Props) {
  const router = useRouter();
  const [form, setForm, draft] = useDraftState("settings:security", initial);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  function save() {
    setMsg(null);
    start(async () => {
      try {
        const r = await saveSecuritySettings(form);
        if (r.ok) {
          draft.commit(form);
          setMsg({ ok: true, text: "Saved." });
          router.refresh();
        } else {
          setMsg({ ok: false, text: r.error });
        }
      } catch {
        setMsg({ ok: false, text: SAVE_INTERRUPTED });
      }
    });
  }

  return (
    <Section
      split
      title="Session and sign-out"
      description="Control when this account signs out automatically."
      hint="Useful on shared or school computers."
    >
      <Rows>
        <Row
          title="Sign out when you leave"
          description="End your session when you close this tab, open a new tab, or navigate to another site. Refreshing keeps you signed in."
        >
          <input
            type="checkbox"
            aria-label="Sign out when you leave"
            checked={form.signOutOnLeave}
            onChange={(e) => setForm((prev) => ({ ...prev, signOutOnLeave: e.target.checked }))}
          />
        </Row>
        <Row
          title="Time out after inactivity"
          description="Sign out automatically after this long with no activity."
        >
          <select
            aria-label="Time out after inactivity"
            className="input w-auto min-w-[140px]"
            value={form.sessionTimeoutMinutes}
            onChange={(e) => setForm((prev) => ({ ...prev, sessionTimeoutMinutes: Number(e.target.value) }))}
          >
            {SESSION_TIMEOUT_OPTIONS.map((m) => (
              <option key={m} value={m}>{SESSION_TIMEOUT_LABELS[m]}</option>
            ))}
          </select>
        </Row>
      </Rows>
      <div className="mt-4 flex items-center gap-3">
        <Button variant="primary" disabled={pending} onClick={save}>Save</Button>
        <DraftNotice drafts={[draft]} />
      </div>
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "mt-3 text-[13px] text-green" : "mt-3 text-[13px] text-red"}>
          {msg.text}
        </p>
      )}
    </Section>
  );
}
