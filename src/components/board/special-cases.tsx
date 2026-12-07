import Link from "next/link";
import { ArrowRight, Mail } from "lucide-react";
import { HILLS_COUNSELING, VALLEY_COUNSELING, hillsCounselorForName } from "@/lib/counselor/contact";

const link = "inline-flex items-center gap-1 font-medium text-accent-ink underline-offset-4 hover:underline";

interface Fact {
  label: string;
  value: React.ReactNode;
}

function FactList({ items }: { items: Fact[] }) {
  return (
    <dl className="mt-4 space-y-2.5 rounded-[12px] bg-fill-2 p-4 text-[13px] leading-relaxed">
      {items.map((item) => (
        <div key={item.label} className="grid gap-0.5 sm:grid-cols-[120px_minmax(0,1fr)] sm:gap-3">
          <dt className="font-medium text-muted">{item.label}</dt>
          <dd className="text-fg">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function CaseCard({
  title,
  meta,
  summary,
  facts,
  action,
}: {
  title: string;
  meta: string;
  summary: string;
  facts: Fact[];
  action?: React.ReactNode;
}) {
  return (
    <article className="soft flex flex-col p-5 sm:p-6">
      <div className="min-w-0">
        <p className="text-[13px] font-medium text-muted">{meta}</p>
        <h3 className="mt-1 text-[18px] font-bold leading-snug tracking-[-0.015em] text-fg">{title}</h3>
        <p className="mt-2 text-[14px] leading-relaxed text-muted">{summary}</p>
      </div>
      <FactList items={facts} />
      {action && <div className="mt-auto pt-4 text-[14px]">{action}</div>}
    </article>
  );
}

const FIN_LIT_FORMATS = [
  {
    name: "In-person",
    meta: "Grades 9-12 · 2.5 cr",
    summary: "Half-year class in your regular school-day schedule covering banking, credit, investing, insurance, and budgeting.",
    detail: "No final exam",
    href: "/courses/financial-literacy",
    linkLabel: "View Financial Literacy",
  },
  {
    name: "Hybrid",
    meta: "Grades 10-12 · 2.5 cr",
    summary: "Same core material with 6 to 10 in-person meetings per semester and weekly online assignments on a set schedule.",
    detail: "Pass/Fail · Mandatory meetings · Final exam required",
    href: "/courses/financial-literacy-hybrid",
    linkLabel: "View Financial Literacy (Hybrid)",
  },
  {
    name: "Summer",
    meta: "Outside school year · 2.5 cr",
    summary: "Complete the graduation requirement over the summer to keep space open in your school-year schedule.",
    detail: "No final exam · Ask your counselor about registration",
    href: null,
    linkLabel: null,
  },
] as const;

const SUPERVISORS = [
  { name: "Ms. Tara Flannery", department: "Special Services" },
  { name: "Ms. Megan Graziano", department: "Science / Technology Education" },
  { name: "Ms. Chiara Kupiec", department: "World Languages / Music / Family & Consumer Sciences / MLL" },
  { name: "Ms. Valerie Mattessich", department: "English / Art" },
  { name: "Dr. Jessica Nuzzi", department: "Mathematics / Computer Science" },
  { name: "Mr. Joseph Orlak", department: "Social Studies / Business Education / Internships" },
  { name: "Mr. Steven Papa", department: "PHHS Physical & Health Education" },
  { name: "Dr. Sean Struncis", department: "Guidance and Counseling Services" },
  { name: "Mr. William VanKersen", department: "PVHS Physical & Health Education" },
] as const;

export function SpecialCases({ studentName }: { studentName: string | null }) {
  const counselor = hillsCounselorForName(studentName);

  return (
    <div className="space-y-10">
      <section aria-labelledby="special-cases-h">
        <div className="mb-5">
          <h2 id="special-cases-h" className="text-[20px] font-bold tracking-[-0.02em]">
            Special cases
          </h2>
          <p className="mt-1 max-w-[65ch] text-[14px] leading-relaxed text-muted">
            Scheduling paths and programs that the 2026-2027 Program of Studies only partly covers. Confirm availability, credits, and approval with your counselor before planning around them.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <article className="soft p-5 sm:p-6 md:col-span-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="num text-[13px] font-medium text-muted">Graduation requirement · 2.5 credits</p>
                <h3 className="mt-1 text-[18px] font-bold leading-snug tracking-[-0.015em] text-fg">
                  Financial Literacy
                </h3>
              </div>
            </div>
            <p className="mt-2 max-w-[65ch] text-[14px] leading-relaxed text-muted">
              Every student needs 2.5 credits in Financial Literacy to graduate. Choose from three formats depending on your grade, learning style, and open periods.
            </p>
            <div className="mt-4 grid gap-3 md:grid-cols-3">
              {FIN_LIT_FORMATS.map((fmt) => (
                <div key={fmt.name} className="flex flex-col rounded-[12px] bg-fill-2 p-4">
                  <p className="num text-[12px] font-medium text-muted">{fmt.meta}</p>
                  <p className="mt-1 text-[15px] font-semibold text-fg">{fmt.name}</p>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{fmt.summary}</p>
                  <p className="mt-3 text-[13px] font-medium text-fg">{fmt.detail}</p>
                  {fmt.href && fmt.linkLabel && (
                    <div className="mt-auto pt-3 text-[13px]">
                      <Link className={link} href={fmt.href}>
                        {fmt.linkLabel}
                        <ArrowRight size={14} aria-hidden />
                      </Link>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </article>

          <CaseCard
            title="Zero Period Gym"
            meta="Before school · PE requirement"
            summary="Take physical education before the regular school day begins so you can fit a senior internship or a full schedule of classes."
            facts={[
              { label: "Who it fits", value: "Students with an internship or tight daytime schedule." },
              { label: "Graduation credit", value: "Meets your yearly PE and Health requirement." },
              { label: "Next step", value: "Ask your counselor whether Zero Period Gym is running and fits your schedule." },
            ]}
            action={
              <Link className={link} href="/courses/career-exploration-internship">
                View Career Exploration (Internship)
                <ArrowRight size={14} aria-hidden />
              </Link>
            }
          />

          <CaseCard
            title="Advanced courses over the summer"
            meta="Outside school · Acceleration"
            summary="Move ahead a year or level in a core subject by taking an approved summer course at an outside school or program."
            facts={[
              { label: "On your board", value: "Open the class and set How you take it to Over the summer, so it counts before your next grade." },
              { label: "Workload", value: "Fast-paced and demanding; Pascack Hills does not offer this option directly." },
              { label: "Typical cost", value: <span className="num">Usually more than $500 at outside providers.</span> },
              { label: "Approval first", value: "Speak with your current teacher or your department supervisor for a recommendation, and confirm school acceptance before enrolling." },
            ]}
          />

          <CaseCard
            title="Pascack Period"
            meta="School-day period · Independent study"
            summary="A period built into your schedule for independent study or to support coursework that requires extra lab or project time."
            facts={[
              { label: "When it applies", value: "You may need to schedule it alongside certain science courses or independent study work." },
              { label: "Next step", value: "Check with your counselor during course selection to see if any class you picked requires it." },
            ]}
          />

          <CaseCard
            title="Teacher Assistant Program"
            meta="Grades 11-12 · 2.5 or 5 credits · Pass/Fail"
            summary="Work inside a department as a Teaching Assistant to support class learning and get deeper exposure to a subject you like."
            facts={[
              { label: "Eligibility", value: "Grade of B or higher in the course you want to TA in. Seniors must have already met all credit graduation requirements." },
              { label: "Credits & level", value: <span className="num">Half year (2.5 cr) or full year (5 cr), CP level, Pass/Fail. Does not fulfill State subject requirements.</span> },
              { label: "When to apply", value: "Speak with your counselor between January and May, then apply to the department supervisor." },
            ]}
            action={
              <Link className={link} href="/courses/teacher-assistant-program">
                View Teacher Assistant Program
                <ArrowRight size={14} aria-hidden />
              </Link>
            }
          />

          <CaseCard
            title="Satellite School"
            meta="Grades 10-12 · Shared-time in Paramus"
            summary="Bergen County Technical Education Center in Paramus offers county-sponsored vocational and technical training alongside your home-school classes."
            facts={[
              { label: "Daily schedule", value: "Half-day technical shop in Paramus; academic classes and activities stay at your home high school." },
              { label: "Programs", value: "Includes Auto Body, Auto Mechanics, Culinary Arts, Carpentry, and other career shops." },
              { label: "Cost & travel", value: "The district provides tuition and transportation for enrolled students." },
              { label: "Credits", value: "Not listed in the Program of Studies. Confirm how credits count with your counselor." },
            ]}
            action={
              <Link className={link} href="/courses/satellite-school">
                View Satellite School
                <ArrowRight size={14} aria-hidden />
              </Link>
            }
          />

          <CaseCard
            title="Virtual High School"
            meta="Grades 10-12 · Fully online"
            summary="Take an online course through a collaborative of more than 200 high schools when a subject is not available at your school."
            facts={[
              { label: "Eligibility", value: "Only for courses your school does not already offer." },
              { label: "Who does well", value: "Self-motivated, organized learners comfortable working independently online." },
              { label: "Credits & signup", value: "Credit values are not listed in the Program of Studies. Confirm enrollment and credit with your counselor before applying." },
            ]}
            action={
              <Link className={link} href="/courses/virtual-high-school-vhs">
                View Virtual High School
                <ArrowRight size={14} aria-hidden />
              </Link>
            }
          />
        </div>
      </section>

      <section aria-labelledby="counselor-contact-h" className="soft p-5 sm:p-6">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,280px)_minmax(0,1fr)] lg:gap-10">
          <div>
            <h2 id="counselor-contact-h" className="eyebrow">Counselor contact</h2>
            <p className="mt-1 text-[14px] leading-relaxed text-muted">
              Ask about availability, outside credit approval, summer registration, or how these options fit your graduation plan.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {counselor && (
              <a
                href={`mailto:${counselor.email}`}
                className="flex items-start gap-3 rounded-[12px] bg-fill-2 p-4 transition-colors hover:bg-fill-3 sm:col-span-2"
              >
                <Mail size={18} aria-hidden className="mt-0.5 shrink-0 text-accent-ink" />
                <span className="min-w-0">
                  <span className="block text-[14px] font-semibold text-accent-ink">
                    Email {counselor.name} (Pascack Hills)
                  </span>
                  <span className="mt-0.5 block text-[13px] text-muted">
                    Assigned counselor for P last names at Pascack Hills ({counselor.email}).
                  </span>
                </span>
              </a>
            )}
            <a
              href={HILLS_COUNSELING}
              className="flex flex-col justify-between rounded-[12px] bg-fill-2 p-4 transition-colors hover:bg-fill-3"
            >
              <span className="text-[14px] font-semibold text-accent-ink">Pascack Hills counselor directory</span>
              <span className="mt-1 text-[13px] text-muted">Counselor assignments and contact info for Pascack Hills.</span>
            </a>
            <a
              href={VALLEY_COUNSELING}
              className="flex flex-col justify-between rounded-[12px] bg-fill-2 p-4 transition-colors hover:bg-fill-3"
            >
              <span className="text-[14px] font-semibold text-accent-ink">Pascack Valley counselor directory</span>
              <span className="mt-1 text-[13px] text-muted">Counselor assignments and contact info for Pascack Valley.</span>
            </a>
          </div>
        </div>
      </section>

      <section aria-labelledby="department-supervisors-h" className="soft p-5 sm:p-6">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,280px)_minmax(0,1fr)] lg:gap-10">
          <div>
            <h2 id="department-supervisors-h" className="eyebrow">Department supervisors</h2>
            <p className="mt-1 text-[14px] leading-relaxed text-muted">
              Contact the supervisor for your subject area regarding course recommendations, placement, or outside credit approval.
            </p>
          </div>
          <dl className="grid gap-3 sm:grid-cols-2">
            {SUPERVISORS.map((supervisor) => (
              <div key={supervisor.name} className="rounded-[12px] bg-fill-2 p-4">
                <dt className="text-[14px] font-semibold text-fg">{supervisor.name}</dt>
                <dd className="mt-0.5 text-[13px] leading-relaxed text-muted">{supervisor.department}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    </div>
  );
}
