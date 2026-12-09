import { describe, expect, it } from "vitest";
import type { Spot } from "@/lib/board";
import type { Rule } from "@/lib/eligibility";
import type { CourseTag, RequirementKind } from "@/lib/requirements";
import { DEFAULT_PREFS, DEFAULT_WORKLOAD, mathStart, parsePlanPrefs, parseWorkload, picksFor, recommend, type PlanPrefs, type RecCourse, type RecEntry, type RecInput } from "./index";

const tag = (kind: RequirementKind, credits = 5): CourseTag => ({ kind, credits, provisional: false });
const name = (slug: string) => slug.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");

function c(slug: string, level: string, grades: number[], over: Partial<RecCourse> = {}): RecCourse {
  return { id: `id-${slug}`, slug, name: name(slug), level, credits: 5, gradesOffered: grades, interests: [], tags: [], rules: null, prereqText: null, ...over };
}
const sci = (kind: RequirementKind) => ({ department: "SCIENCE", tags: [tag(kind)] });
const eng = { department: "ENGLISH", tags: [tag("ENGLISH")] };
const soc = { department: "SOCIAL_STUDIES", tags: [tag("SOCIAL_STUDIES")] };
const math = { department: "MATH", tags: [tag("MATH")] };
const minGrade = (course: string, grade: "B" | "A", appealable = true): Rule => ({ type: "minGrade", courses: [course], grade, basis: "final", appealable });

const CATALOG: RecCourse[] = [
  c("honors-biology", "HONORS", [9], sci("SCI_BIO")), c("biology-enhanced", "ENHANCED", [9], sci("SCI_BIO")), c("biology", "CP", [9], sci("SCI_BIO")),
  c("honors-chemistry", "HONORS", [10], { ...sci("SCI_CHEM"), rules: minGrade("honors-biology", "B") }),
  c("chemistry-enhanced", "ENHANCED", [10], sci("SCI_CHEM")), c("chemistry", "CP", [10], sci("SCI_CHEM")),
  c("ap-physics-i", "AP", [11], sci("SCI_PHYS")), c("honors-physics", "HONORS", [11], sci("SCI_PHYS")),
  c("physics-enhanced", "ENHANCED", [11], sci("SCI_PHYS")), c("physics", "CP", [11], sci("SCI_PHYS")),
  c("english-i", "CP", [9], eng), c("honors-english-i", "HONORS", [9], eng), c("english-ii", "CP", [10], eng), c("honors-english-ii", "HONORS", [10], eng),
  c("english-iii", "CP", [11], eng), c("honors-english-iii", "HONORS", [11], eng), c("english-iv", "CP", [12], eng), c("honors-english-iv", "HONORS", [12], eng),
  c("ap-language-and-composition", "AP", [11, 12], eng),
  c("honors-american-studies", "HONORS", [11], { department: "ENGLISH", tags: [tag("ENGLISH"), tag("SOCIAL_STUDIES")] }),
  c("world-history", "CP", [9], soc), c("honors-world-history", "HONORS", [9], soc),
  c("u-s-history-i", "CP", [10], soc), c("honors-u-s-history-i", "HONORS", [10], soc), c("ap-u-s-history-i", "AP", [10], soc),
  c("u-s-history-ii", "CP", [11], soc), c("honors-u-s-history-ii", "HONORS", [11], soc), c("ap-u-s-history-ii", "AP", [11], soc),
  c("honors-geometry", "HONORS", [9], math), c("geometry-enhanced", "ENHANCED", [9], math), c("geometry", "CP", [9], math),
  c("honors-algebra-ii-with-trigonometry", "HONORS", [10], math), c("algebra-ii-with-trigonometry-enhanced", "ENHANCED", [10], math),
  c("ap-pre-calculus", "AP", [11], math), c("pre-calculus", "ENHANCED", [11], math),
  c("ap-calculus-bc", "AP", [12], math), c("ap-calculus-ab", "AP", [12], math), c("calculus", "ENHANCED", [12], math),
  c("spanish-i", "CP", [9, 10, 11, 12], { department: "WORLD_LANGUAGE", tags: [tag("WORLD_LANG")] }),
  c("spanish-ii", "CP", [9, 10, 11, 12], { department: "WORLD_LANGUAGE", tags: [tag("WORLD_LANG")] }),
  c("physical-education-health-9", "CP", [9], { department: "HEALTH_PE", tags: [tag("PE_HEALTH")] }),
  c("ceramics", "CP", [9, 10, 11, 12], { department: "ART", tags: [tag("ARTS")], interests: ["art-design"] }),
  c("drawing", "CP", [9, 10, 11, 12], { department: "ART", tags: [tag("ARTS")] }),
  c("robotics", "CP", [10, 11, 12], { department: "TECHNOLOGY", interests: ["engineering-building", "coding-cs"] }),
  c("web-design", "CP", [10, 11, 12], { department: "TECHNOLOGY", interests: ["coding-cs"] }),
  c("film-study", "CP", [12], { department: "ENGLISH", interests: ["film-media"] }),
  c("advanced-robotics", "HONORS", [11, 12], { department: "TECHNOLOGY", interests: ["coding-cs"], rules: { type: "completed", courses: ["robotics"], appealable: false } }),
];
const bySlug = new Map(CATALOG.map((x) => [x.slug, x]));

let n = 0;
function took(slug: string, gradeLevel: number, grade: string | null = "A", status: RecEntry["status"] = "COMPLETED"): RecEntry {
  const x = bySlug.get(slug)!;
  return { id: `e${++n}`, slug, name: x.name, gradeLevel, status, grade: status === "COMPLETED" ? grade : null, credits: x.credits, level: x.level, department: x.department, tags: x.tags as CourseTag[], rules: x.rules, prereqText: null, approvedAppeal: false };
}
const input = (over: Partial<RecInput>): RecInput => ({
  courses: CATALOG, entries: [], spots: [], currentGrade: 9, prior: {}, language: null, interests: [], prefs: DEFAULT_PREFS, workload: DEFAULT_WORKLOAD, settings: { maxPeriodsPerYear: 8 }, ...over,
});
const prefs = (over: Partial<PlanPrefs>): PlanPrefs => ({ ...DEFAULT_PREFS, ...over });
const at = (r: ReturnType<typeof recommend>, row: string, grade: number) => r.suggestions.filter((s) => s.row === row && s.grade === grade);
const brief = (r: ReturnType<typeof recommend>, row: string, grade: number) => at(r, row, grade).map((s) => `${s.marked ? "*" : ""}${s.kind}:${s.slug}`);

describe("core suggestions", () => {
  it("marks the usual next class and lists the lighter one", () => {
    const r = recommend(input({ entries: [took("honors-biology", 9)] }));
    expect(brief(r, "science", 10)).toEqual(["*stay:honors-chemistry", "down:chemistry-enhanced"]);
    expect(at(r, "science", 10)[0]).toMatchObject({ label: "Can take", reason: "Next after Honors Biology" });
  });
  it("suggests nothing for the current year, a finished year, or a row that already has a class", () => {
    const r = recommend(input({ entries: [took("honors-biology", 9), took("chemistry", 10, null, "PLANNED")], currentGrade: 9 }));
    expect(at(r, "science", 9)).toEqual([]);
    expect(at(r, "science", 10)).toEqual([]);
    expect(brief(r, "science", 11)[0]).toBe("*stay:physics");
  });
  it("builds a later year on the pick for the year before, and says so", () => {
    const r = recommend(input({ entries: [took("honors-biology", 9)] }));
    expect(brief(r, "science", 11)).toEqual(["*stay:honors-physics", "up:ap-physics-i"]);
    expect(at(r, "science", 11)[0].reason).toBe("Next after Honors Chemistry, if you take it in 10th");
  });
  it("calls a higher level class in the usual next spot a step up", () => {
    const r = recommend(input({ entries: [took("honors-world-history", 9)] }));
    expect(brief(r, "social", 10)).toEqual(["*stay:honors-u-s-history-i", "up:ap-u-s-history-i", "down:u-s-history-i"]);
  });
  it("marks the step up when the student asked to be pushed", () => {
    const r = recommend(input({ entries: [took("biology-enhanced", 9)], prefs: prefs({ push: { science: "PUSH" } }) }));
    expect(brief(r, "science", 10)[0]).toBe("*up:honors-chemistry");
    expect(at(r, "science", 10)[0].detail).toContain("You chose this.");
  });
  it("marks the lighter class when the student asked for lighter", () => {
    const r = recommend(input({ entries: [took("honors-biology", 9)], prefs: prefs({ push: { science: "LIGHTER" } }) }));
    expect(brief(r, "science", 10)[0]).toBe("*down:chemistry-enhanced");
  });
  it("steps down when the grade rules say no to staying, and keeps staying as a placement review option", () => {
    const r = recommend(input({ entries: [took("honors-biology", 9, "C")] }));
    expect(brief(r, "science", 10)).toEqual(["*down:chemistry-enhanced", "stay:honors-chemistry"]);
    expect(at(r, "science", 10)[1].label).toBe("Placement review");
  });
  it("drops a class the student is locked out of", () => {
    const locked = CATALOG.map((x) => (x.slug === "honors-chemistry" ? { ...x, rules: minGrade("honors-biology", "B", false) } : x));
    const r = recommend(input({ courses: locked, entries: [took("honors-biology", 9, "C")] }));
    expect(brief(r, "science", 10)).toEqual(["*down:chemistry-enhanced"]);
  });
  it("marks a lighter class when the year would go over the free time budget, without hiding options", () => {
    const r = recommend(input({ entries: [took("honors-biology", 9)], prefs: prefs({ time: { "10": "LITTLE" } }), workload: { ...DEFAULT_WORKLOAD, budgets: { LOTS: 60, SOME: 40, LITTLE: 5 } } }));
    expect(brief(r, "science", 10)).toEqual(["*down:chemistry-enhanced", "stay:honors-chemistry"]);
    expect(at(r, "science", 10)[0].detail).toContain("Lighter because you have not much free time in 10th.");
  });
  it("lists same level classes side by side and marks the lighter one unless pushing", () => {
    const e = [took("ap-pre-calculus", 11)];
    const base = { entries: e, currentGrade: 11, prior: { eighthMath: "ALGEBRA_I" as const } };
    expect(brief(recommend(input(base)), "math", 12)).toEqual(["*stay:ap-calculus-ab", "stay:ap-calculus-bc", "down:calculus"]);
    expect(brief(recommend(input({ ...base, prefs: prefs({ push: { math: "PUSH" } }) })), "math", 12)[0]).toBe("*stay:ap-calculus-bc");
  });
  it("lists a class that covers two subjects without picking it, and skips the other subject once it is on the Board", () => {
    const e = [took("honors-english-ii", 10), took("honors-u-s-history-i", 10)];
    const r = recommend(input({ entries: e, currentGrade: 10 }));
    expect(brief(r, "english", 11)).toEqual(["*stay:honors-english-iii", "stay:honors-american-studies", "up:ap-language-and-composition", "down:english-iii"]);
    const withIt = recommend(input({ entries: [...e, took("honors-american-studies", 11, null, "PLANNED")], currentGrade: 10 }));
    expect(at(withIt, "social", 11)).toEqual([]);
    expect(at(withIt, "english", 11)).toEqual([]);
  });
  it("gives the same answer every time", () => {
    const i = input({ entries: [took("honors-biology", 9), took("honors-english-i", 9)], interests: ["coding-cs"] });
    expect(recommend(i)).toEqual(recommend(i));
  });
});

describe("math and language", () => {
  it("follows the chart for the 8th grade answer", () => {
    const r = recommend(input({ currentGrade: null, prior: { eighthMath: "ALGEBRA_I" } }));
    expect(brief(r, "math", 9)).toEqual(["*stay:geometry-enhanced", "stay:honors-geometry"]);
    expect(at(r, "math", 9)[0].reason).toBe("Follows Algebra I in 8th grade");
    expect(brief(r, "math", 10)[0]).toBe("*stay:algebra-ii-with-trigonometry-enhanced");
  });
  it("lets a class on only one chart decide when the answer is missing", () => {
    expect(mathStart({ eighthMath: "UNSURE" }, ["honors-geometry"])).toBe("algebra");
    expect(mathStart({}, ["geometry"])).toBe("prealgebra");
    expect(mathStart({}, ["geometry-enhanced"])).toBeNull();
  });
  it("says what is missing instead of guessing", () => {
    const r = recommend(input({ currentGrade: null }));
    expect(r.blocked).toMatchObject({ math: "math-start", language: "language" });
    expect(r.suggestions.filter((s) => s.row === "math" || s.row === "language")).toEqual([]);
  });
  it("flags a subject with no class to build on", () => {
    const r = recommend(input({ currentGrade: 10 }));
    expect(r.blocked.science).toBe("history");
  });
});

describe("9th grade with no history", () => {
  it("uses the onboarding starter plan, with its higher option as the step up", () => {
    const r = recommend(input({ currentGrade: null, starter: { interests: [], englishGrade: "A", language: { name: "spanish", level: 1 } }, language: "spanish" }));
    expect(brief(r, "english", 9)).toEqual(["*stay:english-i", "up:honors-english-i"]);
    expect(brief(r, "language", 9)).toEqual(["*stay:spanish-ii"]);
    expect(brief(r, "english", 10)[0]).toBe("*stay:english-ii");
  });
  it("offers the higher option as a swap when the usual start is already planned", () => {
    const planned = took("english-i", 9, null, "PLANNED");
    const r = recommend(input({ currentGrade: null, entries: [planned, took("world-history", 9, null, "PLANNED")], starter: { interests: [], englishGrade: "A", historyGrade: "B" } }));
    expect(at(r, "english", 9)).toMatchObject([{ slug: "honors-english-i", kind: "up", marked: false, replaces: planned.id }]);
    // History was a B, so nothing is offered there, and a swap is never part of "Fill this year".
    expect(at(r, "social", 9)).toEqual([]);
    expect(picksFor(r, 9).some((s) => s.replaces)).toBe(false);
  });
  it("offers a math swap after 8th grade Algebra I with a strong grade", () => {
    const planned = took("geometry", 9, null, "PLANNED");
    const starter = { interests: [], eighthMath: "ALGEBRA_I" as const, mathGrade: "A" as const };
    const r = recommend(input({ currentGrade: null, entries: [planned], prior: { eighthMath: "ALGEBRA_I", eighthMathGrade: "A" }, starter }));
    expect(at(r, "math", 9).filter((s) => s.replaces)).toMatchObject([{ slug: "geometry-enhanced", replaces: planned.id }]);
  });
  it("offers no swap without a strong grade, for a class already started, or once 9th grade is not ahead", () => {
    const starter = { interests: [], englishGrade: "A" as const };
    const swaps = (over: Partial<RecInput>) => recommend(input({ currentGrade: null, starter, ...over })).suggestions.filter((s) => s.replaces);
    expect(swaps({ entries: [took("english-i", 9, null, "PLANNED")], starter: { interests: [] } })).toEqual([]);
    expect(swaps({ entries: [took("english-i", 9, null, "IN_PROGRESS")] })).toEqual([]);
    expect(swaps({ entries: [took("english-i", 9, null, "PLANNED")], currentGrade: 9 })).toEqual([]);
    expect(swaps({ entries: [took("english-i", 9, null, "PLANNED"), took("honors-english-i", 9, null, "PLANNED")] })).toEqual([]);
  });
});

describe("level preference from past choices", () => {
  const pref = (entries: RecEntry[]) => recommend(input({ entries, currentGrade: 10 })).prefs.science;
  it("reads a move up as push", () => {
    expect(pref([took("biology-enhanced", 9), took("honors-chemistry", 10, null, "IN_PROGRESS")])).toMatchObject({ pref: "PUSH", inferred: true });
  });
  it("reads a move down as lighter", () => {
    expect(pref([took("honors-biology", 9), took("chemistry-enhanced", 10, null, "IN_PROGRESS")])).toMatchObject({ pref: "LIGHTER", inferred: true });
  });
  it("reads staying as keep only when moving up was open", () => {
    const kept = recommend(input({ entries: [took("world-history", 9), took("u-s-history-i", 10, null, "IN_PROGRESS")], currentGrade: 10 })).prefs.social;
    expect(kept.pref).toBe("KEEP");
    expect(kept.reason).toBe("You stayed at your level when you could have moved up to Honors U S History I.");
    // Honors Chemistry needs Honors Biology here, so staying in Enhanced was not a choice.
    expect(pref([took("biology-enhanced", 9), took("chemistry-enhanced", 10, null, "IN_PROGRESS")]).reason).toContain("No pattern");
    expect(pref([took("honors-biology", 9), took("honors-chemistry", 10, null, "IN_PROGRESS")]).reason).toContain("No pattern");
  });
  it("lets an explicit choice win", () => {
    const r = recommend(input({ entries: [took("biology-enhanced", 9), took("honors-chemistry", 10, null, "IN_PROGRESS")], currentGrade: 10, prefs: prefs({ push: { science: "LIGHTER" } }) }));
    expect(r.prefs.science).toEqual({ pref: "LIGHTER", inferred: false, reason: "You chose this." });
  });
});

describe("electives", () => {
  const spot = (row: Spot["row"], kind: RequirementKind, gradeLevel: 9 | 10 | 11 | 12): Spot => ({ row, kind, gradeLevel, credits: 5, label: "x" });
  const electives = (r: ReturnType<typeof recommend>, grade: number) => r.suggestions.filter((s) => s.kind === "elective" && s.grade === grade).map((s) => `${s.marked ? "*" : ""}${s.source}:${s.slug}`);

  it("places a wanted class in the first year ahead that offers it, once", () => {
    const r = recommend(input({ currentGrade: 9, prefs: prefs({ wanted: ["film-study", "robotics"] }) }));
    expect(electives(r, 10)).toEqual(["*wanted:robotics"]);
    expect(electives(r, 11)).toEqual([]);
    expect(electives(r, 12)).toEqual(["*wanted:film-study"]);
  });
  it("says why a wanted class fits no year instead of dropping it", () => {
    const r = recommend(input({ currentGrade: 11, prefs: prefs({ wanted: ["advanced-robotics", "physical-education-health-9", "film-study"] }) }));
    expect(r.unplaced.map((u) => u.slug)).toEqual(["advanced-robotics", "physical-education-health-9"]);
    expect(r.unplaced[1].reason).toBe("It is not offered in the years you have left.");
    expect(r.unplaced[0].reason).not.toBe("");
  });
  it("fills an open requirement spot, preferring an interest match", () => {
    const r = recommend(input({ currentGrade: 9, spots: [spot("arts", "ARTS", 10)], interests: ["art-design"] }));
    expect(r.suggestions.find((s) => s.row === "arts")).toMatchObject({ slug: "ceramics", grade: 10, marked: true, reason: "Covers this requirement and matches an interest" });
    const plain = recommend(input({ currentGrade: 9, spots: [spot("arts", "ARTS", 10)] }));
    expect(plain.suggestions.find((s) => s.row === "arts")).toMatchObject({ slug: "ceramics", reason: "Covers this requirement" });
  });
  it("adds interest matches, best match first, and never a class the student is locked out of", () => {
    const r = recommend(input({ currentGrade: 9, interests: ["coding-cs", "engineering-building"] }));
    expect(electives(r, 10)).toEqual(["*interest:robotics", "*interest:web-design"]);
    expect(r.suggestions.some((s) => s.slug === "advanced-robotics" && s.grade === 10)).toBe(false);
    // Robotics is suggested for 10th, so the class that needs it can follow.
    expect(electives(r, 11)).toEqual([]);
  });
  it("stops marking interest matches once the year is full and lists a few more as ideas", () => {
    const full = Array.from({ length: 7 }, (_, i) => ({ ...took("drawing", 10, null, "PLANNED"), id: `full${i}`, slug: `filler-${i}` }));
    const r = recommend(input({ currentGrade: 9, entries: full, interests: ["coding-cs"] }));
    expect(electives(r, 10)).toEqual(["interest:robotics", "interest:web-design"]);
  });
  it("never suggests a class that is already on the Board", () => {
    const r = recommend(input({ currentGrade: 9, entries: [{ ...took("robotics", 10, null, "PLANNED") }], interests: ["coding-cs"], prefs: prefs({ wanted: ["robotics"] }) }));
    expect(r.suggestions.some((s) => s.slug === "robotics")).toBe(false);
  });
});

describe("years", () => {
  it("says when a year's planned classes are over the free time budget", () => {
    const e = [took("ap-physics-i", 11, null, "PLANNED"), took("ap-u-s-history-ii", 11, null, "PLANNED")];
    const r = recommend(input({ entries: e, currentGrade: 10, prefs: prefs({ time: { "11": "LITTLE" } }) }));
    expect(r.years[11]).toMatchObject({ time: "LITTLE", load: 30, budget: 20, heavy: true, future: true });
    expect(r.years[12].heavy).toBe(false);
  });
  it("lists the marked picks for one year", () => {
    const r = recommend(input({ entries: [took("honors-biology", 9)] }));
    expect(picksFor(r, 10).map((s) => s.slug)).toEqual(["honors-chemistry"]);
  });
});

describe("stored settings", () => {
  it("falls back to defaults on bad preferences", () => {
    expect(parsePlanPrefs(null)).toEqual(DEFAULT_PREFS);
    expect(parsePlanPrefs({ time: { "9": "FOREVER" } })).toEqual(DEFAULT_PREFS);
    expect(parsePlanPrefs({ wanted: ["robotics"], push: { math: "PUSH" } })).toEqual({ time: {}, push: { math: "PUSH" }, wanted: ["robotics"] });
  });
  it("falls back to defaults on a bad workload", () => {
    expect(parseWorkload({ levels: {} })).toEqual(DEFAULT_WORKLOAD);
  });
});
