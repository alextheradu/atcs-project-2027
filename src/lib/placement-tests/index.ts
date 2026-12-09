/**
 * How the school places incoming 9th graders: which subjects use a placement test, what else the school
 * looks at, and which classes it decides between. Pages are the printed page numbers of the Program of
 * Studies. The PDF names no dates and no passing scores, so none appear here: staff post dates on the timeline, and
 * the department supervisor makes the call. Pure.
 */
import type { EighthMath } from "@/lib/eligibility";

export interface PlacementInfo {
  key: string;
  subject: string;
  /** False where the school places by recommendation or self-nomination, with no test. */
  test: boolean;
  title: string;
  /** What the test or process is, in one or two sentences. */
  what: string;
  /** Everything the school weighs, the test included. */
  looksAt: string[];
  /** Classes it decides between, by slug. */
  classes: string[];
  page: number;
}

const MATH_HONORS: PlacementInfo = {
  key: "math-honors",
  subject: "Math",
  test: true,
  title: "Math placement exam for Honors Geometry",
  what: "If you are taking Algebra I in 8th grade, a placement exam is part of how the school decides on Honors Geometry for 9th grade.",
  looksAt: ["Your 8th grade Algebra I grade", "The placement exam", "A teacher evaluation"],
  classes: ["honors-geometry", "geometry-enhanced"],
  page: 37,
};

const MATH_ACCELERATE: PlacementInfo = {
  key: "math-accelerate",
  subject: "Math",
  test: true,
  title: "Math placement exam to double up in 9th grade",
  what: "If you are taking Math 8 or Pre-Algebra and want to reach Calculus, a placement exam is part of how the school decides whether you can take Geometry Enhanced and Algebra I Enhanced together in 9th grade. Ask the math supervisor if you are interested.",
  looksAt: ["Your Math 8 grades", "The placement exam", "A teacher evaluation"],
  classes: ["geometry-enhanced", "algebra-i-enhanced", "geometry"],
  page: 37,
};

const MATH_GEOMETRY: PlacementInfo = {
  key: "math-geometry",
  subject: "Math",
  test: false,
  title: "Math after Geometry in 8th grade",
  what: "The Program of Studies only describes placement for students coming from Algebra I or Math 8. Ask the math supervisor how you will be placed and whether there is a test for you.",
  looksAt: [],
  classes: ["honors-algebra-ii-with-trigonometry", "algebra-ii-with-trigonometry-enhanced", "algebra-ii-with-trigonometry"],
  page: 37,
};

const SCIENCE: PlacementInfo = {
  key: "science",
  subject: "Science",
  test: true,
  title: "Science placement exams",
  what: "Three short exams: science skills, mathematics in science, and scientific writing. The science supervisor uses them to place you in 9th grade biology.",
  looksAt: ["The placement exams", "Your 8th grade science grades", "Your 8th grade math class and grades", "Your 8th grade performance rubric score", "Your answers on the honors self-nomination form"],
  classes: ["honors-biology", "biology-enhanced", "biology"],
  page: 39,
};

/*
 * World language: the owner confirms there is a placement test here too (2026-12-09). The PDF only describes
 * the recommendation to continue and the Honors self-nomination (p. 46), so the copy says a test exists and
 * nothing about what is on it.
 */
const LANGUAGE: PlacementInfo = {
  key: "language",
  subject: "World language",
  test: true,
  title: "World language placement test",
  what: "There is a placement test for continuing the language you started in middle school. The Program of Studies does not describe it, so ask your middle school language teacher what to expect. Honors is by a self-nomination process run with that teacher.",
  looksAt: ["The placement test", "A recommendation to continue your language", "Your self-nomination for Honors"],
  classes: [],
  page: 46,
};

/*
 * English and social studies: the owner (a student in the district) confirms incoming 9th graders sit a
 * placement test in both. The PDF does not describe either test. What it does say: departments use their
 * own assessments for incoming 9th graders "in certain instances" (p. 11), and Honors is by recommendation
 * (p. 15, p. 23). So the copy says a test exists and nothing about what is on it.
 */
const ENGLISH: PlacementInfo = {
  key: "english",
  subject: "English",
  test: true,
  title: "English placement test",
  what: "There is a placement test for 9th grade English. The Program of Studies does not describe it, so ask your middle school English teacher what to expect. Honors English is by teacher, supervisor and principal recommendation.",
  looksAt: ["The placement test", "Teacher, supervisor and principal recommendation"],
  classes: ["honors-english-i", "english-i"],
  page: 15,
};

const SOCIAL: PlacementInfo = {
  key: "social",
  subject: "Social studies",
  test: true,
  title: "History placement test",
  what: "There is a placement test for 9th grade history. The Program of Studies does not describe it, so ask your middle school social studies teacher what to expect. Honors World History is by teacher and supervisor recommendation.",
  looksAt: ["The placement test", "Teacher and supervisor recommendation"],
  classes: ["honors-world-history", "world-history"],
  page: 23,
};

/**
 * The list for one student. Math depends on the 8th grade class: someone who has not said yet sees both
 * school routes, so nothing is hidden from them.
 */
export function placementInfoFor(eighthMath: EighthMath | null | undefined): PlacementInfo[] {
  const math =
    eighthMath === "ALGEBRA_I" ? [MATH_HONORS]
    : eighthMath === "PRE_ALGEBRA" ? [MATH_ACCELERATE]
    : eighthMath === "GEOMETRY" ? [MATH_GEOMETRY]
    : [MATH_HONORS, MATH_ACCELERATE];
  return [...math, SCIENCE, ENGLISH, SOCIAL, LANGUAGE];
}

export const allPlacementInfo = (): PlacementInfo[] => [MATH_HONORS, MATH_ACCELERATE, MATH_GEOMETRY, SCIENCE, ENGLISH, SOCIAL, LANGUAGE];
