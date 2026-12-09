/**
 * Class suggestions for the years a student has not reached. Pure and deterministic, no AI.
 * See docs/spec/15-recommendations.md.
 *
 * Level moves come only from the subject maps (src/lib/pathways/maps.ts) and the eligibility engine.
 * A suggestion is never a placement. Workload numbers are estimates an admin can edit.
 */
import { GRADES, rowFor, type Grade, type RowKey, type Spot } from "@/lib/board";
import { toTenths } from "@/lib/credits";
import { buildContext, evaluateCourse, type Eligibility, type EvalResult, type PlanCourse, type Rule, type StudentPrior } from "@/lib/eligibility";
import { LANGUAGES, START_LABEL, allMaps, pathMap, pruneMap, type Language, type MapCell, type MathStart, type PathMap } from "@/lib/pathways/maps";
import type { CourseTag } from "@/lib/requirements";
import { buildStarterPlan, type StarterCourse, type StarterInput, type StarterPlan } from "@/lib/starter-plan";
import { CORE, TIME_WORDS, timeFor, weightOf, type Core, type PlanPrefs, type Push, type Time, type Workload } from "./prefs";

export * from "./prefs";

export interface RecCourse {
  id: string;
  slug: string;
  name: string;
  department?: string;
  level: string;
  credits: number;
  gradesOffered: number[];
  interests: string[];
  tags: { kind: string; credits: number }[];
  rules: Rule | null;
  prereqText: string | null;
}

export interface RecEntry {
  id: string;
  slug: string;
  name: string;
  gradeLevel: number;
  status: "PLANNED" | "IN_PROGRESS" | "COMPLETED";
  grade: string | null;
  credits: number;
  level: string;
  department?: string;
  tags: CourseTag[];
  rules: Rule | null;
  prereqText: string | null;
  approvedAppeal: boolean;
}

export interface RecInput {
  /** Every class a student can plan: not archived, plannable. */
  courses: RecCourse[];
  entries: RecEntry[];
  /** The Board's open requirement spots (`spotsFor`). */
  spots: Spot[];
  /** The grade the student is in now. Null means not started: every year is still ahead. */
  currentGrade: number | null;
  prior?: StudentPrior;
  /** The language from the profile, used when the Board has no language class. */
  language?: string | null;
  interests: string[];
  prefs: PlanPrefs;
  workload: Workload;
  settings: { maxPeriodsPerYear: number };
  /** Self-reported 8th grade answers, for a student with no history. Leave out to skip 9th grade starter picks. */
  starter?: StarterInput | null;
}

export type SuggestionKind = "stay" | "up" | "down" | "elective";

export interface Suggestion {
  grade: Grade;
  row: RowKey;
  kind: SuggestionKind;
  courseId: string;
  slug: string;
  name: string;
  credits: number;
  /** The one the planner would pick. "Fill this year" adds these. */
  marked: boolean;
  status: Eligibility;
  /** "Can take", "Read this first" or "Placement review". */
  label: string;
  /** One short line. */
  reason: string;
  /** The longer explanation, for a hint. */
  detail: string;
  /** Workload estimate in tenths. */
  weight: number;
  /** Why an elective is here. */
  source?: "wanted" | "spot" | "interest";
  /** A higher level of a planned class: the id of the entry this would take the place of. Never marked. */
  replaces?: string;
}

export interface SubjectPref { pref: Push; inferred: boolean; reason: string }
export interface YearLoad { future: boolean; time: Time; load: number; budget: number; heavy: boolean }
export type Blocked = "history" | "math-start" | "language";

export interface Recommendation {
  suggestions: Suggestion[];
  prefs: Record<Core, SubjectPref>;
  years: Record<Grade, YearLoad>;
  /** Core subjects with nothing to build a suggestion on, and what is missing. */
  blocked: Partial<Record<Core, Blocked>>;
  /** Wanted classes that fit no year ahead, with the reason, so they never just vanish. */
  unplaced: { slug: string; name: string; reason: string }[];
}

/** Aim for a year of at least 35 credits and never more than 40, the same numbers as the 9th grade starter plan. */
const FILL_TARGET = 350;
const FILL_MAX = 400;
/** Extra interest matches listed for a year once it is full. They are ideas, not picks. */
const MORE_IDEAS = 3;

const LEVEL_RANK: Record<string, number> = { MIDDLE_SCHOOL: -1, CP: 0, ENHANCED: 1, HONORS: 2, AP: 3 };
const LEVEL_WORD: Record<string, string> = { CP: "College prep", ENHANCED: "Enhanced", HONORS: "Honors", AP: "AP" };
const STATUS_LABEL: Record<Eligibility, string> = {
  ELIGIBLE: "Can take",
  ELIGIBLE_WITH_WARNING: "Read this first",
  NOT_ELIGIBLE_APPEALABLE: "Placement review",
  NOT_ELIGIBLE_LOCKED: "Missing a prerequisite",
};
const ROW_OF_CORE: Record<Core, RowKey> = { english: "english", math: "math", science: "science", social: "social", language: "language" };
const STARTER_KIND: Partial<Record<Core, string>> = { english: "ENGLISH", social: "SOCIAL_STUDIES", science: "SCI_BIO", language: "WORLD_LANG" };
/** Rows whose open spots get an elective style pick. Core rows are handled by the maps. */
const SPOT_ROWS = new Set<RowKey>(["pe", "arts", "life", "finlit"]);

/**
 * Classes that are not on a subject map but stand at one of its spots. Each line cites the Program of Studies page.
 * `dual` classes cover two subjects in one class, so they are listed as options but never picked automatically.
 */
export const EXTRAS: { slug: string; subject: Core; cell: string; page: number; dual?: boolean }[] = [
  { slug: "ap-capstone-seminar", subject: "english", cell: "h2", page: 17 },
  { slug: "ap-language-and-composition", subject: "english", cell: "h3", page: 19 },
  { slug: "ap-literature-and-composition", subject: "english", cell: "h4", page: 20 },
  { slug: "american-studies", subject: "english", cell: "e3", page: 17, dual: true },
  { slug: "american-studies", subject: "social", cell: "us2", page: 17, dual: true },
  { slug: "honors-american-studies", subject: "english", cell: "h3", page: 17, dual: true },
  { slug: "honors-american-studies", subject: "social", cell: "h2", page: 17, dual: true },
];
const DUAL = new Set(EXTRAS.filter((e) => e.dual).map((e) => e.slug));

const ord = (g: number) => `${g}th`;
const ok = (s: Eligibility) => s === "ELIGIBLE" || s === "ELIGIBLE_WITH_WARNING";

function withExtras(map: PathMap, subject: Core): PathMap {
  const extra = EXTRAS.filter((e) => e.subject === subject);
  if (extra.length === 0) return map;
  return { ...map, cells: map.cells.map((c) => ({ ...c, slugs: [...c.slugs, ...extra.filter((e) => e.cell === c.id).map((e) => e.slug)] })) };
}

const languageOfSlug = (slug: string): Language | null => LANGUAGES.find((l) => slug.split("-").includes(l)) ?? null;

/** Every slug the core logic owns, so electives never repeat one. */
function coreSlugs(): Set<string> {
  const out = new Set<string>(EXTRAS.map((e) => e.slug));
  for (const m of allMaps()) if (m.subject !== "cs") for (const c of m.cells) for (const s of c.slugs) out.add(s);
  return out;
}

/** The math chart to follow: the 8th grade answer, else a class on the Board that is on only one of the two charts. */
export function mathStart(prior: StudentPrior | undefined, slugs: string[]): MathStart | null {
  if (prior?.eighthMath === "ALGEBRA_I") return "algebra";
  if (prior?.eighthMath === "PRE_ALGEBRA") return "prealgebra";
  if (prior?.eighthMath === "GEOMETRY") return "geometry";
  const on = (start: MathStart) => new Set(pathMap("math", { start }).cells.flatMap((c) => c.slugs));
  const a = on("algebra");
  const p = on("prealgebra");
  const onlyA = slugs.some((s) => a.has(s) && !p.has(s));
  const onlyP = slugs.some((s) => p.has(s) && !a.has(s));
  return onlyA && !onlyP ? "algebra" : onlyP && !onlyA ? "prealgebra" : null;
}

interface Anchor { slug: string | null; cell: MapCell; name: string; level: string | null; grade: number; standIn: boolean }
interface Candidate { course: RecCourse; kind: Exclude<SuggestionKind, "elective">; result: EvalResult; weight: number; base: string }

const cellOf = (map: PathMap, slug: string) => map.cells.find((c) => c.slugs.includes(slug)) ?? null;

/** Stay, up or down for one class reached from the anchor. In the usual next spot, level decides. */
function moveKind(move: "next" | "up" | "down", level: string, anchorLevel: string | null, sameLevelExists: boolean): Candidate["kind"] {
  if (move !== "next") return move;
  if (anchorLevel === null || !sameLevelExists) return "stay";
  const d = (LEVEL_RANK[level] ?? 0) - (LEVEL_RANK[anchorLevel] ?? 0);
  return d > 0 ? "up" : d < 0 ? "down" : "stay";
}

/** Names of planned classes this result leans on, so the hint can say the pick depends on a grade not earned yet. */
function plannedDeps(result: EvalResult, names: Record<string, string>): string[] {
  const out: string[] = [];
  for (const l of result.leaves) {
    if (l.state !== "planned" || !("courses" in l.rule)) continue;
    for (const s of l.rule.courses) if (names[s] && !out.includes(names[s])) out.push(names[s]);
  }
  return out;
}

export function recommend(input: RecInput): Recommendation {
  const { courses, entries, prefs, workload } = input;
  const bySlug = new Map(courses.map((c) => [c.slug, c]));
  const available = new Set(courses.map((c) => c.slug));
  const onBoard = new Set(entries.map((e) => e.slug));
  const names: Record<string, string> = { ...Object.fromEntries(courses.map((c) => [c.slug, c.name])), ...Object.fromEntries(entries.map((e) => [e.slug, e.name])) };
  const levels: Record<string, string> = { ...Object.fromEntries(courses.map((c) => [c.slug, c.level])), ...Object.fromEntries(entries.map((e) => [e.slug, e.level])) };
  const now = input.currentGrade === null ? 8 : Math.min(12, Math.max(8, input.currentGrade));
  const wants = new Set(input.interests);
  const overlap = (c: RecCourse) => c.interests.filter((i) => wants.has(i)).length;
  const cap = Math.min(FILL_MAX, input.settings.maxPeriodsPerYear * 50);

  const real: PlanCourse[] = entries.map((e) => ({
    key: e.id, slug: e.slug, name: e.name, gradeLevel: e.gradeLevel, status: e.status, grade: e.grade, rules: e.rules, prereqText: e.prereqText, approvedAppeal: e.approvedAppeal,
  }));
  /** Marked picks from earlier years, treated as planned so a later year can build on them. */
  const standIns: PlanCourse[] = [];
  const judge = (c: RecCourse, grade: number, taken: PlanCourse[] = [...real, ...standIns]) =>
    evaluateCourse(c, buildContext(grade, taken.filter((t) => t.slug !== c.slug), { prior: input.prior, names }));

  // The map each subject follows, with the classes that stand at its spots and without classes the catalog dropped.
  const blocked: Recommendation["blocked"] = {};
  const maps: Partial<Record<Core, PathMap>> = {};
  const start = mathStart(input.prior, entries.map((e) => e.slug));
  const boardLang = entries.map((e) => languageOfSlug(e.slug)).find((l) => l && entries.some((e) => cellOf(pathMap("language", { lang: l }), e.slug))) ?? null;
  const lang = boardLang ?? LANGUAGES.find((l) => l === input.language) ?? null;
  for (const subject of CORE) {
    if (subject === "math" && !start) { blocked.math = "math-start"; continue; }
    if (subject === "language" && !lang) { blocked.language = "language"; continue; }
    const raw = pathMap(subject, { start: start ?? undefined, lang: lang ?? undefined });
    // The 8th grade starting point is not a plannable class, so it is kept by hand.
    const pruned = pruneMap(withExtras(raw, subject), new Set([...available, ...onBoard, ...raw.cells.filter((c) => c.id === "start").flatMap((c) => c.slugs)]));
    maps[subject] = pruned;
  }

  const subjectPrefs = Object.fromEntries(CORE.map((s) => [s, inferPref(s)])) as Record<Core, SubjectPref>;

  /** The student's own pattern in one subject: the last time they moved up, stayed when they could have moved up, or moved down. */
  function inferPref(subject: Core): SubjectPref {
    const explicit = prefs.push[subject];
    if (explicit) return { pref: explicit, inferred: false, reason: "You chose this." };
    const map = maps[subject];
    const none: SubjectPref = { pref: "KEEP", inferred: true, reason: "No pattern in your past classes yet, so suggestions keep your level." };
    if (!map) return none;
    const taken = entries
      .filter((e) => e.status !== "PLANNED" && cellOf(map, e.slug))
      .sort((a, b) => a.gradeLevel - b.gradeLevel || a.slug.localeCompare(b.slug));
    let found: SubjectPref | null = null;
    for (let i = 1; i < taken.length; i++) {
      const a = taken[i - 1];
      const b = taken[i];
      if (b.gradeLevel <= a.gradeLevel) continue;
      const from = cellOf(map, a.slug)!;
      const moves = map.moves.filter((m) => m.from === from.id);
      const reach = moves.flatMap((m) => {
        const cell = map.cells.find((c) => c.id === m.to);
        if (!cell) return [];
        const same = cell.slugs.some((s) => levels[s] === a.level);
        return cell.slugs.map((slug) => ({ slug, kind: moveKind(m.kind, levels[slug] ?? "CP", a.level, same) }));
      });
      const took = reach.find((r) => r.slug === b.slug);
      if (!took) continue;
      if (took.kind === "up") found = { pref: "PUSH", inferred: true, reason: `You moved up to ${b.name}.` };
      else if (took.kind === "down") found = { pref: "LIGHTER", inferred: true, reason: `You moved to ${b.name}, a lighter level.` };
      else {
        // Staying only says something when moving up was open to them at the time.
        const before = real.filter((r) => r.gradeLevel < b.gradeLevel);
        const could = reach.filter((r) => r.kind === "up").map((r) => bySlug.get(r.slug)).find((c) => c && ok(judge(c, b.gradeLevel, before).status));
        if (could) found = { pref: "KEEP", inferred: true, reason: `You stayed at your level when you could have moved up to ${could.name}.` };
      }
    }
    return found ?? none;
  }

  const years = Object.fromEntries(GRADES.map((g) => {
    const time = timeFor(prefs, g);
    const load = entries.filter((e) => e.gradeLevel === g).reduce((n, e) => n + weightOf(workload, e), 0);
    const budget = workload.budgets[time];
    return [g, { future: g > now, time, load, budget, heavy: g >= now && load > budget }];
  })) as Record<Grade, YearLoad>;

  /** Running totals per year as picks are marked: workload in tenths and credits in tenths. */
  const load = Object.fromEntries(GRADES.map((g) => [g, years[g].load])) as Record<Grade, number>;
  const credits = Object.fromEntries(GRADES.map((g) => [g, entries.filter((e) => e.gradeLevel === g).reduce((n, e) => n + toTenths(e.credits), 0)])) as Record<Grade, number>;
  /** The marked pick per subject and year. A two subject class is recorded under both. */
  const picked: Record<Core, Partial<Record<Grade, string>>> = { english: {}, math: {}, science: {}, social: {}, language: {} };
  const suggested = new Set<string>();
  const suggestions: Suggestion[] = [];
  let starterPlan: StarterPlan | null | undefined;

  function starter(): StarterPlan | null {
    if (starterPlan !== undefined) return starterPlan;
    if (!input.starter) return (starterPlan = null);
    const list: StarterCourse[] = courses.map((c) => ({
      id: c.id, slug: c.slug, name: c.name, level: c.level, credits: c.credits, gradesOffered: c.gradesOffered, interests: c.interests,
      kinds: c.tags.map((t) => t.kind), hasPrereq: !!c.prereqText, plannable: true,
    }));
    return (starterPlan = buildStarterPlan(list, input.starter));
  }

  function anchorFor(subject: Core, map: PathMap, g: Grade): Anchor | null {
    const mine = entries.filter((e) => e.gradeLevel < g && cellOf(map, e.slug)).sort((a, b) => b.gradeLevel - a.gradeLevel || (LEVEL_RANK[b.level] ?? 0) - (LEVEL_RANK[a.level] ?? 0))[0];
    const standGrade = GRADES.filter((x) => x < g && picked[subject][x]).pop();
    if (standGrade && (!mine || standGrade > mine.gradeLevel)) {
      const slug = picked[subject][standGrade]!;
      const cell = cellOf(map, slug);
      if (cell) return { slug, cell, name: names[slug] ?? slug, level: levels[slug] ?? null, grade: standGrade, standIn: true };
    }
    if (mine) return { slug: mine.slug, cell: cellOf(map, mine.slug)!, name: mine.name, level: mine.level, grade: mine.gradeLevel, standIn: false };
    // The math charts begin with the 8th grade class, so 9th grade can follow from it.
    const first = map.cells.find((c) => c.id === "start");
    if (subject === "math" && g === 9 && first && start) return { slug: null, cell: first, name: `${START_LABEL[start]} in 8th grade`, level: null, grade: 8, standIn: false };
    return null;
  }

  function candidatesFrom(anchor: Anchor, map: PathMap, g: Grade): Candidate[] {
    const out: Candidate[] = [];
    for (const m of map.moves.filter((x) => x.from === anchor.cell.id)) {
      const cell = map.cells.find((c) => c.id === m.to);
      if (!cell) continue;
      const same = cell.slugs.some((s) => levels[s] === anchor.level);
      for (const slug of cell.slugs) {
        const course = bySlug.get(slug);
        if (!course || onBoard.has(slug) || !course.gradesOffered.includes(g) || out.some((c) => c.course.slug === slug)) continue;
        const kind = moveKind(m.kind, course.level, anchor.level, same);
        const base = anchor.slug === null ? `Follows ${anchor.name}`
          : `${kind === "stay" ? "Next after" : kind === "up" ? "A step up from" : "A lighter level after"} ${anchor.name}${anchor.standIn ? `, if you take it in ${ord(anchor.grade)}` : ""}`;
        out.push({ course, kind, result: judge(course, g), weight: weightOf(workload, course), base });
      }
    }
    return out;
  }

  /** 9th grade for a student with no history in the subject: the onboarding starter plan's pick, and its higher option. */
  function starterCandidates(subject: Core, g: Grade): Candidate[] {
    const kind = STARTER_KIND[subject];
    const plan = g === 9 && kind ? starter() : null;
    if (!plan) return [];
    const has = (slug: string) => bySlug.get(slug)?.tags.some((t) => t.kind === kind) ?? false;
    const make = (slug: string, k: Candidate["kind"], base: string): Candidate[] => {
      const course = bySlug.get(slug);
      return course && !onBoard.has(slug) ? [{ course, kind: k, result: judge(course, g), weight: weightOf(workload, course), base }] : [];
    };
    return [
      ...plan.picks.filter((p) => p.role === "required" && has(p.slug)).flatMap((p) => make(p.slug, "stay", "A usual 9th grade start")),
      ...plan.stretch.filter((p) => has(p.slug)).flatMap((p) => make(p.slug, "up", "A higher level start, from the grades you reported")),
    ];
  }

  function core(subject: Core, g: Grade) {
    const map = maps[subject];
    if (!map) return;
    const row = ROW_OF_CORE[subject];
    // Already has a class this year: on the Board in this row, a two subject class, or a pick from another subject.
    if (picked[subject][g] || entries.some((e) => e.gradeLevel === g && (rowFor(e.tags, e.department) === row || cellOf(map, e.slug)))) return;

    const anchor = anchorFor(subject, map, g);
    const all = (anchor ? candidatesFrom(anchor, map, g) : starterCandidates(subject, g)).filter((c) => c.result.status !== "NOT_ELIGIBLE_LOCKED");
    if (!anchor && all.length === 0) {
      const ran = entries.some((e) => cellOf(map, e.slug)) || GRADES.some((x) => picked[subject][x]);
      if (!ran) blocked[subject] ??= "history";
      return;
    }
    if (all.length === 0) return;

    const { pref, reason: prefReason } = subjectPrefs[subject];
    // A two subject class is an option, never the automatic pick, unless nothing else is there.
    const pool = all.some((c) => !DUAL.has(c.course.slug)) ? all.filter((c) => !DUAL.has(c.course.slug)) : all;
    const of = (k: Candidate["kind"]) => pool.filter((c) => c.kind === k);
    const [stay, up, down] = [of("stay"), of("up"), of("down")];
    let kind: Candidate["kind"];
    let why = "";
    if (pref === "PUSH" && up.length > 0) { kind = "up"; why = prefReason; }
    else if (pref === "LIGHTER" && (down.length > 0 || stay.length > 0)) { kind = down.length > 0 ? "down" : "stay"; why = prefReason; }
    else if (stay.length > 0 && stay.every((c) => !ok(c.result.status)) && down.some((c) => ok(c.result.status))) { kind = "down"; why = stay[0].result.summary; }
    else kind = stay.length > 0 ? "stay" : down.length > 0 ? "down" : "up";

    // Inside one option: a class the rules allow first, then the lighter one (the heavier when pushing), then interests.
    const heavyFirst = pref === "PUSH";
    const rank = (list: Candidate[]) => [...list].sort((a, b) =>
      Number(!ok(a.result.status)) - Number(!ok(b.result.status))
      || (heavyFirst ? b.weight - a.weight : a.weight - b.weight)
      || overlap(b.course) - overlap(a.course));
    let mark = rank(of(kind))[0];

    // Free time changes which option is marked, never which options exist.
    const { time, budget } = years[g];
    if (load[g] + mark.weight > budget) {
      const lighter = pool.filter((c) => c.weight < mark.weight).sort((a, b) => b.weight - a.weight || Number(!ok(a.result.status)) - Number(!ok(b.result.status)));
      const fits = lighter.find((c) => load[g] + c.weight <= budget) ?? lighter[lighter.length - 1];
      if (fits) { mark = fits; why = `Lighter because you have ${TIME_WORDS[time]} free time in ${ord(g)}.`; }
    }

    load[g] += mark.weight;
    credits[g] += toTenths(mark.course.credits);
    for (const s of CORE) if (s === subject || (maps[s] && cellOf(maps[s]!, mark.course.slug))) picked[s][g] = mark.course.slug;
    standIns.push({ key: `rec-${subject}-${g}`, slug: mark.course.slug, name: mark.course.name, gradeLevel: g, status: "PLANNED", grade: null, rules: mark.course.rules, prereqText: mark.course.prereqText, approvedAppeal: false });

    const order: Candidate["kind"][] = ["stay", "up", "down"];
    for (const c of [mark, ...order.flatMap((k) => rank(all.filter((x) => x.kind === k))).filter((x) => x !== mark)]) {
      const marked = c === mark;
      const deps = plannedDeps(c.result, names);
      const detail = [
        marked ? why : "",
        c.result.status === "NOT_ELIGIBLE_APPEALABLE" ? `The rules say no for now, so this would need a placement review. ${c.result.summary}` : c.result.status === "ELIGIBLE_WITH_WARNING" ? c.result.summary : "",
        deps.length > 0 ? `Depends on your grade in ${deps.join(" and ")}.` : "",
        c.result.notes.length > 0 ? `The school also decides: ${c.result.notes.join(" ")}` : "",
        DUAL.has(c.course.slug) ? "One class that covers both English and social studies." : "",
        `${LEVEL_WORD[c.course.level] ?? c.course.level} level. A suggestion, not a placement.`,
      ].filter(Boolean).join(" ");
      suggested.add(c.course.slug);
      suggestions.push({
        grade: g, row, kind: c.kind, courseId: c.course.id, slug: c.course.slug, name: c.course.name, credits: c.course.credits, marked,
        status: c.result.status, label: STATUS_LABEL[c.result.status], reason: c.base, detail, weight: c.weight,
      });
    }
  }

  /**
   * 9th grade already holds the usual start (the starter plan's pick, still only planned) and the grade the student
   * reported opens a higher level: that level is offered as a swap. It is an option, so it is never marked.
   */
  function starterSwap(subject: Core) {
    const kind = subject === "math" ? "MATH" : STARTER_KIND[subject];
    const plan = kind && kind !== "WORLD_LANG" ? starter() : null;
    if (!plan) return;
    const has = (slug: string) => bySlug.get(slug)?.tags.some((t) => t.kind === kind) ?? false;
    const base = plan.picks.find((p) => p.role === "required" && has(p.slug));
    const entry = base && entries.find((e) => e.gradeLevel === 9 && e.status === "PLANNED" && e.slug === base.slug);
    if (!entry) return;
    for (const p of plan.stretch.filter((x) => has(x.slug))) {
      const course = bySlug.get(p.slug);
      if (!course || onBoard.has(course.slug) || suggested.has(course.slug)) continue;
      const result = judge(course, 9, [...real, ...standIns].filter((t) => t.key !== entry.id));
      if (result.status === "NOT_ELIGIBLE_LOCKED") continue;
      suggested.add(course.slug);
      suggestions.push({
        grade: 9, row: ROW_OF_CORE[subject], kind: "up", courseId: course.id, slug: course.slug, name: course.name, credits: course.credits, marked: false,
        status: result.status, label: STATUS_LABEL[result.status], reason: `A higher level than ${entry.name}, from the grade you reported`,
        detail: [
          `Swapping takes ${entry.name} off your board and puts this in its place.`,
          result.status === "NOT_ELIGIBLE_APPEALABLE" ? `The rules say no for now, so this would need a placement review. ${result.summary}` : result.status === "ELIGIBLE_WITH_WARNING" ? result.summary : "",
          result.notes.length > 0 ? `The school also decides: ${result.notes.join(" ")}` : "",
          `${LEVEL_WORD[course.level] ?? course.level} level. A suggestion, not a placement.`,
        ].filter(Boolean).join(" "),
        weight: weightOf(workload, course), replaces: entry.id,
      });
    }
  }

  const owned = coreSlugs();
  function electives(g: Grade, wanted: RecCourse[]) {
    const free = (c: RecCourse) => !onBoard.has(c.slug) && !suggested.has(c.slug) && c.gradesOffered.includes(g);
    const fits = (c: RecCourse) => credits[g] + toTenths(c.credits) <= cap;
    const push = (c: RecCourse, row: RowKey, result: EvalResult, source: NonNullable<Suggestion["source"]>, marked: boolean, reason: string) => {
      suggested.add(c.slug);
      if (marked) { credits[g] += toTenths(c.credits); load[g] += weightOf(workload, c); }
      const deps = plannedDeps(result, names);
      suggestions.push({
        grade: g, row, kind: "elective", courseId: c.id, slug: c.slug, name: c.name, credits: c.credits, marked, status: result.status, label: STATUS_LABEL[result.status], reason,
        detail: [
          result.status === "NOT_ELIGIBLE_APPEALABLE" ? `The rules say no for now, so this would need a placement review. ${result.summary}` : result.status === "ELIGIBLE_WITH_WARNING" ? result.summary : "",
          deps.length > 0 ? `Depends on your grade in ${deps.join(" and ")}.` : "",
          result.notes.length > 0 ? `The school also decides: ${result.notes.join(" ")}` : "",
          "A suggestion, not a placement.",
        ].filter(Boolean).join(" "),
        weight: weightOf(workload, c), source,
      });
    };
    const rowOf = (c: RecCourse) => rowFor(c.tags as CourseTag[], c.department);

    // 1. Electives the student asked for, in the first year ahead that takes them.
    for (const c of wanted) {
      if (!free(c) || !fits(c)) continue;
      const result = judge(c, g);
      if (result.status === "NOT_ELIGIBLE_LOCKED") continue;
      push(c, rowOf(c), result, "wanted", true, "You said you want this");
    }

    // 2. Requirement spots the Board shows for this year, outside the core subjects.
    for (const spot of input.spots.filter((s) => s.gradeLevel === g && SPOT_ROWS.has(s.row))) {
      // A wanted class may already cover the spot.
      if (suggestions.some((s) => s.grade === g && s.marked && s.kind === "elective" && bySlug.get(s.slug)?.tags.some((t) => t.kind === spot.kind))) continue;
      const best = courses
        .filter((c) => free(c) && !owned.has(c.slug) && c.tags.some((t) => t.kind === spot.kind) && fits(c))
        .map((c) => ({ c, result: judge(c, g) }))
        .filter((x) => ok(x.result.status))
        .sort((a, b) => overlap(b.c) - overlap(a.c) || a.c.gradesOffered.length - b.c.gradesOffered.length || weightOf(workload, a.c) - weightOf(workload, b.c) || a.c.name.localeCompare(b.c.name))[0];
      if (best) push(best.c, spot.row, best.result, "spot", true, overlap(best.c) > 0 ? "Covers this requirement and matches an interest" : "Covers this requirement");
    }

    // 3. Interest matches, until the year is full. A few more are listed as ideas.
    const matches = courses
      .filter((c) => free(c) && !owned.has(c.slug) && overlap(c) > 0)
      .sort((a, b) => overlap(b) - overlap(a) || a.name.localeCompare(b.name));
    let ideas = 0;
    for (const c of matches) {
      const room = credits[g] < FILL_TARGET && fits(c);
      if (!room && ideas >= MORE_IDEAS) break;
      const result = judge(c, g);
      if (!ok(result.status)) continue;
      if (!room) ideas++;
      push(c, rowOf(c), result, "interest", room, "Matches an interest you picked");
    }
  }

  const wantedLeft = prefs.wanted.map((s) => bySlug.get(s)).filter((c): c is RecCourse => !!c && !onBoard.has(c.slug));
  for (const g of GRADES) {
    if (g <= now) continue;
    for (const subject of CORE) {
      core(subject, g);
      if (g === 9) starterSwap(subject);
    }
    electives(g, wantedLeft);
  }

  const ahead = GRADES.filter((g) => g > now);
  const unplaced = wantedLeft.filter((c) => !suggested.has(c.slug)).map((c) => {
    const offered = ahead.filter((g) => c.gradesOffered.includes(g));
    const reason = ahead.length === 0 ? "There is no year left to plan."
      : offered.length === 0 ? "It is not offered in the years you have left."
        : offered.every((g) => judge(c, g).status === "NOT_ELIGIBLE_LOCKED") ? judge(c, offered[offered.length - 1]).summary
          : "Those years are already full.";
    return { slug: c.slug, name: c.name, reason };
  });

  return { suggestions, prefs: subjectPrefs, years, blocked, unplaced };
}

/** The marked picks for one year, in Board order: what "Fill this year" adds. */
export const picksFor = (rec: Recommendation, grade: number): Suggestion[] => rec.suggestions.filter((s) => s.grade === grade && s.marked);
