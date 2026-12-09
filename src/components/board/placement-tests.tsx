import Link from "next/link";
import { Row, Rows, Section } from "@/components/ui/page";
import { db } from "@/lib/db";
import { placementInfoFor } from "@/lib/placement-tests";

const link = "font-medium text-accent-ink underline-offset-4 hover:underline";
const day = (d: Date) => d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

/**
 * For incoming 9th graders: which subjects use a placement test, what else the school looks at, and the test
 * dates staff have posted. The words come from the Program of Studies, except that English, history and world language
 * have a test at all, which the owner confirmed. Nothing here is a placement.
 */
export async function PlacementTests({ userId }: { userId: string }) {
  const [profile, dates] = await Promise.all([
    db.studentProfile.findUnique({ where: { userId }, select: { eighthMath: true } }),
    db.timelineEvent.findMany({
      where: { kind: "PLACEMENT_TEST", audience: { in: ["INCOMING", "ALL"] }, OR: [{ closesAt: { gte: new Date() } }, { closesAt: null, opensAt: { gte: new Date() } }] },
      orderBy: { opensAt: "asc" },
      select: { id: true, label: true, opensAt: true, closesAt: true },
    }),
  ]);
  const info = placementInfoFor(profile?.eighthMath);
  const slugs = [...new Set(info.flatMap((p) => p.classes))];
  const names = new Map((await db.course.findMany({ where: { slug: { in: slugs }, archived: false }, select: { slug: true, name: true } })).map((c) => [c.slug, c.name]));
  const tests = info.filter((p) => p.test);
  const others = info.filter((p) => !p.test);

  const rows = (list: typeof info) => (
    <Rows>
      {list.map((p) => (
        <Row
          key={p.key}
          title={p.title}
          description={
            <div className="space-y-2">
              <p>{p.what} <span className="num whitespace-nowrap">p. {p.page}</span></p>
              {p.test && p.looksAt.length > 0 && <p>The school looks at: {p.looksAt.map((x) => x[0].toLowerCase() + x.slice(1)).join(", ")}.</p>}
              {p.classes.some((s) => names.has(s)) && (
                <p>
                  Decides between:{" "}
                  {p.classes.filter((s) => names.has(s)).map((s, i) => (
                    <span key={s}>{i > 0 && ", "}<Link className={link} href={`/courses/${s}`}>{names.get(s)}</Link></span>
                  ))}
                </p>
              )}
            </div>
          }
        />
      ))}
    </Rows>
  );

  return (
    <div className="space-y-8">
      <Section
        split
        title="Test dates"
        description="Posted by the school."
        hint="The Program of Studies says details for incoming 9th graders are posted separately, so dates only show here once staff add them. Your middle school or counselor will also tell you."
      >
        {dates.length > 0 ? (
          <ul className="list">
            {dates.map((d) => (
              <li key={d.id} className="flex flex-wrap items-baseline justify-between gap-x-6 py-2.5 text-[15px]">
                <span className="font-medium">{d.label}</span>
                <span className="num text-muted">{day(d.opensAt)}{d.closesAt ? ` to ${day(d.closesAt)}` : ""}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[15px] text-muted">No dates posted yet. Ask your middle school counselor when the tests are.</p>
        )}
      </Section>
      <Section
        split
        title="Placement tests"
        description="For classes with more than one level in 9th grade."
        hint="A test is one part of the decision. The department supervisor places you, and you can ask for a placement review if you disagree."
      >
        {rows(tests)}
        {!profile?.eighthMath || profile.eighthMath === "UNSURE" ? (
          <p className="mt-3 text-[13px] text-muted">Both math tests are listed because we do not know your 8th grade math class yet. Open a math class on your board to add it.</p>
        ) : null}
      </Section>
      {others.length > 0 && (
        <Section split title="No test" description="Placed by the department, with no test in the Program of Studies.">
          {rows(others)}
        </Section>
      )}
    </div>
  );
}
