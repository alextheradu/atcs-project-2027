"use client";

import { Hint } from "@/components/ui/hint";
import { useId, useMemo, useState, useTransition } from "react";
import { DraftNotice, SAVE_INTERRUPTED, useDraftState } from "@/components/draft-state";
import { Button } from "@/components/ui/button";
import { GRADES, gradeText, type LeafRule, type Rule } from "@/lib/eligibility";
import { saveCourseRules } from "@/lib/rules/actions";
import { describeRule } from "@/lib/rules/describe";
import { addChild, asGroup, blankGroup, blankLeaf, moveAt, problems, removeAt, setGroupType, tidy, updateAt, type LeafType, type Path } from "@/lib/rules/tree";

interface CourseOption {
  slug: string;
  name: string;
}

const LEAF_LABEL: Record<LeafType, string> = {
  completed: "Completed a course",
  minGrade: "Minimum grade in a course",
  coreq: "Co-requisite (take together)",
  gradeLevel: "Grade level",
  priorCoursework: "8th grade math",
  manual: "Checked by a person",
};

const isGroup = (r: Rule): r is Extract<Rule, { rules: Rule[] }> => r.type === "all" || r.type === "any";

function CoursePicker({ value, options, onChange }: { value: string[]; options: CourseOption[]; onChange: (v: string[]) => void }) {
  const listId = useId();
  const [text, setText] = useState("");
  const byName = useMemo(() => new Map(options.map((o) => [o.name.toLowerCase(), o.slug])), [options]);
  const nameOf = (slug: string) => options.find((o) => o.slug === slug)?.name ?? slug;

  function take(v: string) {
    setText(v);
    const slug = byName.get(v.trim().toLowerCase());
    if (slug && !value.includes(slug)) {
      onChange([...value, slug]);
      setText("");
    }
  }

  return (
    <div className="space-y-1.5">
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {value.map((s) => (
            <li key={s} className="flex items-center gap-1.5 rounded-full bg-fill-2 px-2.5 py-1 text-[13px]">
              {nameOf(s)}
              <button type="button" aria-label={`Remove ${nameOf(s)}`} className="text-muted hover:text-fg" onClick={() => onChange(value.filter((x) => x !== s))}>
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <input className="input" list={listId} value={text} placeholder="Type a course name" aria-label="Add a course" onChange={(e) => take(e.target.value)} />
      <datalist id={listId}>
        {options.map((o) => <option key={o.slug} value={o.name} />)}
      </datalist>
    </div>
  );
}

function Common({ rule, onChange }: { rule: LeafRule; onChange: (r: LeafRule) => void }) {
  const set = (patch: Partial<LeafRule>) => onChange({ ...rule, ...patch } as LeafRule);
  return (
    <div className="grid gap-2 sm:grid-cols-[auto_auto_1fr] sm:items-center">
      <label className="flex items-center gap-2 text-[13px] text-muted">
        <input type="checkbox" checked={!!rule.advisory} onChange={(e) => set({ advisory: e.target.checked || undefined })} />
        Only suggested
      </label>
      <label className="flex items-center gap-2 text-[13px] text-muted">
        Appeal
        <select
          className="input !h-8 !w-auto"
          value={rule.appealable === undefined ? "" : String(rule.appealable)}
          onChange={(e) => set({ appealable: e.target.value === "" ? undefined : e.target.value === "true" })}
          aria-label="Can the student appeal"
        >
          <option value="">Automatic</option>
          <option value="true">Can appeal</option>
          <option value="false">Locked</option>
        </select>
      </label>
      <input className="input" placeholder="Note for students (optional)" aria-label="Note" maxLength={300} value={rule.note ?? ""} onChange={(e) => set({ note: e.target.value || undefined })} />
    </div>
  );
}

function LeafFields({ rule, options, onChange }: { rule: LeafRule; options: CourseOption[]; onChange: (r: LeafRule) => void }) {
  switch (rule.type) {
    case "completed":
      return <CoursePicker value={rule.courses} options={options} onChange={(courses) => onChange({ ...rule, courses })} />;
    case "coreq":
      return (
        <div className="space-y-2">
          <CoursePicker value={rule.courses} options={options} onChange={(courses) => onChange({ ...rule, courses })} />
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
              When to take it
              <select className="input !w-auto" value={rule.timing ?? "sameOrEarlier"} onChange={(e) => onChange({ ...rule, timing: e.target.value as typeof rule.timing })}>
                <option value="sameYear">Same school year</option>
                <option value="sameOrEarlier">Same year or earlier</option>
              </select>
            </label>
            <Hint label="About co-requisites">For paired courses, add a same-year co-requisite to each course. Missing co-requisites warn students without blocking their plan.</Hint>
          </div>
        </div>
      );
    case "minGrade":
      return (
        <div className="space-y-2">
          <CoursePicker value={rule.courses} options={options} onChange={(courses) => onChange({ ...rule, courses })} />
          <div className="flex flex-wrap gap-2">
            <select className="input !w-auto" aria-label="Minimum grade" value={rule.grade} onChange={(e) => onChange({ ...rule, grade: e.target.value as typeof rule.grade })}>
              {[...GRADES].reverse().map((g) => <option key={g} value={g}>{gradeText(g)} or higher</option>)}
            </select>
            <select className="input !w-auto" aria-label="Grade basis" value={rule.basis} onChange={(e) => onChange({ ...rule, basis: e.target.value as typeof rule.basis })}>
              <option value="initialAverage">Initial test/quiz average (estimated from the final grade)</option>
              <option value="final">Final grade</option>
            </select>
          </div>
        </div>
      );
    case "gradeLevel":
      return (
        <div className="flex gap-4">
          {[9, 10, 11, 12].map((g) => (
            <label key={g} className="flex items-center gap-1.5 text-[13px]">
              <input
                type="checkbox"
                checked={rule.in.includes(g)}
                onChange={(e) => onChange({ ...rule, in: e.target.checked ? [...rule.in, g].sort() : rule.in.filter((x) => x !== g) })}
              />
              Grade {g}
            </label>
          ))}
        </div>
      );
    case "priorCoursework":
      return (
        <div className="flex flex-wrap gap-2">
          <select className="input !w-auto" aria-label="8th grade course" value={rule.value ?? ""} onChange={(e) => onChange({ ...rule, value: (e.target.value || undefined) as typeof rule.value })}>
            <option value="">Any 8th grade math</option>
            <option value="ALGEBRA_I">Algebra I</option>
            <option value="PRE_ALGEBRA">Pre-Algebra</option>
          </select>
          <select className="input !w-auto" aria-label="Minimum grade" value={rule.minGrade ?? ""} onChange={(e) => onChange({ ...rule, minGrade: (e.target.value || undefined) as typeof rule.minGrade })}>
            <option value="">Any grade</option>
            {[...GRADES].reverse().map((g) => <option key={g} value={g}>{gradeText(g)} or higher</option>)}
          </select>
        </div>
      );
    case "manual":
      return <input className="input" aria-label="What a person checks" placeholder="For example: Placement exam proficiency" maxLength={200} value={rule.label} onChange={(e) => onChange({ ...rule, label: e.target.value })} />;
  }
}

function Controls({ path, root, setRoot }: { path: Path; root: Rule; setRoot: (r: Rule) => void }) {
  return (
    <span className="flex shrink-0 gap-1">
      <Button size="sm" variant="ghost" aria-label="Move up" onClick={() => setRoot(moveAt(root, path, -1))}>↑</Button>
      <Button size="sm" variant="ghost" aria-label="Move down" onClick={() => setRoot(moveAt(root, path, 1))}>↓</Button>
      <Button size="sm" variant="ghost" aria-label="Remove" onClick={() => setRoot(removeAt(root, path))}>Remove</Button>
    </span>
  );
}

function Node({ rule, path, root, setRoot, options }: { rule: Rule; path: Path; root: Rule; setRoot: (r: Rule) => void; options: CourseOption[] }) {
  const isRoot = path.length === 0;
  if (isGroup(rule)) {
    return (
      <div className={isRoot ? "space-y-3" : "space-y-3 border-l border-line-strong pl-4"}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <select className="input !w-auto" aria-label="How the group is met" value={rule.type} onChange={(e) => setRoot(setGroupType(root, path, e.target.value as "all" | "any"))}>
            <option value="all">Needs all of these</option>
            <option value="any">Needs any one of these</option>
          </select>
          {!isRoot && <Controls path={path} root={root} setRoot={setRoot} />}
        </div>
        <ul className="space-y-3">
          {rule.rules.map((c, i) => (
            <li key={i}>
              <Node rule={c} path={[...path, i]} root={root} setRoot={setRoot} options={options} />
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <select
            className="input !w-auto"
            aria-label="Add a requirement"
            value=""
            onChange={(e) => e.target.value && setRoot(addChild(root, path, blankLeaf(e.target.value as LeafType)))}
          >
            <option value="">Add a requirement…</option>
            {(Object.keys(LEAF_LABEL) as LeafType[]).map((t) => <option key={t} value={t}>{LEAF_LABEL[t]}</option>)}
          </select>
          <Button size="sm" onClick={() => setRoot(addChild(root, path, blankGroup("any")))}>Add a group</Button>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-2.5 rounded-[12px] bg-fill p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[13px] font-medium">{LEAF_LABEL[rule.type]}</h3>
        <Controls path={path} root={root} setRoot={setRoot} />
      </div>
      <LeafFields rule={rule} options={options} onChange={(r) => setRoot(updateAt(root, path, () => r))} />
      {rule.type !== "manual" && <Common rule={rule} onChange={(r) => setRoot(updateAt(root, path, () => r))} />}
      {rule.type === "manual" && (
        <input className="input" placeholder="Note for students (optional)" aria-label="Note" maxLength={300} value={rule.note ?? ""} onChange={(e) => setRoot(updateAt(root, path, () => ({ ...rule, note: e.target.value || undefined })))} />
      )}
    </div>
  );
}

interface Earlier {
  /** The last graduating class still on the earlier rule, or null when none is kept. */
  through: number | null;
  /** The earlier rule in words, when one is kept. */
  reads: string | null;
  /** The graduating classes in school now, oldest first, for the cutoff choice. */
  years: number[];
}

export function RuleBuilder({ courseId, initial, options, earlier }: { courseId: string; initial: Rule | null; options: CourseOption[]; earlier: Earlier }) {
  const [keep, setKeep] = useState(earlier.through !== null);
  const [through, setThrough] = useState(earlier.through ?? earlier.years[earlier.years.length - 1]);
  const [root, setRoot, draft] = useDraftState<Rule>(`rules:${courseId}`, asGroup(initial));
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const clean = useMemo(() => tidy(root), [root]);
  const issues = useMemo(() => problems(clean), [clean]);
  const names = useMemo(() => Object.fromEntries(options.map((o) => [o.slug, o.name])), [options]);

  function save() {
    setError(null);
    setSaved(null);
    start(async () => {
      try {
        const r = await saveCourseRules({ courseId, rules: clean, keepEarlierThrough: keep ? through : earlier.through !== null ? null : undefined });
        if (r.ok) { draft.commit(root); setSaved(clean ? "Saved." : "Rules cleared. The catalog text is now only a note."); }
        else setError(r.error);
      } catch { setError(SAVE_INTERRUPTED); }
    });
  }

  return (
    <div className="space-y-8">
      <DraftNotice drafts={[draft]} />
      <Node rule={root} path={[]} root={root} setRoot={(r) => { setRoot(r); setSaved(null); }} options={options} />

      <div>
        <h2 className="mb-1 eyebrow">Reads as</h2>
        <p className="max-w-[65ch] text-[13px] leading-relaxed text-muted" aria-live="polite">
          {clean ? describeRule(clean, names) : "No rule. Students see the catalog text as a note and are not checked automatically."}
        </p>
      </div>

      {issues.length > 0 && (
        <ul role="alert" className="space-y-1 text-[13px] text-red">
          {issues.map((i) => <li key={i}>{i}</li>)}
        </ul>
      )}
      {error && <p role="alert" className="text-[13px] text-red">{error}</p>}
      {saved && <p role="status" className="text-[13px] text-green">{saved}</p>}

      <div className="soft space-y-2 p-4">
        <div className="flex items-center gap-1.5">
          <h2 className="eyebrow">When requirements change</h2>
          <Hint label="About requirement changes">
            Students who planned under the old requirements can keep them. The class stays one class: do not make a copy for the new version.
            Pick the last graduating class that keeps the old rule. Everyone after that gets the rule you save here.
          </Hint>
        </div>
        <label className="flex items-start gap-2 text-[14px]">
          <input type="checkbox" className="mt-0.5" checked={keep} onChange={(e) => { setKeep(e.target.checked); setSaved(null); }} />
          <span>{earlier.through !== null ? "An earlier rule is kept for older students" : "Keep the rule I am replacing for students already in high school"}</span>
        </label>
        {keep && (
          <label className="flex flex-wrap items-center gap-2 text-[14px]">
            <span className="text-muted">Keep it through the class of</span>
            <select className="input !w-auto" value={through} onChange={(e) => { setThrough(Number(e.target.value)); setSaved(null); }}>
              {[...new Set([...earlier.years, through])].sort().map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </label>
        )}
        {earlier.through !== null && (
          <p className="max-w-[65ch] text-[13px] leading-relaxed text-muted">
            Earlier rule: {earlier.reads ?? "no requirement"}.{!keep && " Saving now drops it, and everyone moves to the rule above."}
          </p>
        )}
      </div>

      <div className="flex gap-2">
        <Button variant="primary" disabled={pending || issues.length > 0} onClick={save}>{pending ? "Saving" : "Save rules"}</Button>
        <Button variant="ghost" disabled={pending} onClick={() => { draft.discard(); setSaved(null); setError(null); }}>Reset</Button>
      </div>
    </div>
  );
}
