import { db } from "@/lib/db";
import { WORKLOAD_KEY, parseWorkload } from "./prefs";

/** The saved workload estimate, or the defaults. */
export async function loadWorkload() {
  const row = await db.appSetting.findUnique({ where: { key: WORKLOAD_KEY } });
  return parseWorkload(row?.value);
}
