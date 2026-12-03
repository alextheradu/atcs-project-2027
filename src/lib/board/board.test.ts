import { describe, expect, it } from "vitest";
import { summarize, type CourseTag, type RequirementKind, type RequirementRuleInput, type TrackedEntry } from "@/lib/requirements";
import { buildBoard, emptyPastGrades, rowFor, spotsFor, statusSentence, tileStatusText, type BoardEntry } from "./index";

const RULES: RequirementRuleInput[] = [
  { kind: "ENGLISH", label: "English", requiredCredits: 20 },
  { kind: "PE_HEALTH", label: "Physical Education and Health", requiredCredits: 20 },
  { kind: "MATH", label: "Mathematics", requiredCredits: 15 },
  { kind: "SCI_BIO", label: "Biology", requiredCredits: 5 },
  { kind: "SCI_CHEM", label: "Chemistry", requiredCredits: 5 },
  { kind: "SCI_PHYS", label: "Physics", requiredCredits: 5 },
  { kind: "SOCIAL_STUDIES", label: "Social Studies", requiredCredits: 15 },
  { kind: "ARTS", label: "Visual/Performing Arts", requiredCredits: 5 },
  { kind: "LIFE_CAREERS", label: "21st Century Life and Careers", requiredCredits: 5 },
  { kind: "FIN_LIT", label: "Financial Literacy", requiredCredits: 2.5 },
  { kind: "WORLD_LANG", label: "World Language", requiredCredits: 10 },
];

const tag = (kind: RequirementKind, credits = 5): CourseTag => ({ kind, credits, provisional: false });

let n = 0;
interface Fixture extends BoardEntry, TrackedEntry {}
const course = (gradeLevel: number, tags: CourseTag[], credits = 5, name = `Course ${++n}`): Fixture => ({
  id: `e${++n}`, name, gradeLevel, tags, credits, courseCredits: credits, status: "PLANNED", grade: null,
});
const summaryOf = (entries: Fixture[], rules = RULES) => summarize(entries, rules);
const only = (kind: RequirementKind, required: number): RequirementRuleInput[] => [{ kind, label: kind, requiredCredits: required }];

/** Every requirement met, so tests can switch one area off at a time. */
function fullPlan(): Fixture[] {
  return [
    ...[9, 10, 11, 12].map((g) => course(g, [tag("ENGLISH")])),
    ...[9, 10, 11, 12].map((g) => course(g, [tag("PE_HEALTH")])),
    ...[9, 10, 11].map((g) => course(g, [tag("MATH")])),
    course(9, [tag("SCI_BIO")]), course(10, [tag("SCI_CHEM")]), course(11, [tag("SCI_PHYS")]),
    ...[9, 10, 11].map((g) => course(g, [tag("SOCIAL_STUDIES")])),
    course(10, [tag("ARTS")]), course(11, [tag("LIFE_CAREERS")]), course(12, [tag("FIN_LIT", 2.5)], 2.5),
    course(9, [tag("WORLD_LANG")]), course(10, [tag("WORLD_LANG")]),
  ];
}

describe("rowFor", () => {
  it("puts a course with no requirement tags in Electives", () => {
    expect(rowFor([])).toBe("elective");
  });
  it("uses the tag worth the most credits", () => {
    expect(rowFor([tag("ARTS", 2.5), tag("MATH", 5)])).toBe("math");
  });
  it("breaks a tie by row order, so American Studies sits in English", () => {
    expect(rowFor([tag("SOCIAL_STUDIES"), tag("ENGLISH")])).toBe("english");
  });
  it("groups the three sciences into one row", () => {
    expect(rowFor([tag("SCI_CHEM")])).toBe("science");
  });
  it("puts an extra class with no tags in its department's row, so AP Chemistry sits in Science", () => {
    expect(rowFor([], "SCIENCE")).toBe("science");
    expect(rowFor([], "SOCIAL_STUDIES")).toBe("social");
  });
  it("lets a requirement tag win over the department, so Theater Arts sits in Arts", () => {
    expect(rowFor([tag("ARTS")], "ENGLISH")).toBe("arts");
  });
  it("keeps a department with no row of its own in Electives", () => {
    expect(rowFor([], "COMPUTER_SCIENCE")).toBe("elective");
  });
});

describe("spotsFor", () => {
  it("splits 15 missing math credits into 3 spots of 5", () => {
    const spots = spotsFor(summaryOf([], only("MATH", 15)), [], 9);
    expect(spots.map((s) => [s.kind, s.credits])).toEqual([["MATH", 5], ["MATH", 5], ["MATH", 5]]);
  });
  it("makes one 2.5 credit spot for Financial Literacy", () => {
    const spots = spotsFor(summaryOf([], only("FIN_LIT", 2.5)), [], 9);
    expect(spots).toHaveLength(1);
    expect(spots[0].credits).toBe(2.5);
    expect(spots[0].row).toBe("finlit");
  });
  it("rounds 7.5 missing credits up to 2 spots", () => {
    const e = [course(9, [tag("ENGLISH", 2.5)], 2.5)];
    const spots = spotsFor(summaryOf(e, only("ENGLISH", 10)), e, 9);
    expect(spots).toHaveLength(2);
    expect(spots.map((s) => s.credits)).toEqual([5, 2.5]);
  });
  it("labels science spots by which science is missing", () => {
    const spots = spotsFor(summaryOf([], only("SCI_PHYS", 5)), [], 9);
    expect(spots[0]).toMatchObject({ row: "science", kind: "SCI_PHYS", label: "Pick a physics class" });
  });
  it("uses 'an' before a vowel", () => {
    expect(spotsFor(summaryOf([], only("ENGLISH", 5)), [], 9)[0].label).toBe("Pick an English class");
  });
  it("keeps spots in the years ahead when they fit there", () => {
    const spots = spotsFor(summaryOf([], only("ENGLISH", 10)), [], 11);
    expect(spots.map((s) => s.gradeLevel)).toEqual([11, 12]);
    expect(spots.some((s) => s.past)).toBe(false);
  });
  it("puts what does not fit ahead into empty finished years, asking what the student took", () => {
    const spots = spotsFor(summaryOf([], only("ENGLISH", 20)), [], 11);
    expect(spots.map((s) => s.gradeLevel)).toEqual([9, 10, 11, 12]);
    expect(spots.map((s) => s.past ?? false)).toEqual([true, true, false, false]);
    expect(spots[0].label).toBe("Add the English class you took");
    expect(spots[2].label).toBe("Pick an English class");
  });
  it("uses the nearest empty finished year first", () => {
    const spots = spotsFor(summaryOf([], only("MATH", 15)), [], 11);
    expect(spots.map((s) => s.gradeLevel)).toEqual([10, 11, 12]);
  });
  it("skips a finished year that already has a class in that row", () => {
    const e = [course(9, [tag("ENGLISH")])];
    const spots = spotsFor(summaryOf(e, only("ENGLISH", 20)), e, 11);
    expect(spots.map((s) => s.gradeLevel)).toEqual([10, 11, 12]);
  });
  it("still uses a finished year that has classes in other rows", () => {
    const e = [course(9, [tag("ENGLISH")]), course(10, [tag("ENGLISH")])];
    const spots = spotsFor(summaryOf(e, [...only("ENGLISH", 10), ...only("PE_HEALTH", 20)]), e, 11);
    expect(spots.map((s) => [s.gradeLevel, s.past ?? false])).toEqual([[9, true], [10, true], [11, false], [12, false]]);
  });
  it("skips grades that already have a class in that row", () => {
    const e = [course(9, [tag("PE_HEALTH")]), course(11, [tag("PE_HEALTH")])];
    const spots = spotsFor(summaryOf(e, only("PE_HEALTH", 20)), e, 9);
    expect(spots.map((s) => s.gradeLevel)).toEqual([10, 12]);
  });
  it("stacks extra spots in 12th grade and drops none", () => {
    const e = [course(9, [tag("MATH")]), course(10, [tag("MATH")]), course(11, [tag("MATH")])];
    const spots = spotsFor(summaryOf(e, only("MATH", 30)), e, 12);
    expect(spots.map((s) => s.gradeLevel)).toEqual([12, 12, 12]);
  });
  it("starts at 9th grade when the current grade is unknown", () => {
    const spots = spotsFor(summaryOf([], only("WORLD_LANG", 10)), [], null);
    expect(spots.map((s) => s.gradeLevel)).toEqual([9, 10]);
  });
  it("fills one row's open columns in order across its kinds", () => {
    const rules = [...only("SCI_BIO", 5), ...only("SCI_CHEM", 5)];
    const spots = spotsFor(summaryOf([], rules), [], 10);
    expect(spots.map((s) => [s.kind, s.gradeLevel])).toEqual([["SCI_BIO", 10], ["SCI_CHEM", 11]]);
  });
  it("makes no spots for the credit total or the per-year minimums", () => {
    const e = fullPlan();
    const s = summaryOf(e);
    expect(s.kinds.every((k) => k.met)).toBe(true);
    expect(s.missing).toBeGreaterThan(0);
    expect(spotsFor(s, e, 9)).toEqual([]);
  });
});

describe("emptyPastGrades", () => {
  it("lists finished years with nothing on the Board", () => {
    expect(emptyPastGrades([], 11)).toEqual([9, 10]);
    expect(emptyPastGrades([{ gradeLevel: 9 }], 11)).toEqual([10]);
    expect(emptyPastGrades([], 9)).toEqual([]);
    expect(emptyPastGrades([], null)).toEqual([]);
  });
});

describe("buildBoard", () => {
  it("puts each entry in exactly one cell", () => {
    const e = [...fullPlan(), course(12, []), course(11, [tag("SOCIAL_STUDIES"), tag("ENGLISH")])];
    const rows = buildBoard(e, summaryOf(e), 9);
    const placed = rows.flatMap((r) => [9, 10, 11, 12].flatMap((g) => r.cells[g as 9].entryIds));
    expect(placed.sort()).toEqual(e.map((x) => x.id).sort());
  });
  it("lists every row in a fixed order", () => {
    const rows = buildBoard([], summaryOf([]), 9);
    expect(rows.map((r) => r.key)).toEqual(["english", "math", "science", "social", "language", "pe", "arts", "life", "finlit", "elective"]);
  });
  it("puts spots in the cell they were placed in", () => {
    const rows = buildBoard([], summaryOf([], only("MATH", 10)), 11);
    const math = rows.find((r) => r.key === "math")!;
    expect(math.cells[11].spots).toHaveLength(1);
    expect(math.cells[12].spots).toHaveLength(1);
    expect(math.cells[9].spots).toHaveLength(0);
    expect(math.cells[10].spots).toHaveLength(0);
  });
  it("says Done for a met row and how many are left otherwise", () => {
    const e = fullPlan().filter((x) => !x.tags.some((t) => t.kind === "SCI_PHYS"));
    const rows = buildBoard(e, summaryOf(e), 9);
    expect(rows.find((r) => r.key === "english")!.status).toBe("Covered");
    expect(rows.find((r) => r.key === "science")!.status).toBe("1 class to add");
  });
});

describe("statusSentence", () => {
  it("counts empty spots", () => {
    const e = [...Array.from({ length: 18 }, () => course(9, [])), course(10, [], 2.5)];
    const s = summaryOf(e);
    expect(statusSentence(s, 3)).toBe("92.5 of 120 credits. 3 empty spots left to graduate.");
  });
  it("uses the singular for one spot", () => {
    expect(statusSentence(summaryOf([]), 1)).toBe("0 of 120 credits. 1 empty spot left to graduate.");
  });
  it("asks for more credits when every area is covered but the total is short", () => {
    const e = fullPlan();
    const s = summaryOf(e);
    expect(statusSentence(s, 0)).toBe(`${s.total} of 120 credits. Add ${s.missing} more credits of any classes to graduate.`);
  });
  it("says the plan covers everything, not that it is done", () => {
    const e = [...fullPlan(), ...Array.from({ length: 10 }, () => course(12, []))];
    const s = summaryOf(e);
    expect(s.complete).toBe(true);
    expect(statusSentence(s, 0)).toBe(`${s.total} of 120 credits. Your plan covers every graduation requirement.`);
  });
  it("still points at what needs a look when the plan covers everything", () => {
    const s = summaryOf([...fullPlan(), ...Array.from({ length: 10 }, () => course(12, []))]);
    expect(statusSentence(s, 0, 1)).toBe(`${s.total} of 120 credits. Your plan covers every graduation requirement. 1 thing to check below.`);
    expect(statusSentence(s, 0, 3)).toBe(`${s.total} of 120 credits. Your plan covers every graduation requirement. 3 things to check below.`);
  });
});

describe("tileStatusText", () => {
  it("hides letter grades on completed classes until showGrades is true", () => {
    expect(tileStatusText("COMPLETED", "A+")).toBe("Done");
    expect(tileStatusText("COMPLETED", "A+", false)).toBe("Done");
    expect(tileStatusText("COMPLETED", "A+", true)).toBe("Done, A+");
    expect(tileStatusText("COMPLETED", null, true)).toBe("Done");
  });
  it("keeps taking-now and planned labels unchanged", () => {
    expect(tileStatusText("IN_PROGRESS", "A", true)).toBe("Taking now");
    expect(tileStatusText("PLANNED", null, true)).toBeNull();
  });
});
