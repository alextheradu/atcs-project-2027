"use client";

import { DndContext, DragOverlay, pointerWithin, rectIntersection, useDroppable, type CollisionDetection } from "@dnd-kit/core";
import { Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { DraftNotice, SAVE_INTERRUPTED } from "@/components/draft-state";
import { AddCoursePanel, type PanelCourse } from "@/components/planner/add-course-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/hint";
import { GRADES, KIND_NOUN, ROWS, buildBoard, emptyPastGrades, rowFor, statusSentence, type BoardRow, type Grade, type RowKey, type Spot } from "@/lib/board";
import { TEACHER_ASSISTANT_SLUG, type TeacherAssistantCredits } from "@/lib/catalog/teacher-assistant";
import { formatCredits, fromTenths, toTenths } from "@/lib/credits";
import { TONE_MEANING, type EvalResult, type StudentPrior } from "@/lib/eligibility";
import type { GuidanceConfig } from "@/lib/guidance";
import { describeWarning, type PlanWarning } from "@/lib/plan-warnings";
import { PLAN_STATUS_LABEL, type EntryView } from "@/lib/plans/view";
import { DEFAULT_PREFS, TIMES, TIME_LABEL, picksFor, recommend, timeFor, type AboutForm, type Core, type PlanPrefs, type Push, type Recommendation, type Suggestion, type Workload } from "@/lib/recommend";
import { saveAnswers as saveAnswersAction, savePlanPrefs } from "@/lib/recommend/actions";
import type { StarterInput } from "@/lib/starter-plan";
import type { GraduationSettings, RequirementKind, RequirementRuleInput } from "@/lib/requirements";
import { cn } from "@/lib/utils";
import { ClassSheet } from "./class-sheet";
import { SuggestPanel, type Answers } from "./suggest-panel";
import { DragGhost, DraggableTile, StaticTile, tileFlag } from "./tile";

const FLAG_DOT: Record<string, string> = { eligible: "bg-green", warning: "bg-yellow", appeal: "bg-orange", locked: "bg-red" };
import { usePlanEditor, type PlanEditor } from "./use-plan-editor";

export interface BoardProps {
  title: string;
  plan: { id: string; status: string };
  entries: EntryView[];
  courses: PanelCourse[];
  interests: { slug: string; label: string }[];
  rules: RequirementRuleInput[];
  settings: GraduationSettings;
  prior: StudentPrior;
  currentGrade: number | null;
  /** Counselor view: nobody edits from here. */
  readOnly?: boolean;
  guidance?: { config: GuidanceConfig; intendedMajor: string | null };
  /** Server-rendered notes (unread notices, open reviews, dates) shown under the status line. */
  notes?: React.ReactNode;
  navigation?: React.ReactNode;
  tour?: boolean;
  /** Shown beside "For college" under the board, such as the review and comments. */
  footer?: React.ReactNode;
  /** Class suggestions for the years ahead. Only the owner's own board gets them. */
  suggest?: {
    prefs: PlanPrefs;
    /** The student has saved answers before. */
    answered: boolean;
    /** The student's own interest tags. */
    interests: string[];
    language: string | null;
    starter: StarterInput | null;
    /** The answers from onboarding, editable from "My answers". */
    about: AboutForm;
    /** An 8th grader, whose reported grades expire. */
    incoming: boolean;
    workload: Workload;
    /** There is a profile to save answers to. */
    canSave: boolean;
  };
  /** Entries with comments on them. Removing one detaches its comments, so it goes through the class sheet. */
  commented?: string[];
}

/** What the Board needs to show suggestions in its boxes and year headers. */
interface SuggestUi {
  rec: Recommendation;
  cells: Map<string, Suggestion[]>;
  canSave: boolean;
  busy: boolean;
  open: (focus: { grade: Grade; row: RowKey } | null) => void;
  fill: (grade: Grade) => void;
  cycleTime: (grade: Grade) => void;
}
/** Suggested electives shown on the Board per year. The panel lists the rest. */
const BOARD_ELECTIVES = 3;

const ordinal = (g: number) => `${g}th`;
const collision: CollisionDetection = (args) => {
  const byPointer = pointerWithin(args);
  return byPointer.length > 0 ? byPointer : rectIntersection(args);
};

interface AddTarget { grade: number; requirement: { kind: RequirementKind; label: string } | null; subject?: { row: RowKey; label: string } | null }

function SpotTile({ spot, editable, onPick }: { spot: Spot; editable: boolean; onPick: (s: Spot) => void }) {
  if (!editable) return <div className="tile-empty">{spot.label}</div>;
  return (
    <button type="button" className="tile-empty" onClick={() => onPick(spot)} aria-label={spot.past ? `${spot.label} in ${ordinal(spot.gradeLevel)} grade` : `${spot.label} for ${ordinal(spot.gradeLevel)} grade`}>
      + {spot.label}
    </button>
  );
}

/** A suggested class in a box. In a required spot it reads like the spot; anywhere else it is quieter, since it is optional. */
function SuggestTile({ s, rowLabel, required, onOpen }: { s: Suggestion; rowLabel: string; required: boolean; onOpen: () => void }) {
  return (
    <button type="button" className={cn("tile-empty", !required && "opacity-75 hover:opacity-100 focus-visible:opacity-100")} onClick={onOpen} aria-label={`Suggested for ${rowLabel}, ${ordinal(s.grade)} grade: ${s.name}. See options.`}>
      <span className="block text-xs">{required ? "Suggested" : "Idea"}</span>
      <span className="block text-fg">{s.name}</span>
    </button>
  );
}

/** What is still open in one box: suggestions first, each standing in for one empty spot, then the spots left over. */
function OpenTiles({ row, grade, editable, sug, onPick }: { row: BoardRow; grade: Grade; editable: boolean; sug?: SuggestUi; onPick: (s: Spot) => void }) {
  const spots = row.cells[grade].spots;
  const mine = (editable && sug?.cells.get(`${row.key}-${grade}`)) || [];
  return (
    <>
      {mine.map((s, i) => <SuggestTile key={s.slug} s={s} rowLabel={row.label} required={i < spots.length} onOpen={() => sug!.open({ grade, row: row.key })} />)}
      {spots.slice(mine.length).map((s, i) => <SpotTile key={`${s.kind}-${i}`} spot={s} editable={editable} onPick={onPick} />)}
    </>
  );
}

/** Any box takes more classes, covered or not: a fourth science, a second elective. Quiet until the box is pointed at. */
function AddMore({ row, grade, disabled, corner, onAdd }: { row: BoardRow; grade: Grade; disabled: boolean; corner: boolean; onAdd: (row: BoardRow, grade: Grade) => void }) {
  // It never takes room of its own, so rows keep one height: an empty box is the button, a box with a class gets a "+" on its corner.
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onAdd(row, grade)}
      aria-label={`Add a class to ${row.label}, ${ordinal(grade)} grade`}
      className={cn(
        "font-medium text-muted opacity-0 transition-[opacity,background-color,color] duration-150 hover:text-fg focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100",
        corner
          ? "absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-full bg-fill-3 text-[15px] leading-none hover:bg-line-strong"
          : "min-h-[44px] w-full flex-1 rounded-[10px] px-2.5 text-left text-[13px] hover:bg-fill",
      )}
    >
      {corner ? "+" : "+ Add"}
    </button>
  );
}

function Cell({ row, grade, children }: { row: BoardRow; grade: Grade; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: `grade-${grade}-${row.key}` });
  return (
    <div
      ref={setNodeRef}
      role="group"
      aria-label={`${row.label}, ${ordinal(grade)} grade`}
      className={cn("group relative flex min-h-[44px] flex-col gap-1.5 rounded-[12px] transition-colors duration-150", isOver && "bg-fill")}
    >
      {children}
    </div>
  );
}

function YearHead({ grade, ed, settings, now, sug }: { grade: Grade; ed: PlanEditor; settings: GraduationSettings; now: boolean; sug?: SuggestUi }) {
  const load = sug?.rec.years[grade];
  const picks = sug ? picksFor(sug.rec, grade).length : 0;
  const year = ed.summary.years.find((y) => y.grade === grade)!;
  const count = ed.entries.filter((e) => e.gradeLevel === grade).length;
  const need = grade === 12 ? settings.minFinalYear : settings.minPerYear;
  const under = count > 0 && year.total < need;
  // An overfull year is said here, in its own column, instead of in a list above the board.
  const full = ed.warnings.find((w): w is Extract<PlanWarning, { code: "TOO_MANY_PERIODS" }> => w.code === "TOO_MANY_PERIODS" && w.grade === grade);
  return (
    <div className="px-1 pb-1">
      <div className="flex items-baseline justify-between gap-2">
        <span className="flex items-baseline gap-2">
          <span className="text-[15px] font-bold">{ordinal(grade)}</span>
          {now && <span className="rounded-full bg-fill-2 px-2 py-0.5 text-xs font-semibold text-fg">This year</span>}
        </span>
        <span className="num text-[13px] text-muted">{formatCredits(year.total)} cr</span>
      </div>
      {/* Said in words where it applies, not in a tooltip a phone cannot open. */}
      {under && (
        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-fg">
          <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-yellow" />
          <span>Add <span className="num">{formatCredits(fromTenths(toTenths(need) - toTenths(year.total)))}</span> cr, the minimum is <span className="num">{need}</span></span>
        </p>
      )}
      {full && (
        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-fg">
          <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-yellow" />
          <span>{describeWarning(full)}</span>
        </p>
      )}
      {load?.heavy && (
        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-fg">
          <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-yellow" />
          <span>This year looks heavy</span>
          <Hint label="About a heavy year">An estimate from how many Honors and AP classes are planned, against the free time you said you have. It never blocks your plan.</Hint>
        </p>
      )}
      {sug && load?.future && (
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
          {picks > 0 && (
            <button type="button" className="btn btn-sm" aria-disabled={sug.busy || undefined} onClick={() => !sug.busy && sug.fill(grade)} aria-label={`Fill ${ordinal(grade)} grade with ${picks} suggested ${picks === 1 ? "class" : "classes"}`}>
              Fill this year
            </button>
          )}
          {sug.canSave && (
            <button type="button" className="text-xs font-medium text-accent-ink hover:underline" onClick={() => sug.cycleTime(grade)} aria-label={`Free time in ${ordinal(grade)} grade: ${TIME_LABEL[load.time]}. Change.`}>
              {TIME_LABEL[load.time]}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function RowHead({ row }: { row: BoardRow }) {
  return (
    <div className={cn("flex flex-col justify-center pr-3", `subject-${row.key}`)}>
      <span className="ink text-sm font-bold leading-tight">{row.label}</span>
      <span className={cn("text-xs", row.status === "Covered" ? "text-green" : "text-muted")}>{row.status === "Covered" ? "✓ Covered" : row.status}</span>
    </div>
  );
}

/** Desktop and tablet: subjects down the side, grades across the top, drag between grades. */
function Grid({ rows, ed, results, warns, settings, now, sug, showGrades, onOpen, onPick, onAdd, onRemove }: {
  rows: BoardRow[]; ed: PlanEditor; results: Map<string, EvalResult>; warns: Map<string, PlanWarning[]>; settings: GraduationSettings; now: Grade | null; sug?: SuggestUi; showGrades: boolean; onOpen: (id: string) => void; onPick: (s: Spot) => void; onAdd: (row: BoardRow, grade: Grade) => void; onRemove: (e: EntryView) => (() => void) | undefined;
}) {
  const byId = useMemo(() => new Map(ed.entries.map((e) => [e.id, e])), [ed.entries]);
  return (
    <DndContext id="board-dnd" sensors={ed.drag.sensors} collisionDetection={collision} onDragStart={ed.drag.onDragStart} onDragEnd={ed.drag.onDragEnd} onDragCancel={ed.drag.onDragCancel}>
      <div className="hidden grid-cols-[150px_repeat(4,minmax(0,1fr))] gap-x-2 gap-y-2 md:grid">
        <div />
        {GRADES.map((g) => <YearHead key={g} grade={g} ed={ed} settings={settings} now={g === now} sug={sug} />)}
        {rows.map((row) => (
          <div key={row.key} className="contents">
            <RowHead row={row} />
            {GRADES.map((g) => (
              <Cell key={g} row={row} grade={g}>
                {row.cells[g].entryIds.map((id) => {
                  const e = byId.get(id)!;
                  return <DraggableTile key={id} entry={e} result={results.get(id)} warnings={warns.get(id)} disabled={!ed.editable} showGrades={showGrades} onOpen={() => onOpen(id)} onRemove={onRemove(e)} />;
                })}
                <OpenTiles row={row} grade={g} editable={ed.editable} sug={sug} onPick={onPick} />
                {ed.canEdit && (row.cells[g].entryIds.length > 0 || (row.cells[g].spots.length === 0 && !sug?.cells.has(`${row.key}-${g}`))) && (
                  <AddMore row={row} grade={g} disabled={!ed.editable} corner={row.cells[g].entryIds.length > 0} onAdd={onAdd} />
                )}
              </Cell>
            ))}
          </div>
        ))}
      </div>
      <DragOverlay dropAnimation={{ duration: 160, easing: "cubic-bezier(0.23, 1, 0.32, 1)" }}>
        {ed.drag.active ? <DragGhost entry={ed.drag.active} /> : null}
      </DragOverlay>
    </DndContext>
  );
}

/** Phones: one grade at a time, or every year as small colored blocks. */
function PhoneBoard({ rows, ed, results, warns, settings, start, now, sug, showGrades, onOpen, onPick, onAddTo, onRemove }: {
  rows: BoardRow[]; ed: PlanEditor; results: Map<string, EvalResult>; warns: Map<string, PlanWarning[]>; settings: GraduationSettings; start: Grade; now: Grade | null; sug?: SuggestUi; showGrades: boolean; onOpen: (id: string) => void; onPick: (s: Spot) => void; onAddTo: (grade: Grade) => void; onRemove: (e: EntryView) => (() => void) | undefined;
}) {
  const [view, setView] = useState<Grade | "all">(start);
  const byId = new Map(ed.entries.map((e) => [e.id, e]));
  return (
    <div className="md:hidden">
      <div role="tablist" aria-label="Grade" className="mb-4 grid grid-cols-5 gap-1 rounded-full bg-fill p-1">
        {[...GRADES, "all" as const].map((v) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={view === v}
            onClick={() => setView(v)}
            className={cn("h-9 rounded-full text-sm font-semibold transition-colors", view === v ? "bg-fill-3 text-fg" : "text-muted")}
          >
            {v === "all" ? "All" : ordinal(v)}
          </button>
        ))}
      </div>

      {view === "all" ? (
        <div className="grid grid-cols-[96px_repeat(4,minmax(0,1fr))] gap-1.5">
          <div />
          {GRADES.map((g) => (
            <button key={g} type="button" onClick={() => setView(g)} className="pb-1 text-[13px] font-bold">{ordinal(g)}</button>
          ))}
          {rows.map((row) => (
            <div key={row.key} className="contents">
              <span className={cn("ink truncate text-xs font-bold leading-[20px]", `subject-${row.key}`)}>{row.label}</span>
              {GRADES.map((g) => (
                <button key={g} type="button" onClick={() => setView(g)} aria-label={`${row.label}, ${ordinal(g)} grade`} className={cn("flex flex-col gap-1", `subject-${row.key}`)}>
                  {row.cells[g].entryIds.map((id) => {
                    const e = byId.get(id)!;
                    const flag = tileFlag(e, results.get(id), warns.get(id));
                    return (
                      <span key={id} className={cn("relative block h-5 rounded-[6px] bg-[var(--tile-ink)]", e.status === "COMPLETED" ? "opacity-40" : "opacity-80")}>
                        {flag && flag.tone !== "note" && (
                          <span aria-hidden className={cn("absolute -right-0.5 -top-0.5 size-2.5 rounded-full ring-2 ring-bg", FLAG_DOT[flag.tone])} />
                        )}
                      </span>
                    );
                  })}
                  {row.cells[g].spots.map((_, i) => <span key={i} className="block h-5 rounded-[6px] shadow-[inset_0_0_0_1.5px_var(--line-strong)]" />)}
                </button>
              ))}
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          <YearHead grade={view} ed={ed} settings={settings} now={view === now} sug={sug} />
          {rows.filter((r) => r.cells[view].entryIds.length + r.cells[view].spots.length > 0 || sug?.cells.has(`${r.key}-${view}`)).map((row) => (
            <section key={row.key} aria-label={row.label} className="space-y-1.5">
              <RowHead row={row} />
              {row.cells[view].entryIds.map((id) => (
                <StaticTile key={id} entry={byId.get(id)!} result={results.get(id)} warnings={warns.get(id)} showGrades={showGrades} onOpen={() => onOpen(id)} onRemove={onRemove(byId.get(id)!)} />
              ))}
              <OpenTiles row={row} grade={view} editable={ed.editable} sug={sug} onPick={onPick} />
            </section>
          ))}
          {ed.canEdit && (
            <Button className="w-full" disabled={!ed.editable} onClick={() => onAddTo(view)}>Add a class to {ordinal(view)} grade</Button>
          )}
        </div>
      )}
    </div>
  );
}

function Tour() {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <aside aria-label="How the board works" className="soft mb-6 flex items-start justify-between gap-4 p-4">
      <ul className="space-y-1 text-sm">
        <li>Each row is a subject, each column a grade.</li>
        <li>Outlined spots are what you still need. Click one to fill it.</li>
        <li>Any box takes extra classes, even when the subject is covered.</li>
        <li>Click a class to move it, mark it done, or remove it.</li>
      </ul>
      <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Got it</Button>
    </aside>
  );
}

export function Board(props: BoardProps) {
  const { title, courses, interests, settings, prior, currentGrade, readOnly = false, notes, tour, footer } = props;
  const ed = usePlanEditor(props);
  const [openId, setOpenId] = useState<string | null>(null);
  const [add, setAdd] = useState<AddTarget | null>(null);
  // Keep letter grades hidden for privacy until revealed, and auto-hide when leaving the tab or route.
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams.toString()}`;
  const [showGrades, setShowGrades] = useState(false);
  const [seenRoute, setSeenRoute] = useState(routeKey);
  if (seenRoute !== routeKey) {
    setSeenRoute(routeKey);
    if (showGrades) setShowGrades(false);
  }
  useEffect(() => {
    if (!showGrades) return;
    const hide = () => setShowGrades(false);
    const onVisibilityChange = () => {
      if (document.visibilityState !== "visible") hide();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", hide);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", hide);
    };
  }, [showGrades]);
  // Without a grade in the profile, the year after the last finished class is the best guess for "now".
  const lastDone = Math.max(0, ...ed.entries.filter((e) => e.status === "COMPLETED").map((e) => e.gradeLevel));
  const nowGrade = currentGrade ?? (lastDone > 0 ? Math.min(12, lastDone + 1) : null);
  const now = nowGrade && nowGrade >= 9 && nowGrade <= 12 ? (nowGrade as Grade) : null;
  const start = Math.min(12, Math.max(9, nowGrade ?? 9)) as Grade;

  const rows = useMemo(() => buildBoard(ed.entries, ed.summary, nowGrade), [ed.entries, ed.summary, nowGrade]);
  const emptyPast = useMemo(() => emptyPastGrades(ed.entries, nowGrade), [ed.entries, nowGrade]);

  // Suggestions: the owner's own editable board only.
  const sg = ed.canEdit ? props.suggest : undefined;
  const [prefs, setPrefs] = useState<PlanPrefs>(sg?.prefs ?? DEFAULT_PREFS);
  const [seenPrefs, setSeenPrefs] = useState(sg?.prefs);
  if (seenPrefs !== sg?.prefs) { setSeenPrefs(sg?.prefs); setPrefs(sg?.prefs ?? DEFAULT_PREFS); }
  const [myInterests, setMyInterests] = useState(sg?.interests ?? []);
  const [answered, setAnswered] = useState(sg?.answered ?? false);
  const [prefError, setPrefError] = useState<string | null>(null);
  const [, startPrefs] = useTransition();
  const [panel, setPanel] = useState<{ focus: { grade: Grade; row: RowKey } | null; ask?: boolean } | null>(null);
  // The class being swapped: the class list opens for its row and year, and the pick takes its place.
  const [swapId, setSwapId] = useState<string | null>(null);
  const rec = useMemo(() => {
    if (!sg) return null;
    const spots = rows.flatMap((r) => GRADES.flatMap((g) => r.cells[g].spots));
    return recommend({
      courses, entries: ed.entries, spots, currentGrade: nowGrade, prior, language: sg.language, interests: myInterests, prefs,
      workload: sg.workload, settings, starter: sg.starter,
    });
  }, [sg, rows, courses, ed.entries, nowGrade, prior, myInterests, prefs, settings]);
  const sugCells = useMemo(() => {
    const m = new Map<string, Suggestion[]>();
    const extra: Record<number, number> = {};
    for (const s of rec?.suggestions ?? []) {
      if (!s.marked) continue;
      if (s.kind === "elective" && s.source !== "spot") {
        extra[s.grade] = (extra[s.grade] ?? 0) + 1;
        if (extra[s.grade] > BOARD_ELECTIVES) continue;
      }
      const key = `${s.row}-${s.grade}`;
      m.set(key, [...(m.get(key) ?? []), s]);
    }
    return m;
  }, [rec]);
  const courseBySlug = useMemo(() => new Map(courses.map((c) => [c.slug, c])), [courses]);
  function savePrefs(next: PlanPrefs) {
    if (!sg?.canSave) return;
    setPrefs(next);
    setPrefError(null);
    startPrefs(async () => {
      try {
        const r = await savePlanPrefs(next);
        if (!r.ok) { setPrefError(r.error); setPrefs(sg.prefs); }
      } catch { setPrefError(SAVE_INTERRUPTED); }
    });
  }
  async function saveAnswers(a: Answers): Promise<string | null> {
    const next: PlanPrefs = { time: a.time, push: a.push, wanted: a.wanted };
    const r = await saveAnswersAction({ prefs: next, interests: a.interests, about: { ...a.about, languageLevel: a.about.languageStudied === "none" ? null : a.about.languageLevel } });
    if (!r.ok) return r.error;
    setPrefs(next);
    setMyInterests(a.interests);
    setAnswered(true);
    return null;
  }
  const fill = (grade: Grade) => {
    if (!rec) return;
    ed.actions.addMany(picksFor(rec, grade).map((s) => courseBySlug.get(s.slug)).filter((c): c is PanelCourse => !!c), grade);
  };
  const sug: SuggestUi | undefined = rec && sg ? {
    rec, cells: sugCells, canSave: sg.canSave, busy: !ed.editable, open: (focus) => setPanel({ focus }), fill,
    cycleTime: (grade) => savePrefs({ ...prefs, time: { ...prefs.time, [String(grade)]: TIMES[(TIMES.indexOf(timeFor(prefs, grade)) + 1) % TIMES.length] } }),
  } : undefined;
  const markedCount = rec ? rec.suggestions.filter((s) => s.marked).length : 0;
  const markedYears = rec ? GRADES.filter((g) => picksFor(rec, g).length > 0) : [];

  // Quick remove: gone in one tap, back in one tap. A class with comments goes through its sheet, which asks first.
  const commented = useMemo(() => new Set(props.commented ?? []), [props.commented]);
  const [undo, setUndo] = useState<{ courseId: string; name: string; grade: number; credits?: TeacherAssistantCredits } | null>(null);
  useEffect(() => {
    if (!undo) return;
    const t = window.setTimeout(() => setUndo(null), 10_000);
    return () => window.clearTimeout(t);
  }, [undo]);
  const quickRemove = (e: EntryView) => {
    const ta = e.slug === TEACHER_ASSISTANT_SLUG;
    // Planned classes only. One with hand-set credits keeps removal in its sheet, since Undo could not bring those back.
    if (!ed.canEdit || e.status !== "PLANNED" || (!ta && e.credits !== e.courseCredits)) return undefined;
    return () => {
      if (!ed.editable) return;
      if (commented.has(e.id)) { setOpenId(e.id); return; }
      ed.actions.remove(e.id);
      setUndo({ courseId: e.courseId, name: e.name, grade: e.gradeLevel, credits: ta ? (e.credits as TeacherAssistantCredits) : undefined });
    };
  };
  const spotCount = rows.reduce((n, r) => n + GRADES.reduce((m, g) => m + r.cells[g].spots.length, 0), 0);
  // Every planned class with a colored flag, so the headline and the legend only mention what is really on the board.
  const flags = useMemo(() => {
    const byEntry = new Map<string, PlanWarning[]>();
    for (const w of ed.warnings) if ("entryId" in w) byEntry.set(w.entryId, [...(byEntry.get(w.entryId) ?? []), w]);
    return ed.entries.map((e) => tileFlag(e, ed.results.get(e.id), byEntry.get(e.id))).filter((f) => f && f.tone !== "note" && f.tone !== "eligible");
  }, [ed.entries, ed.results, ed.warnings]);
  const shortYears = GRADES.filter((g) => {
    const year = ed.summary.years.find((y) => y.grade === g);
    const count = ed.entries.filter((e) => e.gradeLevel === g).length;
    return !!year && count > 0 && year.total < (g === 12 ? settings.minFinalYear : settings.minPerYear);
  }).length;
  const fullYears = ed.warnings.filter((w) => w.code === "TOO_MANY_PERIODS").length;
  const sentence = statusSentence(ed.summary, spotCount, flags.length + shortYears + fullYears);
  const tones = new Set<string>(flags.map((f) => f!.tone));
  if (shortYears + fullYears > 0) tones.add("warning");
  const unconfirmed = ROWS.filter((r) => r.kinds.some((k) => (ed.summary.kinds.find((x) => x.kind === k)?.provisional ?? 0) > 0));
  const openEntry = ed.entries.find((e) => e.id === openId) ?? null;
  const boardSlugs = useMemo(() => new Set(ed.placements.map((p) => p.slug)), [ed.placements]);
  const warns = useMemo(() => {
    const m = new Map<string, PlanWarning[]>();
    for (const w of ed.warnings) if ("entryId" in w) m.set(w.entryId, [...(m.get(w.entryId) ?? []), w]);
    return m;
  }, [ed.warnings]);
  // Keep save feedback inside the open dialog, where the student can act on it.
  const saveNotice = (ed.change && !ed.pending) || ed.error ? (
    <div className="mb-6 space-y-3">
      {ed.error && <p role="alert" className="text-sm text-red">{ed.error}</p>}
      {ed.change && !ed.pending && (
        <div className="soft space-y-3 bg-fill-2 p-4">
          <DraftNotice drafts={[ed.changeDraft]} />
          <p className="flex items-center gap-1.5 text-sm text-muted">A class change has not been confirmed.<Hint label="About retrying">Retry checks whether it was already saved.</Hint></p>
          <div className="flex gap-2">
            <Button size="sm" onClick={ed.retry} disabled={!ed.canEdit}>Retry change</Button>
            <Button size="sm" variant="ghost" onClick={ed.discardChange}>Discard pending change</Button>
          </div>
        </div>
      )}
    </div>
  ) : null;
  const swapEntry = ed.entries.find((e) => e.id === swapId) ?? null;
  // Planned classes only. One with comments keeps its comments by going through Remove, which asks first.
  const canSwap = (e: EntryView) => ed.canEdit && e.status === "PLANNED" && !commented.has(e.id);
  const swapTo = (id: string, slug: string) => {
    const c = courseBySlug.get(slug);
    if (c) ed.actions.swap(id, c);
  };
  const pick = (s: Spot) => setAdd({ grade: s.gradeLevel, requirement: { kind: s.kind, label: KIND_NOUN[s.kind] } });
  const addTo = (row: BoardRow, grade: Grade) => setAdd({ grade, requirement: null, subject: { row: row.key, label: row.label } });

  return (
    <div>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[28px] font-bold leading-[1.15] tracking-[-0.025em]">{title}</h1>
            {!readOnly && props.plan.status !== "DRAFT" && (
              <Badge tone={props.plan.status === "APPROVED" ? "eligible" : props.plan.status === "CHANGES_REQUESTED" ? "warning" : "review"}>
                {PLAN_STATUS_LABEL[props.plan.status]}
              </Badge>
            )}
          </div>
          <p className="mt-1 text-[17px] text-muted">{sentence}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="default" aria-pressed={showGrades} onClick={() => setShowGrades((s) => !s)}>
            {showGrades ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
            {showGrades ? "Hide grades" : "Show grades"}
          </Button>
          {!readOnly && (
            <a href={`/plans/${props.plan.id}/print`} className="btn btn-ghost">Print</a>
          )}
          {ed.canEdit && (
            <Button variant={sug ? "default" : "primary"} disabled={!ed.editable} onClick={() => setAdd({ grade: start, requirement: null })}>
              Add a class
            </Button>
          )}
        </div>
      </header>

      {props.navigation}

      {(tour || ed.entries.length === 0) && !readOnly && <Tour />}

      {/* The one loud thing on the Board: where suggestions come from and how to get them. */}
      {sug && (markedYears.length > 0 || emptyPast.length > 0 || GRADES.some((g) => sug.rec.years[g].future)) && (
        <aside aria-label="Class suggestions" className="soft mb-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-4">
          <div className="min-w-0">
            <p className="text-[15px] font-semibold">
              {markedCount > 0
                ? `${markedCount} suggested ${markedCount === 1 ? "class" : "classes"} for ${markedYears.map(ordinal).join(", ")} grade`
                : emptyPast.length > 0 ? "Add the classes you took to get suggestions" : "Get class suggestions for the years ahead"}
            </p>
            <p className="mt-0.5 text-sm text-muted">
              {emptyPast.length > 0
                ? <>{emptyPast.map(ordinal).join(" and ")} grade {emptyPast.length === 1 ? "is" : "are"} empty. <Link href="/import" className="font-medium text-accent-ink hover:underline">Import your transcript</Link> or add them below, and suggestions build on your real classes.</>
                : markedCount > 0 ? (answered || !sug.canSave ? "From your classes, grades and answers. You choose each one." : "From your classes and grades. Answer a few optional questions to make them fit you.")
                  : "Answer a few optional questions about what you like and how much free time you have."}
            </p>
            {prefError && <p role="alert" className="mt-1 text-sm text-red">{prefError}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {sug.canSave && <Button onClick={() => setPanel({ focus: null, ask: true })}>My answers</Button>}
            <Button variant="primary" onClick={() => sug.open(null)}>{markedCount > 0 ? "See suggestions" : "Suggest classes"}</Button>
          </div>
        </aside>
      )}

      {(readOnly || !ed.canEdit || notes) && (
        <ul className="mb-6 space-y-1.5 text-sm">
          {readOnly ? (
            <li className="text-muted">This is a student&apos;s board. You can look but not change it.</li>
          ) : props.plan.status === "SUBMITTED" ? (
            <li className="text-muted">This plan is in review, so you can look but not change it.</li>
          ) : props.plan.status === "APPROVED" ? (
            <li className="flex items-center gap-1.5 text-muted">Approved by a counselor, so it is locked.<Hint label="About a locked plan">Ask your counselor if something needs to change.</Hint></li>
          ) : null}
          {notes}
        </ul>
      )}

      {!openEntry && !add && !panel && saveNotice}

      <Grid rows={rows} ed={ed} results={ed.results} warns={warns} settings={settings} now={now} sug={sug} showGrades={showGrades} onOpen={setOpenId} onPick={pick} onAdd={addTo} onRemove={quickRemove} />
      <PhoneBoard rows={rows} ed={ed} results={ed.results} warns={warns} settings={settings} start={start} now={now} sug={sug} showGrades={showGrades} onOpen={setOpenId} onPick={pick} onAddTo={(grade) => setAdd({ grade, requirement: null })} onRemove={quickRemove} />

      {undo && (
        <div className="pointer-events-none fixed inset-x-0 bottom-24 z-40 flex justify-center px-4 md:bottom-6">
          <div role="status" className="soft pointer-events-auto flex items-center gap-3 bg-fill-3 py-2 pl-4 pr-2 text-sm shadow-[0_12px_32px_rgb(0_0_0/0.5)]">
            <span>Removed {undo.name}.</span>
            <Button
              size="sm"
              disabled={!ed.editable}
              onClick={() => {
                const c = courses.find((x) => x.id === undo.courseId);
                if (c && !ed.inPlan.has(c.id)) ed.actions.add(c, undo.grade, undo.credits);
                setUndo(null);
              }}
            >
              Undo
            </Button>
          </div>
        </div>
      )}

      {/* Only the colors that are on the board right now, in the same words the tiles use. The rest waits behind the "i". */}
      <ul aria-label="What the dots mean" className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[13px] text-muted">
        {(["warning", "appeal", "locked"] as const).filter((t) => tones.has(t)).map((t) => (
          <li key={t} className="flex items-center gap-1.5"><span aria-hidden className={cn("size-2 rounded-full", FLAG_DOT[t])} />{TONE_MEANING[t]}</li>
        ))}
        {unconfirmed.length > 0 && (
          <li className="flex items-center gap-1.5">
            Not confirmed yet: {unconfirmed.map((r) => r.label).join(", ")}
            <Hint label="About unconfirmed classes">These classes count for now, but a counselor still has to check them.</Hint>
          </li>
        )}
        <li className="flex items-center gap-1.5">
          How to read the board
          <Hint label="How to read the board">
            Gray text on a class is information: a grade to add, or something the school decides, like a teacher recommendation. None of this blocks your plan. The school makes the final decision.
          </Hint>
        </li>
      </ul>

      {(ed.advice || footer) && (
        <div className="mt-16 grid gap-14 lg:grid-cols-2 lg:gap-16">
          {ed.advice && (
            <section aria-labelledby="college-h">
              <div className="mb-3 flex items-center gap-1.5">
                <h2 id="college-h" className="eyebrow">For college</h2>
                <Hint label="About college suggestions">
                  Years of each subject colleges usually look for{ed.advice.matched.length > 0 ? `, raised for ${ed.advice.matched.join(" and ").toLowerCase()} majors` : ""}. A suggestion, not a graduation rule.
                </Hint>
              </div>
              <ul className="soft px-4 py-2">
                {ed.advice.lines.map((l) => (
                  <li key={l.subject} className="flex items-baseline justify-between py-1.5 text-sm">
                    <span>{l.label}</span>
                    <span className="num">
                      <span className={l.met ? "text-green" : "text-fg"}>{Math.min(l.have, l.need)}</span>
                      <span className="text-muted"> of {l.need} years{l.have > l.need && `, plus ${l.have - l.need} more`}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {footer}
        </div>
      )}

      <AddCoursePanel
        open={!!add}
        busy={!ed.editable}
        grade={add?.grade ?? start}
        onGradeChange={(g) => setAdd((a) => (a ? { ...a, grade: g } : a))}
        onClose={() => { setAdd(null); setSwapId(null); }}
        courses={courses}
        inPlan={ed.inPlan}
        placements={ed.placements}
        prior={prior}
        names={ed.names}
        interests={interests}
        notice={saveNotice}
        onAdd={ed.actions.add}
        requirement={add?.requirement ?? null}
        subject={add?.subject ?? null}
        onClearRequirement={() => setAdd((a) => (a ? { ...a, requirement: null, subject: null } : a))}
        replacing={add && swapEntry ? { name: swapEntry.name, onPick: (c) => { ed.actions.swap(swapEntry.id, c); setSwapId(null); setAdd(null); } } : null}
      />
      {sug && (
        <SuggestPanel
          open={!!panel}
          focus={panel?.focus ?? null}
          onClose={() => setPanel(null)}
          rec={sug.rec}
          prefs={prefs}
          myInterests={myInterests}
          interestTags={interests}
          courses={courses}
          canSave={sug.canSave}
          answered={answered}
          about={sg!.about}
          ask={panel?.ask}
          incoming={sg!.incoming}
          emptyPast={emptyPast}
          busy={!ed.editable}
          notice={saveNotice}
          onAdd={(s) => {
            const c = courseBySlug.get(s.slug);
            if (c && !ed.inPlan.has(c.id)) ed.actions.add(c, s.grade);
          }}
          onSwap={(s) => s.replaces && swapTo(s.replaces, s.slug)}
          onFill={fill}
          onPush={(subject: Core, push: Push | null) => savePrefs({ ...prefs, push: { ...prefs.push, [subject]: push ?? undefined } })}
          onPickOther={(grade, row) => {
            setPanel(null);
            setAdd({ grade, requirement: null, subject: { row, label: ROWS.find((r) => r.key === row)!.label } });
          }}
          onSaveAnswers={saveAnswers}
        />
      )}
      <ClassSheet
        entry={openEntry}
        result={openEntry ? ed.results.get(openEntry.id) : undefined}
        warnings={openEntry ? warns.get(openEntry.id) : undefined}
        canEdit={ed.canEdit}
        busy={!ed.editable}
        canAppeal={!readOnly}
        notice={saveNotice}
        onClose={() => setOpenId(null)}
        onMove={ed.actions.move}
        onUpdate={ed.actions.update}
        onRemove={ed.actions.remove}
        names={ed.names}
        boardSlugs={boardSlugs}
        prior={prior}
        firstOpenGrade={nowGrade ?? 9}
        showGrades={showGrades}
        onShowGrades={() => setShowGrades(true)}
        onSwap={openEntry && canSwap(openEntry) ? () => {
          const row = ROWS.find((r) => r.key === rowFor(openEntry.tags, openEntry.department))!;
          setSwapId(openEntry.id);
          setOpenId(null);
          setAdd({ grade: openEntry.gradeLevel as Grade, requirement: null, subject: { row: row.key, label: row.label } });
        } : undefined}
        higher={openEntry && canSwap(openEntry) ? (rec?.suggestions ?? []).filter((s) => s.replaces === openEntry.id).map((s) => ({ slug: s.slug, name: s.name, reason: s.reason, onSwap: () => { swapTo(openEntry.id, s.slug); setOpenId(null); } })) : []}
        onAddCourse={(slug, grade) => {
          const c = courses.find((x) => x.slug === slug);
          if (c && !ed.inPlan.has(c.id)) ed.actions.add(c, grade);
        }}
      />
    </div>
  );
}
