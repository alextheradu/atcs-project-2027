/** Made-up examples for the landing page. Each one copies a real screen in small: the status line, a class page, a pathway. */
import { cn } from "@/lib/utils";

const DOT: Record<string, string> = { ok: "bg-green", todo: "bg-yellow", person: "bg-muted" };

/** The line at the top of the Board, and what each row says beside its name. */
export function StatusExample() {
  const rows = [
    { key: "english", label: "English", status: "1 class to add", tone: "todo" },
    { key: "math", label: "Math", status: "Covered", tone: "ok" },
    { key: "science", label: "Science", status: "1 class to add", tone: "todo" },
    { key: "social", label: "Social studies", status: "Covered", tone: "ok" },
    { key: "pe", label: "PE and Health", status: "2 classes to add", tone: "todo" },
  ];
  return (
    <figure aria-label="An example of the Board's status line, made up" className="soft p-5 sm:p-6">
      <div aria-hidden>
        <p className="text-[17px] leading-snug">
          <span className="num font-semibold">77.5 of 120 credits.</span> <span className="text-muted">5 empty spots left to graduate.</span>
        </p>
        <ul className="mt-5 space-y-1.5">
          {rows.map((r) => (
            <li key={r.key} className={cn("flex items-center justify-between gap-4 rounded-[10px] bg-fill-2 px-3 py-2.5 text-sm", `subject-${r.key}`)}>
              <span className="ink font-bold">{r.label}</span>
              <span className="flex items-center gap-2 text-muted">
                <span className={cn("size-1.5 shrink-0 rounded-full", DOT[r.tone])} />
                {r.status}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <figcaption className="mt-4 text-[13px] text-muted">Example, made up.</figcaption>
    </figure>
  );
}

/** A class page: the answer first, then each rule and how this student does against it. */
export function ClassExample() {
  const rules = [
    { rule: "B or better in Honors Chemistry", you: "You got an A-", tone: "ok" },
    { rule: "Honors Physics or AP Physics I, before or in the same year", you: "In your plan for 11th grade", tone: "ok" },
    { rule: "Recommendation of teacher and supervisor", you: "The school decides this", tone: "person" },
  ];
  return (
    <figure aria-label="An example class page for AP Chemistry, with a made-up student" className="soft p-5 sm:p-6">
      <div aria-hidden>
        <div className="subject-science flex items-center gap-2.5">
          <span className="size-2.5 shrink-0 rounded-[3px] bg-[var(--tile-ink)]" />
          <span className="text-[20px] font-bold leading-tight">AP Chemistry</span>
        </div>
        <p className="mt-3 text-[17px] leading-snug">You can take this in 11th or 12th grade.</p>
        <ul className="mt-5 space-y-1.5">
          {rules.map((r) => (
            <li key={r.rule} className="flex items-start gap-3 rounded-[10px] bg-fill-2 px-3 py-2.5">
              <span className={cn("mt-[7px] size-1.5 shrink-0 rounded-full", DOT[r.tone])} />
              <span className="min-w-0">
                <span className="block text-sm font-medium">{r.rule}</span>
                <span className="block text-[13px] text-muted">{r.you}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <figcaption className="mt-4 text-[13px] text-muted">Example student, made up. The rules are from the Program of Studies.</figcaption>
    </figure>
  );
}

/** A pathway: one class per year, marked with where the student is. */
export function PathExample() {
  const steps = [
    { grade: "9th", name: "Algebra I", mark: "Done" },
    { grade: "10th", name: "Geometry", mark: "Taking now" },
    { grade: "11th", name: "Algebra II", mark: "In your plan" },
  ];
  return (
    <figure aria-label="An example math pathway, made up" className="soft subject-math p-5 sm:p-6">
      <ol aria-hidden className="grid gap-2 sm:grid-cols-[1fr_auto_1fr_auto_1fr] sm:items-center">
        {steps.map((s, i) => (
          <li key={s.name} className="contents">
            {i > 0 && <span className="hidden text-muted sm:block">→</span>}
            <span className="block rounded-[10px] bg-[var(--tile-fill)] px-3 py-2.5">
              <span className="block text-[12px] font-bold text-muted">{s.grade}</span>
              <span className="block text-sm font-semibold">{s.name}</span>
              <span className="ink block text-[12px] font-medium">{s.mark}</span>
            </span>
          </li>
        ))}
      </ol>
      <figcaption className="mt-4 text-[13px] text-muted">Example, made up. Placement is the school&apos;s call.</figcaption>
    </figure>
  );
}
