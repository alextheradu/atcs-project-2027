export const instant = false;

import { OpenOnHash } from "@/components/open-on-hash";
import { Fold } from "@/components/ui/fold";
import { PageHeader } from "@/components/ui/page";
import { requirePageUser } from "@/lib/auth/page";
import { LEARN_CARDS } from "@/lib/learn/content";

const USING = [
  { id: "board", title: "The Board", body: ["Your plan for all four years. Each row is a subject, each column a grade.", "Outlined spots are what you still need to graduate: click one to see the classes that fill it. Any box takes extra classes too.", "Click a class to move it to another grade, mark it done, or remove it."] },
  { id: "classes", title: "Classes and Pathways", body: ["Every class in the Program of Studies. A class page tells you first whether you can take it, and why not if you can't.", "Pathways shows the order of classes in each subject and how moving up or down a level works."] },
  { id: "menu", title: "The menu under your name", body: ["Placement reviews, transcript import, settings and this page."] },
];

export default async function Help() {
  await requirePageUser();
  // One line per topic. The answer opens under it, so the page is a list to scan and not a wall to read.
  return (
    <div>
      <PageHeader title="Help" />
      <OpenOnHash />
      <div className="max-w-[72ch]">
        {[...USING, ...LEARN_CARDS].map((topic) => (
          <Fold key={topic.id} id={topic.id} title={topic.title}>
            <div className="space-y-2.5 text-[15px] leading-relaxed text-muted">
              {topic.body.map((p) => <p key={p}>{p}</p>)}
            </div>
          </Fold>
        ))}
      </div>
    </div>
  );
}
