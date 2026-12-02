export const instant = false;

import { redirect } from "next/navigation";
import { requirePageUser } from "@/lib/auth/page";

/**
 * A placement review starts from the class it is for: the class page checks the requirement and makes the
 * draft. This old address sends a link with a class to that page, and anything else to the list.
 */
export default async function NewAppeal({ searchParams }: { searchParams: Promise<{ course?: string }> }) {
  await requirePageUser();
  const { course } = await searchParams;
  redirect(course && /^[a-z0-9-]{1,120}$/.test(course) ? `/courses/${course}` : "/appeals");
}
