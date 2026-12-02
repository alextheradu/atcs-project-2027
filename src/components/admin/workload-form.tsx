"use client";

import { useState, useTransition } from "react";
import { DraftNotice, SAVE_INTERRUPTED, useDraftState } from "@/components/draft-state";
import { Button } from "@/components/ui/button";
import { TIMES, TIME_LABEL, WORKLOAD_LEVELS, type Workload, type WorkloadLevel } from "@/lib/recommend/prefs";
import { saveWorkload } from "@/lib/recommend/actions";

const LEVEL_LABEL: Record<WorkloadLevel, string> = { CP: "College prep", ENHANCED: "Enhanced", HONORS: "Honors", AP: "AP" };
/** Stored in tenths, typed as plain numbers: 1.5 is 15. */
const show = (tenths: number) => String(tenths / 10);
const read = (v: string) => Math.round((Number(v) || 0) * 10);

export function WorkloadForm({ initial }: { initial: Workload }) {
  const [levels, setLevels, levelsDraft] = useDraftState("workload:levels", initial.levels);
  const [budgets, setBudgets, budgetsDraft] = useDraftState("workload:budgets", initial.budgets);
  const [overrides, setOverrides, overridesDraft] = useDraftState("workload:overrides", Object.entries(initial.overrides).map(([slug, weight]) => ({ slug, weight })));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const save = () => {
    setMsg(null);
    start(async () => {
      try {
        const r = await saveWorkload({ levels, budgets, overrides: Object.fromEntries(overrides.filter((o) => o.slug.trim()).map((o) => [o.slug.trim(), o.weight])) });
        if (r.ok) { levelsDraft.commit(levels); budgetsDraft.commit(budgets); overridesDraft.commit(overrides); }
        setMsg(r.ok ? { ok: true, text: "Saved." } : { ok: false, text: r.error });
      } catch { setMsg({ ok: false, text: SAVE_INTERRUPTED }); }
    });
  };

  return (
    <div className="space-y-10">
      <section>
        <h2 className="mb-2 eyebrow">How heavy one class is, by level</h2>
        <div className="grid gap-3 sm:grid-cols-4">
          {WORKLOAD_LEVELS.map((l) => (
            <label key={l} className="space-y-1 text-[13px]"><span className="text-muted">{LEVEL_LABEL[l]}</span>
              <input className="input num" type="number" min={0} max={10} step={0.5} value={show(levels[l])} onChange={(e) => setLevels({ ...levels, [l]: read(e.target.value) })} />
            </label>
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-2 eyebrow">Most weight a year&apos;s suggestions aim for</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {TIMES.map((t) => (
            <label key={t} className="space-y-1 text-[13px]"><span className="text-muted">{TIME_LABEL[t]}</span>
              <input className="input num" type="number" min={0} max={100} step={0.5} value={show(budgets[t])} onChange={(e) => setBudgets({ ...budgets, [t]: read(e.target.value) })} />
            </label>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="eyebrow">Classes heavier or lighter than their level</h2>
        {overrides.map((o, i) => (
          <div key={i} className="grid grid-cols-[1fr_96px_auto] items-center gap-2">
            <input className="input" aria-label="Class slug" placeholder="Class slug, like ap-chemistry" maxLength={120} value={o.slug} onChange={(e) => setOverrides(overrides.map((x, j) => (j === i ? { ...x, slug: e.target.value } : x)))} />
            <input className="input num" aria-label="Weight" type="number" min={0} max={10} step={0.5} value={show(o.weight)} onChange={(e) => setOverrides(overrides.map((x, j) => (j === i ? { ...x, weight: read(e.target.value) } : x)))} />
            <Button size="sm" variant="ghost" onClick={() => setOverrides(overrides.filter((_, j) => j !== i))}>Remove</Button>
          </div>
        ))}
        <Button size="sm" onClick={() => setOverrides([...overrides, { slug: "", weight: levels.AP }])} disabled={overrides.length >= 60}>Add a class</Button>
      </section>

      <DraftNotice drafts={[levelsDraft, budgetsDraft, overridesDraft]} />
      {msg && <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "text-[13px] text-green" : "text-[13px] text-red"}>{msg.text}</p>}
      <Button variant="primary" disabled={pending} onClick={save}>{pending ? "Saving" : "Save"}</Button>
    </div>
  );
}
