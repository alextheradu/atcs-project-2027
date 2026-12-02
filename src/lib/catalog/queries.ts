import type { Prisma } from "@/generated/prisma/client";
import type { CourseFilter } from "./schemas";
import { TEACHER_ASSISTANT_SLUG } from "./teacher-assistant";

/** Builds the Prisma where clause for course search. Pure so it can be unit tested. */
export function buildCourseWhere(f: CourseFilter): Prisma.CourseWhereInput {
  const where: Prisma.CourseWhereInput = {};
  if (!f.includeArchived) {
    where.archived = false;
    where.plannable = true;
  }
  if (f.department) where.department = f.department;
  if (f.level) where.level = f.level;
  // Teacher Assistant is one catalog row that a student takes as a half year (2.5) or a full year (5),
  // so it matches either length and either of those credit values.
  const and: Prisma.CourseWhereInput[] = [];
  if (f.duration) and.push({ OR: [{ duration: f.duration }, { slug: TEACHER_ASSISTANT_SLUG }] });
  if (f.credits === "more") and.push({ credits: { gt: "5" } });
  else if (f.credits) and.push({ OR: [{ credits: f.credits }, { slug: TEACHER_ASSISTANT_SLUG }] });
  if (and.length) where.AND = and;
  if (f.grade) where.gradesOffered = { has: f.grade };
  if (f.interest) where.interests = { some: { slug: f.interest } };
  if (f.q) {
    where.OR = [
      { name: { contains: f.q, mode: "insensitive" } },
      { description: { contains: f.q, mode: "insensitive" } },
    ];
  }
  return where;
}
