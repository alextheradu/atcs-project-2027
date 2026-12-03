/**
 * What the Program of Studies says about placing incoming 9th graders: which subjects use a placement test,
 * what else the school looks at, and which classes it decides between. Pages are the printed page numbers.
 * The PDF names no dates and no passing scores, so none appear here: staff post dates on the timeline, and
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

const LANGUAGE: PlacementInfo = {
  key: "language",
  subject: "World language",
  test: false,
  title: "World language: no test",
  what: "You can be recommended to continue the language you started in middle school. Honors is by a self-nomination process run with your middle school language teacher.",
  looksAt: ["A recommendation to continue your language", "Your self-nomination for Honors"],
  classes: [],
  page: 46,
};

const ENGLISH: PlacementInfo = {
  key: "english",
  subject: "English",
  test: false,
  title: "English: no test",
  what: "Honors English is by teacher, supervisor and principal recommendation.",
  looksAt: ["Teacher, supervisor and principal recommendation"],
  classes: ["honors-english-i", "english-i"],
  page: 15,
};

const SOCIAL: PlacementInfo = {
  key: "social",
  subject: "Social studies",
  test: false,
  title: "Social studies: no test",
  what: "Honors World History is by teacher and supervisor recommendation.",
  looksAt: ["Teacher and supervisor recommendation"],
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
  return [...math, SCIENCE, LANGUAGE, ENGLISH, SOCIAL];
}

export const allPlacementInfo = (): PlacementInfo[] => [MATH_HONORS, MATH_ACCELERATE, MATH_GEOMETRY, SCIENCE, LANGUAGE, ENGLISH, SOCIAL];
