/**
 * The Board: one row per requirement area, one column per grade. Pure, shared by client and server.
 * Spots come only from the graduation summary (src/lib/requirements); this module adds no rules.
 * Where a spot sits is a display hint, not a requirement.
 */
import { formatCredits, fromTenths, toTenths } from "@/lib/credits";
import type { CourseTag, GraduationSummary, RequirementKind } from "@/lib/requirements";

export type RowKey = "english" | "math" | "science" | "social" | "language" | "pe" | "arts" | "life" | "finlit" | "elective";
export type Grade = 9 | 10 | 11 | 12;
export const GRADES: Grade[] = [9, 10, 11, 12];

export interface BoardEntry { id: string; name: string; gradeLevel: number; tags: CourseTag[]; department?: string }
export interface Spot {
  row: RowKey; kind: RequirementKind; gradeLevel: Grade; credits: number; label: string;
  /** The spot sits in a year the student already finished, so it asks what they took, not what to pick. */
  past?: boolean;
}
export interface BoardCell { entryIds: string[]; spots: Spot[] }
export interface BoardRow { key: RowKey; label: string; status: string; cells: Record<Grade, BoardCell> }

export const ROWS: { key: RowKey; label: string; kinds: RequirementKind[] }[] = [
  { key: "english", label: "English", kinds: ["ENGLISH"] },
  { key: "math", label: "Math", kinds: ["MATH"] },
  { key: "science", label: "Science", kinds: ["SCI_BIO", "SCI_CHEM", "SCI_PHYS"] },
  { key: "social", label: "Social studies", kinds: ["SOCIAL_STUDIES"] },
  { key: "language", label: "World language", kinds: ["WORLD_LANG"] },
  { key: "pe", label: "PE and Health", kinds: ["PE_HEALTH"] },
  { key: "arts", label: "Arts", kinds: ["ARTS"] },
  { key: "life", label: "Life and careers", kinds: ["LIFE_CAREERS"] },
  { key: "finlit", label: "Financial literacy", kinds: ["FIN_LIT"] },
  { key: "elective", label: "Electives", kinds: [] },
];

const ROW_OF = new Map<RequirementKind, RowKey>(ROWS.flatMap((r) => r.kinds.map((k) => [k, r.key] as const)));
const ROW_INDEX = new Map<RowKey, number>(ROWS.map((r, i) => [r.key, i]));

/**
 * Where a class with no requirement tag sits: with its subject, so a fourth science or an extra history
 * shows beside the required ones. Display only. It never counts toward the requirement.
 * A department left out (Computer Science, Business) stays in Electives.
 */
const ROW_OF_DEPARTMENT: Record<string, RowKey> = {
  ENGLISH: "english", MATH: "math", SCIENCE: "science", SOCIAL_STUDIES: "social", WORLD_LANGUAGE: "language",
};

/** What a spot asks for, in words a student uses. Fixed here so a long rule label never ends up on a tile. */
export const KIND_NOUN: Record<RequirementKind, string> = {
  ENGLISH: "English", MATH: "math", SCI_BIO: "biology", SCI_CHEM: "chemistry", SCI_PHYS: "physics",
  SOCIAL_STUDIES: "social studies", WORLD_LANG: "language", PE_HEALTH: "PE and health", ARTS: "arts",
  LIFE_CAREERS: "life and careers", FIN_LIT: "financial literacy",
};
const spotLabel = (kind: RequirementKind, past = false) =>
  past ? `Add the ${KIND_NOUN[kind]} class you took` : `Pick ${/^[aeiou]/i.test(KIND_NOUN[kind]) ? "an" : "a"} ${KIND_NOUN[kind]} class`;

/** One typical class: a half-year for Financial Literacy, a full year for everything else. In tenths. */
const spotSize = (kind: RequirementKind) => (kind === "FIN_LIT" ? 25 : 50);

/** The row a class sits in: its biggest requirement tag, ties broken by row order. No tags means its department's row, or Electives. */
export function rowFor(tags: CourseTag[], department?: string): RowKey {
  let best: { row: RowKey; credits: number; index: number } | null = null;
  for (const t of tags) {
    const row = ROW_OF.get(t.kind);
    if (!row) continue;
    const credits = toTenths(t.credits);
    const index = ROW_INDEX.get(row) as number;
    if (!best || credits > best.credits || (credits === best.credits && index < best.index)) best = { row, credits, index };
  }
  return best?.row ?? (department ? ROW_OF_DEPARTMENT[department] : undefined) ?? "elective";
}

const toGrade = (g: number): Grade => Math.min(12, Math.max(9, g)) as Grade;

/** Years before the current grade with nothing on the Board at all: the student has not entered them yet. */
export function emptyPastGrades(entries: { gradeLevel: number }[], currentGrade: number | null): Grade[] {
  const start = toGrade(currentGrade ?? 9);
  const used = new Set(entries.map((e) => toGrade(e.gradeLevel)));
  return GRADES.filter((g) => g < start && !used.has(g));
}

/**
 * Where each missing class goes. Years still ahead come first. What does not fit there goes to finished years
 * with no class in that subject's row (the student took something then and has not added it), nearest year
 * first. Anything left stacks in 12th grade.
 */
export function spotsFor(summary: GraduationSummary, entries: BoardEntry[], currentGrade: number | null): Spot[] {
  const start = toGrade(currentGrade ?? 9);
  const missing = new Map(summary.kinds.map((k) => [k.kind, toTenths(k.missing)]));
  const spots: Spot[] = [];
  for (const row of ROWS) {
    const filled = new Set(entries.filter((e) => rowFor(e.tags, e.department) === row.key).map((e) => e.gradeLevel));
    const ahead = GRADES.filter((g) => g >= start && !filled.has(g));
    const emptyPast = GRADES.filter((g) => g < start && !filled.has(g));
    const sizes: { kind: RequirementKind; credits: number }[] = [];
    for (const kind of row.kinds) {
      let left = missing.get(kind) ?? 0;
      const size = spotSize(kind);
      while (left > 0) {
        const credits = Math.min(size, left);
        sizes.push({ kind, credits });
        left -= credits;
      }
    }
    const extra = Math.max(0, sizes.length - ahead.length);
    const open = [...(extra > 0 ? emptyPast.slice(-extra) : []), ...ahead];
    sizes.forEach(({ kind, credits }, i) => {
      const gradeLevel = open[i] ?? 12;
      const past = gradeLevel < start;
      spots.push({ row: row.key, kind, gradeLevel, credits: fromTenths(credits), label: spotLabel(kind, past), ...(past ? { past } : {}) });
    });
  }
  return spots;
}

export function buildBoard(entries: BoardEntry[], summary: GraduationSummary, currentGrade: number | null): BoardRow[] {
  const spots = spotsFor(summary, entries, currentGrade);
  const met = new Map(summary.kinds.map((k) => [k.kind, k.met]));
  const unconfirmed = new Set(summary.kinds.filter((k) => k.provisional > 0).map((k) => k.kind));
  return ROWS.map((row) => {
    const cells = Object.fromEntries(GRADES.map((g) => [g, { entryIds: [], spots: [] } as BoardCell])) as Record<Grade, BoardCell>;
    for (const e of entries) if (rowFor(e.tags, e.department) === row.key) cells[toGrade(e.gradeLevel)].entryIds.push(e.id);
    const mine = spots.filter((s) => s.row === row.key);
    for (const s of mine) cells[s.gradeLevel].spots.push(s);
    // "Covered" means the plan meets the requirement once its planned classes are finished, not that they are done.
    const status =
      row.kinds.length === 0 ? "Any class counts"
        : mine.length > 0 ? `${mine.length} ${mine.length === 1 ? "class" : "classes"} to add`
          : row.kinds.every((k) => met.get(k) ?? true) ? (row.kinds.some((k) => unconfirmed.has(k)) ? "Covered, not confirmed" : "Covered") : "";
    return { key: row.key, label: row.label, status, cells };
  });
}

/** The one line at the top of the Board. */
export function statusSentence(summary: GraduationSummary, spotCount: number, toCheck = 0): string {
  const head = `${formatCredits(summary.total)} of ${formatCredits(summary.totalRequired)} credits.`;
  // Most of it is usually still planned, so the sentence says the plan covers it, never that the student is done.
  const check = toCheck > 0 ? ` ${toCheck} ${toCheck === 1 ? "thing" : "things"} to check below.` : "";
  if (summary.complete) return `${head} Your plan covers every graduation requirement.${check}`;
  if (spotCount > 0) return `${head} ${spotCount} empty ${spotCount === 1 ? "spot" : "spots"} left to graduate.`;
  return `${head} Add ${formatCredits(summary.missing)} more credits of any classes to graduate.`;
}

/** Status line on a Board tile. Letter grades stay hidden until explicitly shown. */
export function tileStatusText(status: string, gradeText: string | null, showGrades = false): string | null {
  if (status === "COMPLETED") return showGrades && gradeText ? `Done, ${gradeText}` : "Done";
  if (status === "IN_PROGRESS") return "Taking now";
  return null;
}
