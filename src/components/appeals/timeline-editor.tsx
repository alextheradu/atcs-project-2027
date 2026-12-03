"use client";

import { useState, useTransition } from "react";
import { DraftNotice, SAVE_INTERRUPTED, useDraftState } from "@/components/draft-state";
import { Button } from "@/components/ui/button";
import { createTimelineEvent, deleteTimelineEvent, updateTimelineEvent } from "@/lib/appeals/admin";

export interface TRow {
  id: string;
  kind: string;
  audience: string;
  label: string;
  schoolYear: string;
  opensAt: string;
  closesAt: string | null;
}

const KINDS: [string, string][] = [["APPEAL_WINDOW", "Appeal window"], ["COURSE_SELECTION", "Course selection"], ["GRADES_DUE", "Grades due"], ["APPEAL_DECISIONS", "Decisions due"], ["PLACEMENT_TEST", "Placement test (incoming 9th graders)"], ["OTHER", "Other"]];
const day = (s: string) => new Date(s).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export function TimelineEditor({ rows }: { rows: TRow[] }) {
  const BLANK = { kind: "APPEAL_WINDOW", audience: "INCOMING", label: "", schoolYear: "", opensAt: "", closesAt: "" };
  const [f, setF, fDraft] = useDraftState("timeline:new", BLANK);
  // Which saved date the form is changing. Empty means the form adds a new one.
  const [editId, setEditId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof f, v: string) => setF({ ...f, [k]: v });

  return (
    <div className="space-y-10">
      <ul className="list">
        {rows.map((r) => (
          <li key={r.id} className="flex items-start justify-between gap-4 py-3">
            <span className="min-w-0">
              <span className="block text-[13px] font-medium">{r.label}</span>
              <span className="num block text-xs text-muted">{KINDS.find((k) => k[0] === r.kind)?.[1]} · {r.audience.toLowerCase()} · {r.schoolYear} · {day(r.opensAt)}{r.closesAt ? ` to ${day(r.closesAt)}` : " onward"}</span>
            </span>
            <span className="flex shrink-0 gap-2">
            <Button size="sm" disabled={pending} onClick={() => { setError(null); setEditId(r.id); setF({ kind: r.kind, audience: r.audience, label: r.label, schoolYear: r.schoolYear, opensAt: r.opensAt.slice(0, 10), closesAt: r.closesAt?.slice(0, 10) ?? "" }); }}>Edit</Button>
            <Button size="sm" variant="danger" disabled={pending} onClick={() => start(async () => { const x = await deleteTimelineEvent(r.id); if (!x.ok) setError(x.error); else if (editId === r.id) { setEditId(null); setF(BLANK); } })}>Delete</Button>
            </span>
          </li>
        ))}
        {rows.length === 0 && <li className="py-6 text-[13px] text-muted">No dates yet. Incoming students cannot submit until an appeal window is added.</li>}
      </ul>

      <section aria-label={editId ? "Change dates" : "Add dates"} className="grid gap-2.5 sm:grid-cols-2">
        <h2 className="eyebrow sm:col-span-2">{editId ? "Change dates" : "Add dates"}</h2>
        <select className="input" aria-label="Kind" value={f.kind} onChange={(e) => set("kind", e.target.value)}>{KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <select className="input" aria-label="Audience" value={f.audience} onChange={(e) => set("audience", e.target.value)}><option value="INCOMING">Incoming 8th graders</option><option value="CURRENT">Current students</option><option value="ALL">Everyone</option></select>
        <input className="input sm:col-span-2" aria-label="Label" placeholder="Label, for example Spring 2028 course selection" maxLength={120} value={f.label} onChange={(e) => set("label", e.target.value)} />
        <input className="input" aria-label="School year" placeholder="School year, 2027-28" value={f.schoolYear} onChange={(e) => set("schoolYear", e.target.value)} />
        <span />
        <label className="space-y-1 text-[13px]"><span className="text-muted">Opens</span><input className="input" type="date" value={f.opensAt} onChange={(e) => set("opensAt", e.target.value)} /></label>
        <label className="space-y-1 text-[13px]"><span className="text-muted">Closes (optional)</span><input className="input" type="date" value={f.closesAt} onChange={(e) => set("closesAt", e.target.value)} /></label>
        <div className="sm:col-span-2"><DraftNotice drafts={[fDraft]} /></div>
        {error && <p role="alert" className="text-[13px] text-red sm:col-span-2">{error}</p>}
        <div className="flex gap-2 sm:col-span-2">
          <Button variant="primary" disabled={pending || !f.label || !f.opensAt || !f.schoolYear} onClick={() => { setError(null); start(async () => { try { const body = { ...f, opensAt: `${f.opensAt}T00:00:00Z`, closesAt: f.closesAt ? `${f.closesAt}T23:59:59Z` : null }; const r = editId ? await updateTimelineEvent(editId, body) : await createTimelineEvent(body); if (!r.ok) setError(r.error); else if (editId) { setEditId(null); fDraft.commit(f, BLANK); } else fDraft.commit(f, { ...f, label: "", opensAt: "", closesAt: "" }); } catch { setError(SAVE_INTERRUPTED); } }); }}>{editId ? "Save changes" : "Add"}</Button>
          {editId && <Button disabled={pending} onClick={() => { setError(null); setEditId(null); setF(BLANK); }}>Cancel</Button>}
        </div>
      </section>
    </div>
  );
}
