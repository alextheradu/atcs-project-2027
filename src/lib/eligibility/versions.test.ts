import { describe, expect, it } from "vitest";
import { onEarlierRules, rulesFor } from "./versions";

const now = { type: "completed", courses: ["new"] };
const before = { type: "completed", courses: ["old"] };

describe("requirement changes", () => {
  it("everyone is on the current rule when no earlier one is kept", () => {
    expect(rulesFor({ rules: now }, 2027)).toBe(now);
    expect(rulesFor({ rules: now, priorRules: before, priorRulesThroughGradYear: null }, 2027)).toBe(now);
  });
  it("students graduating in the cutoff year or earlier keep the earlier rule", () => {
    const course = { rules: now, priorRules: before, priorRulesThroughGradYear: 2028 };
    expect(rulesFor(course, 2027)).toBe(before);
    expect(rulesFor(course, 2028)).toBe(before);
    expect(rulesFor(course, 2029)).toBe(now);
    expect(onEarlierRules(course, 2028)).toBe(true);
    expect(onEarlierRules(course, 2029)).toBe(false);
  });
  it("a student with no graduation year gets the current rule", () => {
    const course = { rules: now, priorRules: before, priorRulesThroughGradYear: 2028 };
    expect(rulesFor(course, null)).toBe(now);
    expect(rulesFor(course, undefined)).toBe(now);
  });
  it("keeps 'no rule before' as no rule, not the new one", () => {
    expect(rulesFor({ rules: now, priorRules: null, priorRulesThroughGradYear: 2028 }, 2027)).toBeNull();
  });
});
