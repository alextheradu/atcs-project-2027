export const instant = false;

import { GuidanceForm } from "@/components/admin/guidance-form";
import { WorkloadForm } from "@/components/admin/workload-form";
import { PageHeader } from "@/components/ui/page";
import { requirePageRole } from "@/lib/auth/page";
import { loadGuidance } from "@/lib/guidance/load";
import { loadWorkload } from "@/lib/recommend/load";

export default async function MajorGuidance() {
  await requirePageRole("ADMIN");
  return (
    <div className="max-w-[860px]">
      <PageHeader title="College guidance" hint="Years of each subject shown on every plan, from the Program of Studies table on college admission. A student who types an intended major in a group below sees the higher number." />
      <GuidanceForm initial={await loadGuidance()} />
      <div className="mt-20">
        <PageHeader title="Workload estimate" hint="Used only for class suggestions and the &quot;This year looks heavy&quot; note on the Board. These numbers are an estimate, not from the Program of Studies. A College prep class counts 0 by default, so the total is the extra load of Enhanced, Honors and AP classes." />
        <WorkloadForm initial={await loadWorkload()} />
      </div>
    </div>
  );
}
