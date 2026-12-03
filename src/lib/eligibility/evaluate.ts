/** Eligibility engine. Pure and shared by client and server. See docs/spec/06-eligibility-pathways.md. */
import { gradeAtLeast, gradeText, isPassing, type Grade } from "./grades";
import type {
  Eligibility,
  EvalContext,
  EvalResult,
  LeafResult,
  LeafRule,
  NodeResult,
  NodeState,
  Rule,
  TakenCourse,
} from "./types";

const RANK: Record<NodeState, number> = { met: 0, manual: 1, pending: 2, unmetAppealable: 3, unmetLocked: 4 };
const worst = (states: NodeState[]): NodeState => states.reduce((a, b) => (RANK[b] > RANK[a] ? b : a), "met");
const best = (states: NodeState[]): NodeState => states.reduce((a, b) => (RANK[b] < RANK[a] ? b : a));

type Standing = "done" | "failed" | "pending" | "late";

/** Where one entry stands relative to the course being checked. */
function standing(t: TakenCourse, ctx: EvalContext): Standing {
  if (t.status === "COMPLETED") return t.grade && !isPassing(t.grade) ? "failed" : "done";
  // A summer class comes after the whole school year it follows.
  const before = ctx.summer ? t.gradeLevel <= ctx.gradeLevel : t.gradeLevel < ctx.gradeLevel;
  return before ? "pending" : "late";
}

/** "an A", "an F", "a B+": the article that goes before a letter grade. */
export const an = (grade: string) => `${/^[AEFIO]/.test(grade) ? "an" : "a"} ${grade}`;

const nameOf = (ctx: EvalContext, slug: string) => ctx.names?.[slug] ?? slug;
const listNames = (ctx: EvalContext, slugs: string[]) => slugs.map((s) => nameOf(ctx, s)).join(" or ");

const result = (
  rule: LeafRule,
  state: LeafResult["state"],
  message: string,
  defaultAppealable: boolean,
): LeafResult => {
  // An advisory leaf ("Suggested Co-requisite") warns when unmet. It never fails.
  if (state === "unmet" && rule.advisory) {
    return { rule, state: "pending", appealable: true, message: `Suggested: ${message}` };
  }
  return { rule, state, appealable: rule.appealable ?? defaultAppealable, message };
};

/**
 * A finished course whose slug sits inside one of the required ones (Algebra II with Trigonometry vs its Enhanced or
 * Honors version). Students read the names as the same class, so the message says why it does not count.
 */
function nearMiss(ctx: EvalContext, required: string[]): TakenCourse | undefined {
  return ctx.taken.find((t) => t.status === "COMPLETED" && !required.includes(t.slug) && required.some((r) => r.includes(t.slug)));
}

function evalCompleted(rule: Extract<LeafRule, { type: "completed" }>, ctx: EvalContext): LeafResult {
  const hits = ctx.taken.filter((t) => rule.courses.includes(t.slug));
  const marks = hits.map((t) => ({ t, s: standing(t, ctx) }));
  const names = listNames(ctx, rule.courses);
  const done = marks.find((m) => m.s === "done");
  if (done) return result(rule, "met", `Completed ${nameOf(ctx, done.t.slug)}.`, true);
  const pend = marks.find((m) => m.s === "pending");
  if (pend) {
    return result(rule, "planned", `${nameOf(ctx, pend.t.slug)} is planned for grade ${pend.t.gradeLevel}.`, true);
  }
  const failed = marks.find((m) => m.s === "failed");
  if (failed) return result(rule, "unmet", `You did not pass ${nameOf(ctx, failed.t.slug)}.`, true);
  const late = marks.find((m) => m.s === "late");
  if (late) {
    return result(rule, "unmet", `${nameOf(ctx, late.t.slug)} is planned for grade ${late.t.gradeLevel}, after this course.`, false);
  }
  const near = nearMiss(ctx, rule.courses);
  if (near) return result(rule, "unmet", `You took ${nameOf(ctx, near.slug)}, but this needs ${names}.`, false);
  return result(rule, "unmet", `Needs ${names}.`, false);
}

function evalMinGrade(rule: Extract<LeafRule, { type: "minGrade" }>, ctx: EvalContext): LeafResult {
  const need = gradeText(rule.grade);
  const approx = rule.basis === "initialAverage" ? " The school looks at your first tests and quizzes, so your final grade is only an estimate." : "";
  const marks = ctx.taken
    .filter((t) => rule.courses.includes(t.slug))
    .map((t) => ({ t, s: standing(t, ctx) }));

  let lowest: { t: TakenCourse } | null = null;
  let noGrade: TakenCourse | null = null;
  let passOnly: TakenCourse | null = null;
  for (const { t, s } of marks) {
    if (s === "done" || s === "failed") {
      if (!t.grade) {
        noGrade = t;
        continue;
      }
      const ok = gradeAtLeast(t.grade, rule.grade);
      if (ok === true) return result(rule, "met", `${gradeText(t.grade)} in ${nameOf(ctx, t.slug)}.${approx}`, true);
      if (ok === null) passOnly = t;
      else if (!lowest || (gradeAtLeast(t.grade, lowest.t.grade as Grade) ?? false)) lowest = { t };
    }
  }
  const pend = marks.find((m) => m.s === "pending");
  if (pend) {
    return result(rule, "planned", `${nameOf(ctx, pend.t.slug)} is planned for grade ${pend.t.gradeLevel}. You will need ${an(need)} or higher in it.${approx}`, true);
  }
  if (noGrade) return result(rule, "missing", `Add your grade for ${nameOf(ctx, noGrade.slug)} to check this. It needs ${an(need)} or higher.${approx}`, true);
  if (passOnly) return result(rule, "pending", `${nameOf(ctx, passOnly.slug)} is recorded as Pass. It needs ${an(need)} or higher, so check with your supervisor.`, true);
  if (lowest) {
    return result(rule, "unmet", `You have ${an(gradeText(lowest.t.grade as Grade))} in ${nameOf(ctx, lowest.t.slug)}. This needs ${an(need)} or higher.${approx}`, true);
  }
  const late = marks.find((m) => m.s === "late");
  if (late) {
    return result(rule, "unmet", `${nameOf(ctx, late.t.slug)} is planned for grade ${late.t.gradeLevel}, after this course.`, false);
  }
  return result(rule, "unmet", `Needs ${an(need)} or higher in ${listNames(ctx, rule.courses)}.${approx}`, false);
}

function evalCoreq(rule: Extract<LeafRule, { type: "coreq" }>, ctx: EvalContext): LeafResult {
  const names = listNames(ctx, rule.courses);
  const hits = ctx.taken.filter((t) => rule.courses.includes(t.slug));
  if (rule.timing === "sameYear") {
    const sameYear = hits.filter((t) => t.gradeLevel === ctx.gradeLevel);
    const ok = sameYear.find((t) => t.status !== "COMPLETED" || !t.grade || isPassing(t.grade));
    if (ok) return result(rule, "met", `${nameOf(ctx, ok.slug)} is in the same school year.`, true);
    const failed = sameYear.find((t) => t.status === "COMPLETED" && t.grade && !isPassing(t.grade));
    if (failed) return result(rule, "unmet", `You did not pass ${nameOf(ctx, failed.slug)}. Check with your counselor about this co-requisite.`, true);
    return result(rule, "unmet", `Take ${names} in grade ${ctx.gradeLevel}, in the same school year as this course.`, true);
  }
  const ok = hits.find((t) => (t.status === "COMPLETED" ? !(t.grade && !isPassing(t.grade)) : t.gradeLevel <= ctx.gradeLevel));
  if (ok) {
    const together = ok.status !== "COMPLETED" && ok.gradeLevel === ctx.gradeLevel;
    return result(rule, "met", together ? `${nameOf(ctx, ok.slug)} is in the same year.` : `Completed ${nameOf(ctx, ok.slug)}.`, true);
  }
  const later = hits[0];
  if (later) {
    return result(rule, "unmet", `${nameOf(ctx, later.slug)} is planned for grade ${later.gradeLevel}. Take it in grade ${ctx.gradeLevel} or earlier.`, true);
  }
  const near = nearMiss(ctx, rule.courses);
  if (near) return result(rule, "unmet", `You took ${nameOf(ctx, near.slug)}, but this needs ${names} in grade ${ctx.gradeLevel} or earlier.`, true);
  return result(rule, "unmet", `Take ${names} in grade ${ctx.gradeLevel} too, or finish it first.`, true);
}

const EIGHTH: Record<string, string> = { ALGEBRA_I: "Algebra I", PRE_ALGEBRA: "Pre-Algebra", GEOMETRY: "Geometry" };

/**
 * High school classes a student who took Geometry in 8th grade has already covered in middle school.
 * The Program of Studies only charts the Algebra I and Pre-Algebra starts (p. 36), so a requirement on one
 * of these is never failed for that student. A person decides.
 */
const COVERED_BY_EIGHTH_GEOMETRY = new Set(["algebra-i", "algebra-i-enhanced", "geometry", "geometry-enhanced", "honors-geometry"]);
const EIGHTH_GEOMETRY_NOTE = "You took Geometry in 8th grade. The Program of Studies does not chart that path, so your math supervisor decides whether it counts here.";

function evalPrior(rule: Extract<LeafRule, { type: "priorCoursework" }>, ctx: EvalContext): LeafResult {
  const have = ctx.prior?.eighthMath;
  if (!have || have === "UNSURE") {
    return result(rule, "missing", "Add your 8th grade math to check this.", true);
  }
  if (have === "GEOMETRY" && rule.value === "ALGEBRA_I") {
    // Algebra I came before 8th grade Geometry. Its grade is not on file, so a grade check goes to a person.
    if (rule.minGrade) return { rule, state: "manual", appealable: true, message: EIGHTH_GEOMETRY_NOTE };
    return result(rule, "met", "Took Algebra I before 8th grade Geometry.", true);
  }
  if (rule.value && have !== rule.value) {
    // Your 8th grade course cannot change, so a mismatch reads as a skipped step, like a missing course.
    return result(rule, "unmet", `This needs 8th grade ${EIGHTH[rule.value]}. You took ${EIGHTH[have]}.`, false);
  }
  const label = `8th grade ${rule.value ? EIGHTH[rule.value] : have === "GEOMETRY" ? "Geometry" : "math"}`;
  if (rule.minGrade) {
    const g = ctx.prior?.eighthMathGrade;
    if (!g) return result(rule, "missing", `Add your ${label} grade to check this.`, true);
    const ok = gradeAtLeast(g, rule.minGrade);
    if (ok === null) return result(rule, "pending", `Your ${label} grade is recorded as Pass. Check with your supervisor.`, true);
    if (!ok) return result(rule, "unmet", `You have ${an(gradeText(g))} in ${label}. This needs ${an(gradeText(rule.minGrade))} or higher.`, true);
  }
  return result(rule, "met", `Took ${label}.`, true);
}

export function evaluateLeaf(rule: LeafRule, ctx: EvalContext): LeafResult {
  const leaf = evaluateOwn(rule, ctx);
  if (
    leaf.state === "unmet" && ctx.prior?.eighthMath === "GEOMETRY" &&
    (rule.type === "completed" || rule.type === "minGrade" || rule.type === "coreq") &&
    rule.courses.some((c) => COVERED_BY_EIGHTH_GEOMETRY.has(c))
  ) {
    return { rule, state: "manual", appealable: true, message: EIGHTH_GEOMETRY_NOTE };
  }
  return leaf;
}

function evaluateOwn(rule: LeafRule, ctx: EvalContext): LeafResult {
  switch (rule.type) {
    case "completed":
      return evalCompleted(rule, ctx);
    case "minGrade":
      return evalMinGrade(rule, ctx);
    case "coreq":
      return evalCoreq(rule, ctx);
    case "priorCoursework":
      return evalPrior(rule, ctx);
    case "gradeLevel":
      // Over the summer a student is between two grades, so either one counts.
      return rule.in.includes(ctx.gradeLevel) || (ctx.summer && rule.in.includes(ctx.gradeLevel + 1))
        ? result(rule, "met", `Grade ${ctx.gradeLevel} is allowed.`, false)
        : result(rule, "unmet", `Only for grade ${rule.in.join(", ")}.`, false);
    case "manual":
      return { rule, state: "manual", appealable: true, message: rule.label };
  }
}

const LEAF_NODE: Record<Exclude<LeafResult["state"], "unmet">, NodeState> = { met: "met", planned: "met", manual: "manual", missing: "manual", pending: "pending" };
const leafNodeState = (l: LeafResult): NodeState =>
  l.state === "unmet" ? (l.appealable ? "unmetAppealable" : "unmetLocked") : LEAF_NODE[l.state];

function walk(rule: Rule, ctx: EvalContext, leaves: LeafResult[]): NodeResult {
  if (rule.type === "all" || rule.type === "any") {
    const children = rule.rules.map((r) => walk(r, ctx, leaves));
    const states = children.map((c) => c.state);
    // An empty list asks for nothing.
    const state = states.length === 0 ? "met" : rule.type === "all" ? worst(states) : best(states);
    return { kind: rule.type, state, children };
  }
  const leaf = evaluateLeaf(rule, ctx);
  leaves.push(leaf);
  return { kind: "leaf", state: leafNodeState(leaf), leaf };
}

/** The leaves in the tree that explain the outcome. For `any`, only the closest branch. */
function explain(node: NodeResult, want: (l: LeafResult) => boolean): LeafResult[] {
  if (node.kind === "leaf") return want(node.leaf) ? [node.leaf] : [];
  if (node.kind === "all") return node.children.flatMap((c) => explain(c, want));
  const bestChild = node.children.reduce<NodeResult | null>((a, c) => (!a || RANK[c.state] < RANK[a.state] ? c : a), null);
  return bestChild ? explain(bestChild, want) : [];
}

const STATUS: Record<NodeState, Eligibility> = {
  met: "ELIGIBLE",
  manual: "ELIGIBLE",
  pending: "ELIGIBLE_WITH_WARNING",
  unmetAppealable: "NOT_ELIGIBLE_APPEALABLE",
  unmetLocked: "NOT_ELIGIBLE_LOCKED",
};

export function evaluate(rules: Rule | null | undefined, ctx: EvalContext): EvalResult {
  if (!rules) {
    return { status: "ELIGIBLE", tree: null, leaves: [], unmet: [], viaAppeal: false, summary: "No prerequisites.", notes: [], missing: [] };
  }
  const leaves: LeafResult[] = [];
  const tree = walk(rules, ctx, leaves);
  const unmet = explain(tree, (l) => l.state === "unmet");
  const open = explain(tree, (l) => l.state === "pending");
  const notes = explain(tree, (l) => l.state === "manual").map((l) => l.message);
  const missing = explain(tree, (l) => l.state === "missing").map((l) => l.message);

  // A supervisor's approval settles everything short of "met": a miss, a grade that needs confirming, and
  // the requirements only a person can check (recommendation, placement exam). Students may ask for a review
  // in all of those cases, so all of them must read as approved afterwards.
  if (ctx.approvedAppeal && tree.state !== "met") {
    return { status: "ELIGIBLE", tree, leaves, unmet, viaAppeal: true, summary: "Approved through a placement review.", notes: [], missing: [] };
  }

  const status = STATUS[tree.state];
  const summary =
    status === "ELIGIBLE"
      ? (missing[0] ?? notes[0] ?? "You meet the requirements.")
      : status === "ELIGIBLE_WITH_WARNING"
        ? (open[0]?.message ?? "Some requirements need confirming.")
        : (unmet[0]?.message ?? "Requirements not met.");
  return { status, tree, leaves, unmet, viaAppeal: false, summary, notes, missing };
}

/**
 * Evaluate a catalog course. A course with prerequisite text that nobody encoded yet cannot be
 * checked here, so it warns and shows the text instead of passing silently.
 */
export function evaluateCourse(
  course: { rules: Rule | null | undefined; prereqText: string | null | undefined },
  ctx: EvalContext,
): EvalResult {
  if (course.rules) return evaluate(course.rules, ctx);
  const text = course.prereqText?.trim();
  if (!text) return evaluate(null, ctx);
  return {
    status: "ELIGIBLE_WITH_WARNING",
    tree: null,
    leaves: [],
    unmet: [],
    viaAppeal: false,
    notes: [],
    missing: [],
    summary: "The catalog lists a prerequisite that is not checked automatically. Read it before you choose this course.",
  };
}
