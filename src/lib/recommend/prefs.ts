/**
 * What a student told the planner about how they want to plan, and the workload numbers an admin can edit.
 * Pure. Bad stored data falls back to the defaults, like `parseGuidance`.
 */
import { z } from "zod";

export const CORE = ["english", "math", "science", "social", "language"] as const;
export type Core = (typeof CORE)[number];
export const CORE_LABEL: Record<Core, string> = {
  english: "English", math: "Math", science: "Science", social: "Social studies", language: "World language",
};

export const TIMES = ["LOTS", "SOME", "LITTLE"] as const;
export type Time = (typeof TIMES)[number];
export const TIME_LABEL: Record<Time, string> = { LOTS: "Lots of free time", SOME: "Some free time", LITTLE: "Not much free time" };
export const TIME_WORDS: Record<Time, string> = { LOTS: "lots of", SOME: "some", LITTLE: "not much" };

export const PUSHES = ["KEEP", "PUSH", "LIGHTER"] as const;
export type Push = (typeof PUSHES)[number];
export const PUSH_LABEL: Record<Push, string> = { KEEP: "Keep my level", PUSH: "Push me", LIGHTER: "Lighter" };

export const MAX_WANTED = 12;
const time = z.enum(TIMES).optional();
const push = z.enum(PUSHES).optional();
const slug = z.string().regex(/^[a-z0-9-]{1,120}$/);

export const planPrefsSchema = z.object({
  /** Free time per grade. Missing means SOME. */
  time: z.object({ "9": time, "10": time, "11": time, "12": time }).default({}),
  /** Level preference per subject. Missing means "decide from my past choices". */
  push: z.object({ english: push, math: push, science: push, social: push, language: push }).default({}),
  /** Electives the student wants, by course slug. */
  wanted: z.array(slug).max(MAX_WANTED).default([]),
});
export type PlanPrefs = z.infer<typeof planPrefsSchema>;

/** A student may list a failed or Pass class from before high school, the same as `savePriorMath` allows. */
const letter = z.enum(["A_PLUS", "A", "A_MINUS", "B_PLUS", "B", "B_MINUS", "C_PLUS", "C", "C_MINUS", "D_PLUS", "D", "F", "PASS"]);
/** An empty choice ("Not sure yet") stores no grade. */
const optGrade = z.union([letter, z.literal(""), z.null()]).optional().transform((v) => (v ? v : null));
export const STUDIED_LANGUAGES = ["chinese", "french", "italian", "spanish"] as const;

/**
 * The answers from onboarding, so they can be changed later from the Board: what the student wants to study,
 * their 8th grade math, the grades they reported and the language they started. Sent whole: a field left out is cleared.
 */
export const aboutSchema = z.object({
  intendedMajor: z.string().trim().max(120).default(""),
  eighthMath: z.union([z.enum(["ALGEBRA_I", "PRE_ALGEBRA", "GEOMETRY", "UNSURE"]), z.literal(""), z.null()]).optional().transform((v) => (v ? v : null)),
  eighthMathGrade: optGrade,
  scienceGrade: optGrade,
  englishGrade: optGrade,
  historyGrade: optGrade,
  languageStudied: z.enum([...STUDIED_LANGUAGES, "none"]).default("none"),
  languageLevel: z.number().int().min(1).max(5).nullable().optional(),
});
export type About = z.infer<typeof aboutSchema>;
/** What the form holds: every field a plain string or number, empty when nothing is chosen. */
export interface AboutForm {
  intendedMajor: string; eighthMath: string; eighthMathGrade: string; scienceGrade: string; englishGrade: string; historyGrade: string;
  languageStudied: string; languageLevel: number;
}

export const DEFAULT_PREFS: PlanPrefs = { time: {}, push: {}, wanted: [] };

export const parsePlanPrefs = (v: unknown): PlanPrefs => {
  const r = planPrefsSchema.safeParse(v ?? {});
  return r.success ? r.data : DEFAULT_PREFS;
};

export const timeFor = (prefs: PlanPrefs, grade: number): Time => prefs.time[String(grade) as "9"] ?? "SOME";

const weight = z.number().int().min(0).max(100);
export const WORKLOAD_LEVELS = ["CP", "ENHANCED", "HONORS", "AP"] as const;
export type WorkloadLevel = (typeof WORKLOAD_LEVELS)[number];

export const workloadSchema = z.object({
  /** How heavy one class at each level is, in tenths. An estimate. */
  levels: z.object({ CP: weight, ENHANCED: weight, HONORS: weight, AP: weight }),
  /** A class that is heavier or lighter than its level, by slug. */
  overrides: z.record(slug, weight).refine((o) => Object.keys(o).length <= 60, "Up to 60 classes."),
  /** The most weight a year's suggestions aim for, per free time answer. */
  budgets: z.object({ LOTS: z.number().int().min(0).max(1000), SOME: z.number().int().min(0).max(1000), LITTLE: z.number().int().min(0).max(1000) }),
});
export type Workload = z.infer<typeof workloadSchema>;

export const WORKLOAD_KEY = "workload";

/**
 * Starting numbers, not from the Program of Studies: an Honors class counts 1.0, AP 1.5, Enhanced 0.5.
 * "Some free time" aims for about four Honors classes in a year. Shown as an estimate wherever used.
 */
export const DEFAULT_WORKLOAD: Workload = {
  levels: { CP: 0, ENHANCED: 5, HONORS: 10, AP: 15 },
  overrides: { "ap-calculus-bc": 20 },
  budgets: { LOTS: 60, SOME: 40, LITTLE: 20 },
};

export const parseWorkload = (v: unknown): Workload => {
  const r = workloadSchema.safeParse(v);
  return r.success ? r.data : DEFAULT_WORKLOAD;
};

export const weightOf = (workload: Workload, course: { slug: string; level: string }): number =>
  workload.overrides[course.slug] ?? workload.levels[course.level as WorkloadLevel] ?? 0;
