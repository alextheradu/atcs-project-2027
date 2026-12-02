export const instant = false;

import { redirect } from "next/navigation";
import { requirePageRole } from "@/lib/auth/page";

/** The counselor dashboard is part of Students now. */
export default async function Counselor() {
  // Supervisors land on Students too. That page shows each role only its own tabs.
  const user = await requirePageRole("COUNSELOR", "SUPERVISOR", "ADMIN");
  redirect(user.role === "SUPERVISOR" ? "/students" : "/students?tab=demand");
}
