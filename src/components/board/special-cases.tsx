import Link from "next/link";
import { Row, Rows, Section } from "@/components/ui/page";
import { HILLS_COUNSELING, VALLEY_COUNSELING, hillsCounselorForName } from "@/lib/counselor/contact";

const link = "font-medium text-accent-ink underline-offset-4 hover:underline";

export function SpecialCases({ studentName }: { studentName: string | null }) {
  const counselor = hillsCounselorForName(studentName);

  return (
    <div className="space-y-8">
      <Section
        split
        title="Special cases"
        description="Options the Program of Studies only partly covers."
        hint="Planning options and details that the 2026–2027 Program of Studies only partly covers. Confirm current availability and graduation credit with your counselor."
      >
        <Rows>
          <Row
            title="Financial Literacy"
            hint="Ask your counselor about registration for the summer format."
            description={
              <ul className="space-y-1">
                <li><Link className={link} href="/courses/financial-literacy">Half-year elective</Link> · No final exam</li>
                <li><Link className={link} href="/courses/financial-literacy-hybrid">Hybrid</Link> · Final exam required</li>
                <li>Summer · No final exam</li>
              </ul>
            }
          />
          <Row
            title="Zero Period Gym"
            description="PE before school, for students with an internship."
            hint="If you have an internship, you may be able to take PE before the school day to meet your physical education requirement. Ask your counselor whether Zero Period Gym is offered and fits your schedule."
          />
          <Row
            title="Advanced courses over the summer"
            description="Get ahead in a core subject at an outside school."
            hint="On your board, open the class and set How you take it to Over the summer, so it counts before your next grade. These courses can be demanding and typically cost more than $500. Pascack Hills does not offer this option directly. Ask your teacher or math supervisor Dr. Jessica Nuzzi for a recommendation and confirm that the school will accept the course before enrolling."
          />
          <Row
            title="Pascack Period"
            description="A period for independent study."
            hint="You may need to schedule it alongside certain science courses."
          />
          <Row
            title="Satellite School"
            description={<>Shared-time vocational program in Paramus. <Link className={link} href="/courses/satellite-school" aria-label="View Satellite School">View</Link></>}
            hint="Ask your counselor how it fits your schedule and how credits count."
          />
          <Row
            title="Virtual High School"
            description={<>Online courses your school does not offer. <Link className={link} href="/courses/virtual-high-school-vhs" aria-label="View Virtual High School">View</Link></>}
            hint="Ask your counselor about enrollment and credit."
          />
        </Rows>
      </Section>
      <Section split title="Counselor contact" description="Ask about scheduling, enrollment or credits.">
        <div className="flex flex-col items-start gap-2 text-[15px]">
          {counselor && <a className={link} href={`mailto:${counselor.email}`}>Email {counselor.name} (Pascack Hills)</a>}
          <a className={link} href={HILLS_COUNSELING}>Pascack Hills counselor directory</a>
          <a className={link} href={VALLEY_COUNSELING}>Pascack Valley counselor directory</a>
        </div>
      </Section>
    </div>
  );
}
