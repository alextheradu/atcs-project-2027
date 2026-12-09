import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { allPlacementInfo, placementInfoFor } from "./index";

const known = new Set((JSON.parse(readFileSync(path.resolve("prisma/seed/courses.json"), "utf8")) as { slug: string }[]).map((c) => c.slug));

describe("placement tests for incoming 9th graders", () => {
  it("shows the math route for the student's 8th grade class", () => {
    expect(placementInfoFor("ALGEBRA_I").map((p) => p.key)).toEqual(["math-honors", "science", "english", "social", "language"]);
    expect(placementInfoFor("PRE_ALGEBRA")[0].key).toBe("math-accelerate");
    expect(placementInfoFor("GEOMETRY")[0]).toMatchObject({ key: "math-geometry", test: false });
  });
  it("shows both school math routes until the student says which class they take", () => {
    for (const v of [null, undefined, "UNSURE"] as const) {
      expect(placementInfoFor(v).slice(0, 2).map((p) => p.key)).toEqual(["math-honors", "math-accelerate"]);
    }
  });
  it("math, science, English, social studies and world language have a test", () => {
    expect(allPlacementInfo().filter((p) => p.test).map((p) => p.key)).toEqual(["math-honors", "math-accelerate", "science", "english", "social", "language"]);
    expect(allPlacementInfo().filter((p) => !p.test).map((p) => p.key)).toEqual(["math-geometry"]);
  });
  it("does not describe the English, social studies or world language test, which the Program of Studies leaves out", () => {
    for (const key of ["english", "social", "language"]) {
      const p = allPlacementInfo().find((x) => x.key === key)!;
      expect(p.title.toLowerCase()).not.toContain("no test");
      expect(p.what).toContain("does not describe");
      expect(p.looksAt).toContain("The placement test");
    }
  });
  it("names real classes, cites a page, and never invents a date or a score", () => {
    for (const p of allPlacementInfo()) {
      expect(p.classes.filter((s) => !known.has(s)), p.key).toEqual([]);
      expect(p.page).toBeGreaterThan(0);
      const copy = [p.title, p.what, ...p.looksAt].join(" ");
      expect(copy.includes(String.fromCharCode(0x2014)), p.key).toBe(false);
      expect(/\d{4}|\bscore of\b|\bpercent\b|%/.test(copy), p.key).toBe(false);
    }
  });
});
