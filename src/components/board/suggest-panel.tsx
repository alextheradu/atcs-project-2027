"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { DraftNotice, SAVE_INTERRUPTED, useDraftState } from "@/components/draft-state";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/hint";
import { ROWS, type Grade, type RowKey } from "@/lib/board";
import { formatCredits } from "@/lib/credits";
import {
  CORE, CORE_LABEL, MAX_WANTED, PUSHES, PUSH_LABEL, TIMES, TIME_LABEL, picksFor,
  type AboutForm, type Core, type PlanPrefs, type Push, type Recommendation, type Suggestion, type Time,
} from "@/lib/recommend";
import { GRADE_OPTIONS } from "@/lib/plans/view";
import { cn } from "@/lib/utils";

const ordinal = (g: number) => `${g}th`;
const ROW_LABEL = Object.fromEntries(ROWS.map((r) => [r.key, r.label])) as Record<RowKey, string>;
const ROW_ORDER = ROWS.map((r) => r.key);
const CORE_OF_ROW: Partial<Record<RowKey, Core>> = { english: "english", math: "math", science: "science", social: "social", language: "language" };
const KIND_WORD: Record<string, string> = { stay: "Stay", up: "Step up", down: "Step down", wanted: "You want this", spot: "Requirement", interest: "Interest" };
const DOT: Record<string, string> = { ELIGIBLE_WITH_WARNING: "bg-yellow", NOT_ELIGIBLE_APPEALABLE: "bg-orange" };
const BLOCKED_TEXT = {
  history: "has no class to build on yet. Add the classes you took and suggestions will follow.",
  "math-start": "needs your 8th grade math. Add a math class to your board, or answer the 8th grade math question on a math class.",
  language: "needs a language. Add a language class to your board first.",
} as const;

export interface Answers { interests: string[]; time: PlanPrefs["time"]; push: PlanPrefs["push"]; wanted: string[]; about: AboutForm }
const LANGUAGES = ["chinese", "french", "italian", "spanish"];

interface Props {
  open: boolean;
  /** Set when opened from one box on the Board: only that subject and year. */
  focus: { grade: Grade; row: RowKey } | null;
  onClose: () => void;
  rec: Recommendation;
  prefs: PlanPrefs;
  myInterests: string[];
  interestTags: { slug: string; label: string }[];
  /** Electives the student can list as wanted. */
  courses: { slug: string; name: string }[];
  /** The student has a profile, so answers can be saved. */
  canSave: boolean;
  /** The student has answered the questions at least once. */
  answered: boolean;
  /** The answers from onboarding, so they can be changed here. */
  about: AboutForm;
  /** Opened straight to the questions, from "My answers" on the Board. */
  ask?: boolean;
  /** An 8th grader's reported grades are deleted after the first appeal cycle. The form says so. */
  incoming?: boolean;
  /** Finished years with nothing on the Board. */
  emptyPast: Grade[];
  busy: boolean;
  notice?: React.ReactNode;
  onAdd: (s: Suggestion) => void;
  /** Puts a higher level in place of the planned class it names (`s.replaces`). */
  onSwap: (s: Suggestion) => void;
  onFill: (grade: Grade) => void;
  onPush: (subject: Core, push: Push | null) => void;
  onPickOther: (grade: Grade, row: RowKey) => void;
  onSaveAnswers: (a: Answers) => Promise<string | null>;
}

function Seg<T extends string>({ label, value, options, onChange, disabled }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; disabled?: boolean }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1 rounded-[12px] bg-fill-2 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          disabled={disabled}
          onClick={() => value !== o.value && onChange(o.value)}
          className={cn("h-8 flex-1 whitespace-nowrap rounded-[9px] px-2.5 text-[13px] font-semibold transition-colors", value === o.value ? "bg-accent text-accent-fg" : "text-muted hover:text-fg")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function GradePick({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block space-y-1">
      <span className="text-[13px] text-muted">{label}</span>
      <select className="input bg-fill-2" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Not sure yet</option>
        {GRADE_OPTIONS.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
      </select>
    </label>
  );
}

function SuggestionRow({ s, busy, onAdd, onSwap }: { s: Suggestion; busy: boolean; onAdd: (s: Suggestion) => void; onSwap: (s: Suggestion) => void }) {
  return (
    <li className="flex items-start justify-between gap-3 py-2">
      <div className="min-w-0">
        <p className="text-[15px] font-medium leading-snug">
          <Link href={`/courses/${s.slug}`} className="hover:underline">{s.name}</Link>
          {s.marked && <span className="ml-2 rounded-full bg-fill-3 px-2 py-0.5 align-middle text-[11px] font-semibold text-fg">Suggested</span>}
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[13px] text-muted">
          <span>{KIND_WORD[s.kind === "elective" ? (s.source ?? "interest") : s.kind]}</span>
          <span aria-hidden>·</span>
          <span className="num">{formatCredits(s.credits)} cr</span>
          <span aria-hidden>·</span>
          <span>{s.reason}</span>
          <Hint label={`Why ${s.name}`}>{s.detail}</Hint>
        </p>
        {DOT[s.status] && (
          <p className="mt-0.5 flex items-center gap-1.5 text-[13px] font-semibold text-fg">
            <span aria-hidden className={cn("size-2 rounded-full", DOT[s.status])} />{s.label}
          </p>
        )}
      </div>
      {s.replaces ? (
        <Button size="sm" aria-disabled={busy || undefined} aria-label={`Swap in ${s.name} for ${ordinal(s.grade)} grade`} onClick={() => !busy && onSwap(s)}>Swap</Button>
      ) : (
        <Button size="sm" variant={s.marked ? "primary" : "default"} aria-disabled={busy || undefined} aria-label={`Add ${s.name} to ${ordinal(s.grade)} grade`} onClick={() => !busy && onAdd(s)}>
          Add
        </Button>
      )}
    </li>
  );
}

/** The optional questions. One screen, saved together, kept as a draft if the page reloads. */
function Questions({ initial, interestTags, courses, future, first, incoming, onDone, onSave }: {
  initial: Answers; interestTags: Props["interestTags"]; courses: Props["courses"]; future: Grade[]; first: boolean; incoming: boolean; onDone: () => void; onSave: Props["onSaveAnswers"];
}) {
  // The key carries the shape: a draft saved before the onboarding answers moved in here has no `about`.
  const [a, setA, draft] = useDraftState<Answers>("suggest:answers:2", initial);
  const about = (k: keyof AboutForm, v: string | number) => setA({ ...a, about: { ...a.about, [k]: v } });
  // Science, English and history grades from 8th grade only matter while 9th grade is still ahead.
  const ninthAhead = future.includes(9);
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const names = useMemo(() => new Map(courses.map((c) => [c.slug, c.name])), [courses]);
  const matches = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return needle.length < 2 ? [] : courses.filter((c) => c.name.toLowerCase().includes(needle) && !a.wanted.includes(c.slug)).slice(0, 6);
  }, [q, courses, a.wanted]);
  const toggle = (slug: string) => setA({ ...a, interests: a.interests.includes(slug) ? a.interests.filter((s) => s !== slug) : [...a.interests, slug] });

  async function save() {
    setError(null);
    setSaving(true);
    try {
      const err = await onSave(a);
      if (err) setError(err);
      else { draft.commit(a); onDone(); }
    } catch { setError(SAVE_INTERRUPTED); }
    setSaving(false);
  }

  return (
    <div className="space-y-8">
      <p className="text-sm text-muted">
        All optional. Your answers change which classes are suggested, never which ones you can take. You can change them any time.
      </p>

      <section className="space-y-2.5">
        <h3 className="eyebrow">What are you into?</h3>
        <div className="flex flex-wrap gap-1.5">
          {interestTags.map((t) => (
            <button
              key={t.slug}
              type="button"
              aria-pressed={a.interests.includes(t.slug)}
              onClick={() => toggle(t.slug)}
              className={cn("h-9 rounded-full px-3.5 text-[13px] font-semibold transition-colors", a.interests.includes(t.slug) ? "bg-accent text-accent-fg" : "bg-fill-2 text-fg hover:bg-fill-3")}
            >
              {t.label}
            </button>
          ))}
        </div>
      </section>

      <section className="space-y-2.5">
        <div className="flex items-center gap-1.5">
          <h3 className="eyebrow">What do you want to study or work in?</h3>
          <Hint label="About your goal">It only adds college tips under your board. Leave it empty if you are undecided.</Hint>
        </div>
        <input className="input bg-fill-2" aria-label="Intended major or career" maxLength={120} placeholder="For example: nursing, engineering, undecided" value={a.about.intendedMajor} onChange={(e) => about("intendedMajor", e.target.value)} />
      </section>

      <section className="space-y-2.5">
        <div className="flex items-center gap-1.5">
          <h3 className="eyebrow">Before high school</h3>
          <Hint label="About these answers">
            Self-reported and private: only you can see the grades. {ninthAhead ? "An A- or better adds a higher level, like Honors, to your 9th grade options. The school still decides your real placement. " : ""}
            {incoming ? "The grades are deleted at the end of your first appeal cycle." : "Math classes use your 8th grade math to check what you can take."}
          </Hint>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="block space-y-1">
            <span className="text-[13px] text-muted">8th grade math</span>
            <select className="input bg-fill-2" value={a.about.eighthMath} onChange={(e) => about("eighthMath", e.target.value)}>
              <option value="">Choose one</option>
              <option value="ALGEBRA_I">Algebra I</option>
              <option value="PRE_ALGEBRA">Pre-Algebra or Math 8</option>
              <option value="GEOMETRY">Geometry</option>
              <option value="UNSURE">Not sure</option>
            </select>
          </label>
          <GradePick label="Math grade" value={a.about.eighthMathGrade} onChange={(v) => about("eighthMathGrade", v)} />
          {ninthAhead && (
            <>
              <GradePick label="English grade" value={a.about.englishGrade} onChange={(v) => about("englishGrade", v)} />
              <GradePick label="History grade" value={a.about.historyGrade} onChange={(v) => about("historyGrade", v)} />
              <GradePick label="Science grade" value={a.about.scienceGrade} onChange={(v) => about("scienceGrade", v)} />
            </>
          )}
          <label className={cn("block space-y-1", ninthAhead ? "" : "col-start-1")}>
            <span className="text-[13px] text-muted">World language</span>
            <select className="input bg-fill-2" value={a.about.languageStudied} onChange={(e) => about("languageStudied", e.target.value)}>
              <option value="none">None</option>
              {LANGUAGES.map((l) => <option key={l} value={l}>{l[0].toUpperCase() + l.slice(1)}</option>)}
            </select>
          </label>
          {a.about.languageStudied !== "none" && (
            <label className="block space-y-1">
              <span className="text-[13px] text-muted">Level you finished</span>
              <select className="input bg-fill-2" value={a.about.languageLevel} onChange={(e) => about("languageLevel", Number(e.target.value))}>
                {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>Level {n}</option>)}
              </select>
            </label>
          )}
        </div>
      </section>

      {future.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center gap-1.5">
            <h3 className="eyebrow">How much free time will you have?</h3>
            <Hint label="About free time">Think sports, a job, clubs, family. With less free time, suggestions lean toward lighter levels. It is an estimate.</Hint>
          </div>
          {future.map((g) => (
            <div key={g} className="grid grid-cols-[52px_1fr] items-center gap-3">
              <span className="text-sm font-semibold">{ordinal(g)}</span>
              <Seg
                label={`Free time in ${ordinal(g)} grade`}
                value={(a.time[String(g) as "9"] ?? "SOME") as Time}
                options={TIMES.map((t) => ({ value: t, label: t === "LOTS" ? "Lots" : t === "SOME" ? "Some" : "Not much" }))}
                onChange={(v) => setA({ ...a, time: { ...a.time, [String(g)]: v } })}
              />
            </div>
          ))}
        </section>
      )}

      <section className="space-y-2.5">
        <div className="flex items-center gap-1.5">
          <h3 className="eyebrow">How hard do you want each subject?</h3>
          <Hint label="About levels">&quot;From my classes&quot; looks at what you chose before: moving up, staying, or going lighter. Pick one yourself to override it.</Hint>
        </div>
        {CORE.map((s) => (
          <div key={s} className="space-y-1">
            <span className="text-sm font-semibold">{CORE_LABEL[s]}</span>
            <Seg
              label={`Level for ${CORE_LABEL[s]}`}
              value={(a.push[s] ?? "AUTO") as Push | "AUTO"}
              options={[{ value: "AUTO" as const, label: "From my classes" }, ...PUSHES.map((p) => ({ value: p, label: PUSH_LABEL[p] }))]}
              onChange={(v) => setA({ ...a, push: { ...a.push, [s]: v === "AUTO" ? undefined : v } })}
            />
          </div>
        ))}
      </section>

      <section className="space-y-2.5">
        <h3 className="eyebrow">Any classes you already know you want?</h3>
        {a.wanted.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {a.wanted.map((slug) => (
              <li key={slug}>
                <button type="button" onClick={() => setA({ ...a, wanted: a.wanted.filter((s) => s !== slug) })} aria-label={`Remove ${names.get(slug) ?? slug}`} className="flex h-9 items-center gap-1.5 rounded-full bg-fill-2 px-3.5 text-[13px] font-semibold hover:bg-fill-3">
                  {names.get(slug) ?? slug}<X aria-hidden size={13} />
                </button>
              </li>
            ))}
          </ul>
        )}
        {a.wanted.length < MAX_WANTED ? (
          <>
            <input className="input bg-fill-2" type="search" maxLength={60} placeholder="Search for a class" aria-label="Search for a class you want" value={q} onChange={(e) => setQ(e.target.value)} />
            {matches.length > 0 && (
              <ul className="soft bg-fill-2 p-1">
                {matches.map((c) => (
                  <li key={c.slug}>
                    <button type="button" onClick={() => { setA({ ...a, wanted: [...a.wanted, c.slug] }); setQ(""); }} className="w-full rounded-[10px] px-3 py-2 text-left text-sm hover:bg-fill-3">
                      {c.name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : <p className="text-[13px] text-muted">That is the most you can list. Remove one to add another.</p>}
      </section>

      <DraftNotice drafts={[draft]} />
      {error && <p role="alert" className="text-sm text-red">{error}</p>}
      <div className="flex items-center gap-2">
        <Button variant="primary" disabled={saving} onClick={save}>{saving ? "Saving" : "Save and see suggestions"}</Button>
        <Button variant="ghost" onClick={() => { draft.discard(); onDone(); }}>{first ? "Skip for now" : "Cancel"}</Button>
      </div>
    </div>
  );
}

/** Suggested classes for the years ahead, and the optional questions behind them. */
export function SuggestPanel({ open, focus, onClose, rec, prefs, myInterests, interestTags, courses, canSave, answered, about, ask = false, incoming = false, emptyPast, busy, notice, onAdd, onSwap, onFill, onPush, onPickOther, onSaveAnswers }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [asking, setAsking] = useState(false);
  // The first visit starts with the questions. They can be skipped.
  const [skipped, setSkipped] = useState(false);
  const questions = canSave && !focus && (asking || ask || (!answered && !skipped));

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const future = (Object.keys(rec.years).map(Number) as Grade[]).filter((g) => rec.years[g].future);
  const shown = focus ? rec.suggestions.filter((s) => s.grade === focus.grade && s.row === focus.row) : rec.suggestions;
  const grades = focus ? [focus.grade] : future;
  const focusCore = focus ? CORE_OF_ROW[focus.row] : undefined;
  const blocked = (Object.entries(rec.blocked) as [Core, keyof typeof BLOCKED_TEXT][]).filter(([s]) => !focus || s === focusCore);
  const title = questions ? (answered || ask ? "My answers" : "A few questions") : focus ? `${ROW_LABEL[focus.row]}, ${ordinal(focus.grade)} grade` : "Suggested classes";

  return (
    <dialog
      ref={ref}
      onClose={() => { setAsking(false); onClose(); }}
      onClick={(ev) => ev.target === ref.current && onClose()}
      aria-label={title}
      className="m-0 mt-auto h-auto max-h-[88dvh] w-full max-w-none rounded-t-[20px] bg-fill p-0 text-fg backdrop:bg-black/60 md:ml-auto md:mt-0 md:h-dvh md:max-h-dvh md:max-w-[500px] md:rounded-none md:rounded-l-[20px]"
    >
      {open && (
        <div className="flex h-full flex-col">
          <header className={cn("flex items-start justify-between gap-3 px-6 pb-4 pt-6", focus && `subject-${focus.row}`)}>
            <div className="min-w-0">
              {focus && <p className="ink text-[13px] font-semibold">Suggestions</p>}
              <h2 className="text-[20px] font-bold leading-tight tracking-[-0.02em]">{title}</h2>
              {!questions && !focus && <p className="mt-1 text-sm text-muted">Built from your classes, grades and answers. Suggestions, not placements: the school decides.</p>}
            </div>
            <Button variant="ghost" size="icon" aria-label="Close" onClick={onClose}><X size={18} /></Button>
          </header>

          <div className="min-h-0 flex-1 space-y-7 overflow-y-auto px-6 pb-8">
            {questions ? (
              <Questions
                initial={{ interests: myInterests, time: prefs.time, push: prefs.push, wanted: prefs.wanted, about }}
                incoming={incoming}
                interestTags={interestTags}
                courses={courses}
                future={future}
                first={!answered}
                onDone={() => { setAsking(false); setSkipped(true); if (ask) onClose(); }}
                onSave={onSaveAnswers}
              />
            ) : (
              <>
                {notice}
                {busy && !notice && <p role="status" className="text-sm text-muted">Saving...</p>}

                {!focus && emptyPast.length > 0 && (
                  <div className="soft space-y-1.5 bg-fill-2 p-4">
                    <p className="text-[15px] font-semibold">{emptyPast.map(ordinal).join(" and ")} grade {emptyPast.length === 1 ? "is" : "are"} empty</p>
                    <p className="text-sm text-muted">
                      Suggestions build on the classes you took. <Link href="/import" className="font-medium text-accent-ink hover:underline">Import your transcript</Link> or add them on the board.
                    </p>
                  </div>
                )}

                {grades.map((g) => {
                  const mine = shown.filter((s) => s.grade === g);
                  const picks = picksFor(rec, g);
                  const rows = ROW_ORDER.filter((r) => mine.some((s) => s.row === r));
                  if (mine.length === 0 && focus) return null;
                  return (
                    <section key={g} aria-label={`${ordinal(g)} grade suggestions`} className="space-y-3">
                      {!focus && (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-[17px] font-bold">{ordinal(g)} grade</h3>
                          {picks.length > 0 && (
                            <Button size="sm" aria-disabled={busy || undefined} onClick={() => !busy && onFill(g)}>
                              Add all {picks.length} suggested
                            </Button>
                          )}
                        </div>
                      )}
                      {mine.length === 0 && <p className="text-sm text-muted">Nothing to suggest for this year yet.</p>}
                      {rows.map((r) => (
                        <div key={r} className={`subject-${r}`}>
                          {!focus && <p className="ink text-[13px] font-bold">{ROW_LABEL[r]}</p>}
                          <ul>{mine.filter((s) => s.row === r).map((s) => <SuggestionRow key={s.slug} s={s} busy={busy} onAdd={onAdd} onSwap={onSwap} />)}</ul>
                        </div>
                      ))}
                    </section>
                  );
                })}

                {focus && shown.length === 0 && <p className="text-sm text-muted">Nothing to suggest here yet.</p>}

                {blocked.length > 0 && (
                  <ul className="space-y-1.5 text-sm text-muted">
                    {blocked.map(([s, why]) => <li key={s}><span className="font-semibold text-fg">{CORE_LABEL[s]}</span> {BLOCKED_TEXT[why]}</li>)}
                  </ul>
                )}

                {!focus && rec.unplaced.length > 0 && (
                  <section className="space-y-1.5">
                    <h3 className="text-sm text-muted">On your want list, but no year fits yet</h3>
                    <ul className="space-y-1.5 text-sm">
                      {rec.unplaced.map((u) => (
                        <li key={u.slug}>
                          <Link href={`/courses/${u.slug}`} className="font-semibold hover:underline">{u.name}</Link> <span className="text-muted">{u.reason}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {focusCore && (
                  <section className="space-y-2">
                    <h3 className="text-sm text-muted">Level for {CORE_LABEL[focusCore]}</h3>
                    {canSave ? (
                      <Seg
                        label={`Level for ${CORE_LABEL[focusCore]}`}
                        value={rec.prefs[focusCore].pref}
                        options={PUSHES.map((p) => ({ value: p, label: PUSH_LABEL[p] }))}
                        onChange={(v) => onPush(focusCore, v)}
                      />
                    ) : <p className="text-sm font-semibold">{PUSH_LABEL[rec.prefs[focusCore].pref]}</p>}
                    <p className="text-[13px] text-muted">
                      {rec.prefs[focusCore].reason}{" "}
                      {canSave && !rec.prefs[focusCore].inferred && (
                        <button type="button" className="font-medium text-accent-ink hover:underline" onClick={() => onPush(focusCore, null)}>Go back to my past choices</button>
                      )}
                    </p>
                  </section>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {focus && <Button size="sm" onClick={() => onPickOther(focus.grade, focus.row)}>Pick something else</Button>}
                  {canSave && !focus && <Button size="sm" onClick={() => setAsking(true)}>{answered ? "Change my answers" : "Answer a few questions"}</Button>}
                </div>
                {!focus && (
                  <p className="text-[13px] text-muted">
                    Free time for each year: {future.map((g) => `${ordinal(g)} ${TIME_LABEL[rec.years[g].time].toLowerCase()}`).join(", ")}. Workload is an estimate.
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
