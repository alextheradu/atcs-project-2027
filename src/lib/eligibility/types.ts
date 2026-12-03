import type { Grade } from "./grades";

/**
 * The student's 8th grade math class. Geometry means Algebra I came even earlier. The Program of Studies
 * has no chart for that start, so the engine never guesses there: it hands the question to a person.
 */
export type EighthMath = "ALGEBRA_I" | "PRE_ALGEBRA" | "GEOMETRY" | "UNSURE";

/** A prerequisite rule tree. Stored as JSON in `Course.rules`. */

interface LeafBase {
  /**
   * Whether a student who does not meet this leaf can appeal. Left out means the engine decides:
   * a grade that is too low is appealable, a course that was skipped entirely is locked.
   */
  appealable?: boolean;
  /** The PDF only suggests this ("Suggested Co-requisite"). An unmet leaf warns, it does not fail. */
  advisory?: boolean;
  /** Plain language note shown with the leaf. */
  note?: string;
}

export interface AllRule {
  type: "all";
  rules: Rule[];
}
export interface AnyRule {
  type: "any";
  rules: Rule[];
}
/** Any one of `courses` was completed (a failing grade does not count). */
export interface CompletedRule extends LeafBase {
  type: "completed";
  courses: string[];
}
/** Any one of `courses` was completed with at least `grade`. */
export interface MinGradeRule extends LeafBase {
  type: "minGrade";
  courses: string[];
  grade: Grade;
  /** The PDF says "initial test/quiz average". We only have final grades, so it is an estimate. */
  basis: "initialAverage" | "final";
}
export interface GradeLevelRule extends LeafBase {
  type: "gradeLevel";
  in: number[];
}
/** Any one of `courses` satisfies the specified timing. */
export interface CoreqRule extends LeafBase {
  type: "coreq";
  courses: string[];
  /** Omitted on older rules, which allow the companion in the same year or earlier. */
  timing?: "sameYear" | "sameOrEarlier";
}
/** The student's own 8th grade math, from their profile. */
export interface PriorCourseworkRule extends LeafBase {
  type: "priorCoursework";
  field: "eighthMath";
  /** Leave out to accept any 8th grade math. */
  value?: "ALGEBRA_I" | "PRE_ALGEBRA";
  /** Minimum grade in that 8th grade course. */
  minGrade?: Grade;
}
/** Cannot be checked here (placement exam, audition, recommendation). Never passes or fails. */
export interface ManualRule extends LeafBase {
  type: "manual";
  label: string;
}

export type LeafRule = CompletedRule | MinGradeRule | GradeLevelRule | CoreqRule | PriorCourseworkRule | ManualRule;
export type Rule = AllRule | AnyRule | LeafRule;

export type Eligibility =
  | "ELIGIBLE"
  | "ELIGIBLE_WITH_WARNING"
  | "NOT_ELIGIBLE_APPEALABLE"
  | "NOT_ELIGIBLE_LOCKED";

export type EntryState = "PLANNED" | "IN_PROGRESS" | "COMPLETED";

/** A course the student took or plans, by slug. */
export interface TakenCourse {
  slug: string;
  status: EntryState;
  grade?: Grade | null;
  gradeLevel: number;
}

export interface EvalContext {
  /** The grade the target course would be taken in. */
  gradeLevel: number;
  /** Everything else on the plan, plus past courses. Do not include the target itself. */
  taken: TakenCourse[];
  prior?: { eighthMath?: EighthMath | null; eighthMathGrade?: Grade | null };
  /**
   * The target is taken over the summer after `gradeLevel`. Classes from that same school year are then already
   * behind it, and a class listed for the next grade is in reach.
   */
  summer?: boolean;
  /** The plan entry carries an approved appeal for this course. */
  approvedAppeal?: boolean;
  /** Course names by slug, for messages. A slug is shown when a name is missing. */
  names?: Record<string, string>;
}

/**
 * met: done. planned: covered by a class planned in an earlier year (counts as met, shown as a note).
 * pending: something to check (a Pass grade, a suggested co-requisite). missing: the student has not entered a grade or
 * their 8th grade math yet (information to add, never a warning). manual: a person decides (a note, never a warning).
 * unmet: not met.
 */
export type LeafState = "met" | "planned" | "pending" | "missing" | "manual" | "unmet";

export interface LeafResult {
  rule: LeafRule;
  state: LeafState;
  /** Only meaningful when `state` is `unmet`. */
  appealable: boolean;
  /** One plain sentence for the student. */
  message: string;
}

/** `manual` ranks between met and pending: the student can take the course once a person signs off. */
export type NodeState = "met" | "manual" | "pending" | "unmetAppealable" | "unmetLocked";

export type NodeResult =
  | { kind: "leaf"; state: NodeState; leaf: LeafResult }
  | { kind: "all" | "any"; state: NodeState; children: NodeResult[] };

export interface EvalResult {
  status: Eligibility;
  tree: NodeResult | null;
  /** Every leaf in rule order, for lists. */
  leaves: LeafResult[];
  /** Leaves that stand between the student and the course. */
  unmet: LeafResult[];
  viaAppeal: boolean;
  /** One sentence for the badge tooltip or the plan warning. */
  summary: string;
  /** What a person still decides (teacher recommendation, placement exam), on the path that explains the result. */
  notes: string[];
  /** Information the student can add to get a real answer (a grade, 8th grade math). Never a warning. */
  missing: string[];
  /** The student already took or is taking the course, so nothing was checked. */
  taken?: boolean;
}
