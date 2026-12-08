import { Suspense } from "react";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ClearDrafts } from "@/components/draft-state";
import { FreshDocument } from "@/components/fresh-document";
import { ClassExample, PathExample, StatusExample } from "@/components/landing/examples";
import { MiniBoard } from "@/components/landing/mini-board";
import { EndStaleSession } from "@/components/session-guard";
import { SignInCard } from "@/components/sign-in-card";
import { getCurrentSession, getCurrentUser, getUserSecurityPrefs } from "@/lib/auth";
import { TAB_CLAIMED_COOKIE } from "@/lib/auth/tab-session";
import { homeFor } from "@/lib/nav";

async function RedirectIfSignedIn() {
  const user = await getCurrentUser();
  if (!user) return <ClearDrafts />;
  const [session, security] = await Promise.all([getCurrentSession(), getUserSecurityPrefs(user.id)]);
  const claimed = (await cookies()).get(TAB_CLAIMED_COOKIE)?.value;
  if (!session || !security.signOutOnLeave || claimed !== session.id) redirect(homeFor(user.role));
  // Returning to "/" with an already-claimed session means the user left and came back.
  return (
    <>
      <ClearDrafts />
      <EndStaleSession />
    </>
  );
}

async function SignInSlot() {
  const user = await getCurrentUser();
  const [session, security] = user ? await Promise.all([getCurrentSession(), getUserSecurityPrefs(user.id)]) : [null, null];
  const claimed = (await cookies()).get(TAB_CLAIMED_COOKIE)?.value;
  const returnedReason = user && session && security?.signOutOnLeave && claimed === session.id ? "left" : null;
  return <SignInCard returnedReason={returnedReason} />;
}

const FRAME = "mx-auto w-full max-w-[1180px] px-5 md:px-8";
const SPLIT = "grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16";
const SIGN_IN_LINK = "inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-accent-ink underline-offset-4 hover:underline";

const PLANNING_STEPS = [
  {
    title: "Build your Board",
    description: "Add classes you’ve taken and classes you want to take. The Board puts subjects in rows and grades 9 through 12 in columns, so you can see all four years together.",
  },
  {
    title: "See what you still need to graduate",
    description: "Your credit totals update as you edit. An outlined space in a subject row shows where you still need a class, and selecting it brings up options that count toward that requirement.",
  },
  {
    title: "Find a class you can take next",
    description: "Browse Classes to see prerequisites from the Program of Studies and how they apply to you. Use Pathways to see what usually comes next, or request a placement review when one is available.",
  },
];

const CLOSER_LOOK = [
  {
    title: "One line tells you where you stand",
    description: "The top of your Board always says how many credits you have and how many spots are still empty. Each subject says if it is covered or how many classes it still needs, so you never have to add anything up yourself.",
    example: <StatusExample />,
  },
  {
    title: "Every class answers “can I take this?”",
    description: "A class page checks its prerequisites from the Program of Studies against your Board and gives you the answer first. When a rule needs a person, like a teacher recommendation, it says so. Nothing here blocks your plan.",
    example: <ClassExample />,
  },
  {
    title: "Pathways show what usually comes next",
    description: "Each subject has a map drawn like the Typical Paths charts in the Program of Studies: years across, levels stacked. Your own classes are marked, so you can see where you are and where each choice leads.",
    example: <PathExample />,
  },
];

const ALSO = [
  {
    title: "Import your transcript",
    description: "Choose your transcript PDF and the planner reads it in your browser. The file is never uploaded, and you check each class before anything is saved.",
  },
  {
    title: "Ask for a placement review",
    description: "If you miss a prerequisite for a class you want, you can explain why and ask the department supervisor to take a look.",
  },
  {
    title: "Send your plan to your counselor",
    description: "Submit your Board for review. Your counselor can leave comments, ask for changes or approve it.",
  },
  {
    title: "Add more than you need",
    description: "Requirements are a minimum. Any box on the Board takes extra classes, like a fourth year of science or a second elective.",
  },
  {
    title: "Plan for college too",
    description: "Under the Board, see how your years of each subject compare with what colleges usually look for. It is a suggestion, not a graduation rule.",
  },
  {
    title: "Print it or use your phone",
    description: "Print your plan on one page for a meeting. On a phone, the Board shows one grade at a time.",
  },
];

const STAFF = [
  "Open any student’s Board, read only.",
  "See who is missing a requirement or is under the credit minimum.",
  "Review submitted plans: comment, ask for changes or approve.",
  "See how many students plan to take each class.",
  "Decide placement reviews for your department.",
  "Keep classes, requirement tags and prerequisite rules up to date.",
];

const DATA = [
  {
    title: "What it keeps",
    description: "Your Google name and email, your Board, the classes and grades you add, and what you write in a placement review.",
  },
  {
    title: "What it never asks for",
    description: "Your birthday, student ID, state ID, address or anything about your parents. Transcript files stay on your device.",
  },
  {
    title: "What you can do",
    description: "Download everything stored about you, or delete your account from Settings. No ads, and nothing is sold.",
  },
];

const QUESTIONS = [
  {
    question: "Do I need a transcript to get started?",
    answer: "You can start with a blank Board and add past classes by hand. If you have a PDF transcript, you can import it later and review the classes before adding them.",
  },
  {
    question: "Can I start in eighth grade?",
    answer: "If you’re 13 or older, choose eighth grade after signing in. A few questions about your classes and interests help the planner build a starter draft for ninth grade.",
  },
  {
    question: "Does the planner enroll me in classes?",
    answer: "Use your Board to explore options and talk them through with your counselor. Your school handles course selection and makes final placement decisions.",
  },
  {
    question: "Is this an official school tool?",
    answer: "It is an unofficial tool made by a student. Its requirements and prerequisites come from the district’s Program of Studies, but the school always has the final say.",
  },
  {
    question: "Who can see my Board?",
    answer: "You can. Counselors and admins can look at it but cannot change it. Other students cannot see it. Your grades are encrypted, and only you can see them.",
  },
  {
    question: "Does it use AI?",
    answer: "Every answer comes from fixed rules taken from the Program of Studies, so the same Board always gets the same answer.",
  },
];

export default function Home() {
  return (
    <div className="min-h-dvh">
      <Suspense>
        <RedirectIfSignedIn />
      </Suspense>
      <FreshDocument />

      <a href="#content" className="skip-link">Skip to content</a>
      <header className={`${FRAME} flex min-h-16 flex-wrap items-center justify-between gap-x-4`}>
        <span className="text-[16px] font-bold tracking-[-0.02em]">Course Planner</span>
        <nav aria-label="Main" className="flex flex-wrap items-center gap-x-4 sm:gap-x-7">
          <a href="#how-it-works" className="inline-flex min-h-11 items-center text-sm font-medium text-muted underline-offset-4 hover:text-fg hover:underline">
            How it works
          </a>
          <a href="#questions" className="hidden min-h-11 items-center text-sm font-medium text-muted underline-offset-4 hover:text-fg hover:underline sm:inline-flex">
            Questions
          </a>
          <a href="#sign-in" className={SIGN_IN_LINK}>Sign in</a>
        </nav>
      </header>

      <main id="content" tabIndex={-1}>
        <section aria-labelledby="landing-title" className={`${FRAME} ${SPLIT} pb-16 pt-8 sm:pb-20 sm:pt-12 lg:items-center lg:pb-24 lg:pt-16`}>
          <div>
            <h1 id="landing-title" className="max-w-[15ch] text-[40px] font-bold leading-[1.04] tracking-[-0.035em] md:text-[52px]">
              Your whole <span className="whitespace-nowrap">high school</span> plan on one Board.
            </h1>
            <p className="mt-5 max-w-[42ch] text-[17px] leading-relaxed text-muted">
              Plan your classes at Pascack Hills or Pascack Valley. See what you still need to graduate and what you can take next.
            </p>

            <div id="sign-in" tabIndex={-1} className="mt-8 max-w-[400px] scroll-mt-6 rounded-[14px]">
              <Suspense fallback={<div className="soft h-[210px]" />}>
                <SignInSlot />
              </Suspense>
            </div>
          </div>
          <MiniBoard />
        </section>

        <section id="how-it-works" aria-labelledby="how-it-works-title" tabIndex={-1} className={`${FRAME} ${SPLIT} scroll-mt-6 pb-16 sm:pb-20 lg:pb-24`}>
          <h2 id="how-it-works-title" className="text-[28px] font-bold leading-[1.15] tracking-[-0.025em]">
            How it works
          </h2>
          <ol className="num list-decimal space-y-7 ps-6 marker:font-semibold marker:text-muted lg:-ms-2 lg:ps-0">
            {PLANNING_STEPS.map(({ title, description }) => (
              <li key={title} className="ps-2">
                <h3 className="text-[20px] font-bold leading-snug">{title}</h3>
                <p className="mt-2 max-w-[58ch] text-base leading-relaxed text-muted">{description}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="closer-title" className={`${FRAME} pb-16 sm:pb-20 lg:pb-24`}>
          <h2 id="closer-title" className="text-[28px] font-bold leading-[1.15] tracking-[-0.025em]">
            A closer look
          </h2>
          <div className="mt-10 space-y-14 lg:mt-14 lg:space-y-24">
            {CLOSER_LOOK.map(({ title, description, example }, i) => (
              <div key={title} className="grid gap-6 lg:grid-cols-2 lg:items-center lg:gap-16">
                <div className={i % 2 === 1 ? "lg:order-last" : undefined}>
                  <h3 className="max-w-[22ch] text-[20px] font-bold leading-snug">{title}</h3>
                  <p className="mt-2 max-w-[52ch] text-base leading-relaxed text-muted">{description}</p>
                </div>
                {example}
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="also-title" className="bg-fill">
          <div className={`${FRAME} ${SPLIT} py-14 sm:py-20`}>
            <h2 id="also-title" className="text-[28px] font-bold leading-[1.15] tracking-[-0.025em]">
              Also in the planner
            </h2>
            <dl className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
              {ALSO.map(({ title, description }) => (
                <div key={title}>
                  <dt className="text-[17px] font-bold leading-snug">{title}</dt>
                  <dd className="mt-1.5 text-[15px] leading-relaxed text-muted">{description}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section aria-labelledby="staff-title" className={`${FRAME} ${SPLIT} py-16 sm:py-20 lg:py-24`}>
          <div>
            <h2 id="staff-title" className="text-[28px] font-bold leading-[1.15] tracking-[-0.025em]">
              For counselors and supervisors
            </h2>
            <p className="mt-3 max-w-[38ch] text-base leading-relaxed text-muted">
              The same Boards, seen from the other side. An admin gives staff access one person at a time. A school email address alone never does.
            </p>
          </div>
          <ul className="flex flex-col gap-0.5">
            {STAFF.map((line) => (
              <li key={line} className="soft px-4 py-3 text-[15px]">{line}</li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="data-title" className={`${FRAME} ${SPLIT} pb-16 sm:pb-20 lg:pb-24`}>
          <div>
            <h2 id="data-title" className="text-[28px] font-bold leading-[1.15] tracking-[-0.025em]">
              Your data
            </h2>
            <p className="mt-3 max-w-[38ch] text-base leading-relaxed text-muted">
              The short version. The <Link href="/privacy" className="font-medium text-accent-ink underline-offset-4 hover:underline">privacy policy</Link> has the rest.
            </p>
          </div>
          <dl className="space-y-7">
            {DATA.map(({ title, description }) => (
              <div key={title}>
                <dt className="text-[20px] font-bold leading-snug">{title}</dt>
                <dd className="mt-2 max-w-[58ch] text-base leading-relaxed text-muted">{description}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section id="questions" aria-labelledby="questions-title" tabIndex={-1} className="scroll-mt-6 bg-fill">
          <div className={`${FRAME} ${SPLIT} py-14 sm:py-20`}>
            <h2 id="questions-title" className="text-[28px] font-bold leading-[1.15] tracking-[-0.025em]">
              Before you start
            </h2>
            <div>
              <dl className="space-y-7">
                {QUESTIONS.map(({ question, answer }) => (
                  <div key={question}>
                    <dt className="text-[20px] font-bold leading-snug">{question}</dt>
                    <dd className="mt-2 max-w-[58ch] text-base leading-relaxed text-muted">{answer}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </section>

        <section aria-labelledby="start-title" className={`${FRAME} py-16 sm:py-20 lg:py-24`}>
          <h2 id="start-title" className="max-w-[18ch] text-[28px] font-bold leading-[1.15] tracking-[-0.025em] md:text-[40px] md:leading-[1.08]">
            Start with the classes you have already taken.
          </h2>
          <p className="mt-4 max-w-[46ch] text-[17px] leading-relaxed text-muted">
            Sign in with your school Google account, add a few classes, and the Board shows what is left.
          </p>
          <a href="#sign-in" className="btn btn-lg mt-7">
            Sign in to start your Board <span aria-hidden="true">↑</span>
          </a>
        </section>
      </main>

      <footer className={`${FRAME} flex flex-wrap items-center justify-between gap-x-6 py-6`}>
        <p className="text-[13px] text-muted">
          An unofficial tool. Not affiliated with the Pascack Valley Regional High School District.
        </p>
        <nav aria-label="Legal" className="flex gap-4 text-[13px]">
          <Link href="/privacy" className="inline-flex min-h-11 items-center text-muted underline-offset-4 hover:text-fg hover:underline">
            Privacy
          </Link>
          <Link href="/terms" className="inline-flex min-h-11 items-center text-muted underline-offset-4 hover:text-fg hover:underline">
            Terms
          </Link>
        </nav>
      </footer>
    </div>
  );
}
