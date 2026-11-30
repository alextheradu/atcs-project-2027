import { describe, expect, it } from "vitest";
import { prereqLines } from "./prereq-lines";

describe("prereqLines", () => {
  it("splits the Program of Studies run-on text into one line per requirement", () => {
    expect(prereqLines("Placement by recommendation of teacher and supervisor Prerequisite: Grade of ‘B’ or better in Honors Chemistry Co-requisite or prerequisite: Honors Physics/AP Physics I")).toEqual([
      { text: "Placement by recommendation of teacher and supervisor" },
      { label: "Prerequisite", text: "Grade of ‘B’ or better in Honors Chemistry" },
      { label: "Co-requisite or prerequisite", text: "Honors Physics/AP Physics I" },
    ]);
  });
  it("does not split on a lowercase word inside a sentence", () => {
    expect(prereqLines("Prerequisite: A ‘B+’ in College Algebra and proficiency on a placement exam Placement by recommendation of teacher and supervisor")).toEqual([
      { label: "Prerequisite", text: "A ‘B+’ in College Algebra and proficiency on a placement exam" },
      { text: "Placement by recommendation of teacher and supervisor" },
    ]);
  });
  it("keeps a leading word with its heading", () => {
    expect(prereqLines("Prerequisite: Honors Biology. Suggested Co-requisite: Algebra II")).toEqual([
      { label: "Prerequisite", text: "Honors Biology." },
      { label: "Suggested Co-requisite", text: "Algebra II" },
    ]);
  });
  it("keeps plain text as one line", () => {
    expect(prereqLines("Open to all students.")).toEqual([{ text: "Open to all students." }]);
  });
  it("returns nothing for empty text", () => {
    expect(prereqLines("  ")).toEqual([]);
  });
});
