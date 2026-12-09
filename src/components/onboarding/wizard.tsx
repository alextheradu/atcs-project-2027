"use client";

import { Hint } from "@/components/ui/hint";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { DraftNotice, SAVE_INTERRUPTED, useDraftState } from "@/components/draft-state";
import { Button } from "@/components/ui/button";
import { LEARN_CARDS } from "@/lib/learn/content";
import { acceptPolicies, chooseGrade, finishOnboarding, saveCurrentBackground, saveIncomingBackground, saveMajor, setStep } from "@/lib/onboarding/actions";
import { HONESTY_TEXT } from "@/lib/onboarding/schemas";
import { cn } from "@/lib/utils";

interface InitialAnswers {
  grade?: number | null;
  ageConfirmed?: boolean;
  policiesAccepted?: boolean;
  eighthMath?: string;
  eighthMathGrade?: string;
  scienceGrade?: string;
  englishGrade?: string;
  historyGrade?: string;
  languageStudied?: string;
  languageLevel?: number;
  interests?: string[];
  honestyConfirmed?: boolean;
  intendedMajor?: string;
}

interface Props {
  startStep: number;
  /** An onboarded student asked to accept a new policy version: accept, then straight back to the app. */
  reprompt?: boolean;
  cohort: "CURRENT" | "INCOMING_8" | null;
  initial?: InitialAnswers;
  policies: { id: string; kind: string; title: string; summary: string; href: string }[];
  interests: { slug: string; label: string }[];
  needsAgeBox: boolean;
}

const GRADE_OPTS = ["A_PLUS", "A", "A_MINUS", "B_PLUS", "B", "B_MINUS", "C_PLUS", "C", "C_MINUS", "D_PLUS", "D"];
const GRADE_LABEL: Record<string, string> = { A_PLUS: "A+", A: "A", A_MINUS: "A-", B_PLUS: "B+", B: "B", B_MINUS: "B-", C_PLUS: "C+", C: "C", C_MINUS: "C-", D_PLUS: "D+", D: "D" };
/** "Prefer not to say" is its own choice on the form. Like "I don't know yet", it stores no grade. */
const NO_ANSWER = "NO_ANSWER";
const answered = (v: string) => (v === NO_ANSWER ? "" : v);
const TITLES = ["Your grade", "Privacy and terms", "The basics", "About you", "Your goals", "Notifications", "Done"];

function GradeSelect({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="space-y-1 text-[14px]">
      <span className="text-muted">{label}</span>
      <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">I don&apos;t know yet</option>
        <option value={NO_ANSWER}>Prefer not to say</option>
        {GRADE_OPTS.map((g) => <option key={g} value={g}>{GRADE_LABEL[g]}</option>)}
      </select>
    </label>
  );
}

export function Wizard({ startStep, reprompt = false, cohort: startCohort, initial, policies, interests, needsAgeBox }: Props) {
  const router = useRouter();
  const [step, setStepState] = useState(Math.min(startStep, 6));
  const [cohort, setCohort] = useState(startCohort);
  const [selectedGrade, setSelectedGrade] = useState<number | null>(initial?.grade ?? null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const [ageOk, setAgeOk] = useState(initial?.ageConfirmed ?? false);
  const [agreed, setAgreed] = useState(initial?.policiesAccepted ?? false);
  const [card, setCard] = useState(0);
  const [form, setForm, backgroundDraft] = useDraftState("onboarding:background", {
    eighthMath: initial?.eighthMath ?? "",
    eighthMathGrade: initial?.eighthMathGrade ?? "",
    scienceGrade: initial?.scienceGrade ?? "",
    englishGrade: initial?.englishGrade ?? "",
    historyGrade: initial?.historyGrade ?? "",
    languageStudied: initial?.languageStudied ?? "none",
    languageLevel: initial?.languageLevel ?? 1,
    start: "blank" as "blank" | "import",
  });
  const [picked, setPicked, interestDraft] = useDraftState<string[]>("onboarding:interests", initial?.interests ?? []);
  const [honest, setHonest] = useState(initial?.honestyConfirmed ?? false);
  const [major, setMajor, majorDraft] = useDraftState("onboarding:major", initial?.intendedMajor ?? "");

  const go = (n: number) => { setError(null); setStepState(n); };
  function back(prev: number) {
    setError(null);
    start(async () => {
      try {
        const r = await setStep(prev);
        if (!r.ok) setError(r.error ?? "That did not work.");
        else go(prev);
      } catch { setError(SAVE_INTERRUPTED); }
    });
  }
  function run(fn: () => Promise<{ ok: boolean; error?: string }>, next: number) {
    setError(null);
    start(async () => {
      try {
        const r = await fn();
        if (!r.ok) setError(r.error ?? "That did not work.");
        else {
          if (step === 3) { backgroundDraft.commit(form); interestDraft.commit(picked); }
          if (step === 4) majorDraft.commit(major);
          go(next);
        }
      } catch { setError(SAVE_INTERRUPTED); }
    });
  }
  const set = (k: keyof typeof form, v: string | number) => setForm((f) => ({ ...f, [k]: v }));

  const lang = { languageStudied: form.languageStudied, languageLevel: form.languageStudied === "none" ? null : form.languageLevel };

  return (
    <div className="mx-auto w-full max-w-[560px]">
      <p className="num text-muted" aria-live="polite">Step {Math.min(step + 1, 7)} of 7 · {TITLES[step]}</p>
      <div className="mt-2 flex gap-1" aria-hidden>
        {TITLES.map((_, i) => <span key={i} className={cn("h-0.5 flex-1 rounded-full", i <= step ? "bg-fg" : "bg-line-strong")} />)}
      </div>

      <div className="mt-10 space-y-6">
        <DraftNotice drafts={[backgroundDraft, interestDraft, majorDraft]} />
        {step === 0 && (
          <>
            <h1 className="text-[28px] font-bold leading-tight tracking-[-0.025em]">What grade are you in?</h1>
            <p className="text-[14px] text-muted">This sets up your board. Pick the grade you are in right now.</p>
            <div className="grid grid-cols-5 gap-2">
              {[8, 9, 10, 11, 12].map((g) => (
                <Button key={g} variant={selectedGrade === g ? "primary" : "default"} disabled={pending} onClick={() => run(async () => { const r = await chooseGrade({ grade: g }, ageOk); if (r.ok) { setCohort(g === 8 ? "INCOMING_8" : "CURRENT"); setSelectedGrade(g); } return r; }, 1)}>
                  {g}th
                </Button>
              ))}
            </div>
            {needsAgeBox && (
              <label className="flex items-center gap-2 text-[14px]">
                <input type="checkbox" checked={ageOk} onChange={(e) => setAgeOk(e.target.checked)} /> I am 13 or older
              </label>
            )}
          </>
        )}

        {step === 1 && (
          <>
            <h1 className="text-[28px] font-bold leading-tight tracking-[-0.025em]">Privacy and terms</h1>
            <ul className="list">
              {policies.map((p) => (
                <li key={p.id} className="py-3">
                  <a href={p.href} target="_blank" rel="noreferrer" className="text-sm font-medium underline-offset-4 hover:underline">{p.title}</a>
                  <p className="mt-1 text-[14px] text-muted">{p.summary}</p>
                </li>
              ))}
            </ul>
            <label className="flex items-start gap-2 text-[14px]">
              <input type="checkbox" className="mt-0.5" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
              I have read the privacy policy and terms and I agree.
            </label>
            <div className="flex gap-2">
              {!reprompt && <Button disabled={pending} onClick={() => back(0)}>Back</Button>}
              <Button variant="primary" disabled={!agreed || pending} onClick={() => (reprompt ? start(async () => { setError(null); try { const r = await acceptPolicies(); if (r.ok) router.push("/board"); else setError(r.error ?? "That did not work."); } catch { setError(SAVE_INTERRUPTED); } }) : run(acceptPolicies, 2))}>Continue</Button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <h1 className="text-[28px] font-bold leading-tight tracking-[-0.025em]">{LEARN_CARDS[card].title}</h1>
            <div className="min-h-[7rem] space-y-3 text-sm leading-relaxed" aria-live="polite">
              {LEARN_CARDS[card].body.map((p) => <p key={p}>{p}</p>)}
            </div>
            <div className="flex items-center justify-between">
              <span className="num text-muted">{card + 1} / {LEARN_CARDS.length}</span>
              <span className="flex gap-2">
                <Button variant="ghost" disabled={pending} onClick={() => run(() => setStep(3), 3)}>Skip</Button>
                <Button disabled={pending} onClick={() => (card > 0 ? setCard(card - 1) : back(1))}>Back</Button>
                <Button variant="primary" disabled={pending} onClick={() => (card < LEARN_CARDS.length - 1 ? setCard(card + 1) : run(() => setStep(3), 3))}>
                  {card < LEARN_CARDS.length - 1 ? "Next" : "Done"}
                </Button>
              </span>
            </div>
            <p className="text-[13px] text-muted">You can read these again any time in Help.</p>
          </>
        )}

        {step === 3 && cohort === "CURRENT" && (
          <>
            <h1 className="text-[28px] font-bold leading-tight tracking-[-0.025em]">A little about your past courses</h1>
            <p className="text-[14px] text-muted">This helps us check which math classes you can take.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-[14px]">
                <span className="text-muted">Math in 8th grade</span>
                <select className="input" value={form.eighthMath} onChange={(e) => set("eighthMath", e.target.value)}>
                  <option value="">Choose one</option>
                  <option value="ALGEBRA_I">Algebra I</option>
                  <option value="PRE_ALGEBRA">Pre-Algebra or Math 8</option>
                  <option value="GEOMETRY">Geometry</option>
                  <option value="UNSURE">Not sure</option>
                </select>
              </label>
              <GradeSelect label="Math grade" value={form.eighthMathGrade} onChange={(v) => set("eighthMathGrade", v)} />
            </div>
            <label className="block space-y-1 text-[14px]">
              <span className="text-muted">World language you studied before high school</span>
              <select className="input" value={form.languageStudied} onChange={(e) => set("languageStudied", e.target.value)}>
                <option value="none">None</option>
                {["chinese", "french", "italian", "spanish"].map((l) => <option key={l} value={l} className="capitalize">{l[0].toUpperCase() + l.slice(1)}</option>)}
              </select>
            </label>
            <fieldset className="space-y-2 text-[14px]">
              <legend className="text-muted">Got a transcript?</legend>
              <label className="flex items-center gap-2"><input type="radio" name="start" checked={form.start === "blank"} onChange={() => set("start", "blank")} /> No, start with an empty board</label>
              <label className="flex items-center gap-2"><input type="radio" name="start" checked={form.start === "import"} onChange={() => set("start", "import")} /> Yes, import my transcript at the end</label>
            </fieldset>
            <div className="flex gap-2">
              <Button disabled={pending} onClick={() => back(2)}>Back</Button>
              <Button variant="primary" disabled={!form.eighthMath || pending} onClick={() => run(() => saveCurrentBackground({ eighthMath: form.eighthMath, eighthMathGrade: answered(form.eighthMathGrade), languageStudied: form.languageStudied, languageLevel: lang.languageLevel, start: form.start }), 4)}>Continue</Button>
            </div>
          </>
        )}

        {step === 3 && cohort === "INCOMING_8" && (
          <>
            <h1 className="text-[28px] font-bold leading-tight tracking-[-0.025em]">Tell us about you</h1>
            <p role="note" className="soft p-4 text-[14px] leading-relaxed">{HONESTY_TEXT}</p>
            <fieldset>
              <legend className="mb-2 text-[14px] text-muted">What are you interested in? Pick any.</legend>
              <div className="flex flex-wrap gap-2">
                {interests.map((i) => (
                  <button key={i.slug} type="button" aria-pressed={picked.includes(i.slug)} onClick={() => setPicked((p) => (p.includes(i.slug) ? p.filter((x) => x !== i.slug) : [...p, i.slug]))}
                    className={cn("btn btn-sm", picked.includes(i.slug) && "btn-primary")}>
                    {i.label}
                  </button>
                ))}
              </div>
            </fieldset>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-[14px]">
                <span className="text-muted">Math in 8th grade</span>
                <select className="input" value={form.eighthMath} onChange={(e) => set("eighthMath", e.target.value)}>
                  <option value="">Choose one</option>
                  <option value="ALGEBRA_I">Algebra I</option>
                  <option value="PRE_ALGEBRA">Pre-Algebra or Math 8</option>
                  <option value="GEOMETRY">Geometry</option>
                  <option value="UNSURE">Not sure</option>
                </select>
              </label>
              <GradeSelect label="Math grade" value={form.eighthMathGrade} onChange={(v) => set("eighthMathGrade", v)} />
              <label className="space-y-1 text-[14px]">
                <span className="text-muted">World language (optional)</span>
                <select className="input" value={form.languageStudied} onChange={(e) => set("languageStudied", e.target.value)}>
                  <option value="none">None</option>
                  {["chinese", "french", "italian", "spanish"].map((l) => <option key={l} value={l}>{l[0].toUpperCase() + l.slice(1)}</option>)}
                </select>
              </label>
              {form.languageStudied !== "none" && (
                <label className="space-y-1 text-[14px]">
                  <span className="text-muted">Level</span>
                  <select className="input" value={form.languageLevel} onChange={(e) => set("languageLevel", Number(e.target.value))}>
                    {[1, 2, 3].map((n) => <option key={n} value={n}>Level {n}</option>)}
                  </select>
                </label>
              )}
            </div>
            {/* In the open, not folded: an A- or better here is what puts an Honors option next to the 9th grade draft. */}
            <fieldset className="space-y-2">
              <legend className="flex items-center gap-1.5 text-[14px] text-muted">
                Your other grades this year (optional)
                <Hint label="About your other grades">With an A- or better, your board also offers a higher level, like Honors, for that subject. It is an option to consider, and the school decides your real placement.</Hint>
              </legend>
              <div className="grid gap-3 sm:grid-cols-3">
                <GradeSelect label="English grade" value={form.englishGrade} onChange={(v) => set("englishGrade", v)} />
                <GradeSelect label="History grade" value={form.historyGrade} onChange={(v) => set("historyGrade", v)} />
                <GradeSelect label="Science grade" value={form.scienceGrade} onChange={(v) => set("scienceGrade", v)} />
              </div>
            </fieldset>
            <p className="flex items-center gap-1.5 text-[13px] text-muted">Private, and labeled self-reported. You can change all of this later from your board.<Hint label="About this information">The grades you enter here are deleted at the end of your first appeal cycle. Your math class, language and interests stay until you change them or delete your account. See the privacy policy.</Hint></p>
            <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" checked={honest} onChange={(e) => setHonest(e.target.checked)} /> I&apos;m answering honestly</label>
            <div className="flex gap-2">
              <Button disabled={pending} onClick={() => back(2)}>Back</Button>
              <Button variant="primary" disabled={!form.eighthMath || !honest || pending} onClick={() => run(() => saveIncomingBackground({ interests: picked, eighthMath: form.eighthMath, eighthMathGrade: answered(form.eighthMathGrade), scienceGrade: answered(form.scienceGrade), englishGrade: answered(form.englishGrade), historyGrade: answered(form.historyGrade), languageStudied: form.languageStudied, languageLevel: lang.languageLevel, honest }), 4)}>Continue</Button>
            </div>
          </>
        )}

        {step === 4 && (
          <>
            <h1 className="text-[28px] font-bold leading-tight tracking-[-0.025em]">Anything you want to study or work in?</h1>
            <p className="text-[14px] text-muted">Optional. It helps with college requirement tips later, and you can change it any time from your board.</p>
            <input className="input" aria-label="Intended major or career" maxLength={120} placeholder="For example: nursing, engineering, undecided" value={major} onChange={(e) => setMajor(e.target.value)} />
            <div className="flex gap-2">
              <Button disabled={pending} onClick={() => back(3)}>Back</Button>
              <Button variant="primary" disabled={pending} onClick={() => run(() => saveMajor({ intendedMajor: major }), 5)}>Continue</Button>
              <Button variant="ghost" disabled={pending} onClick={() => run(() => setStep(5), 5)}>Skip</Button>
            </div>
          </>
        )}

        {step === 5 && (
          <>
            <h1 className="text-[28px] font-bold leading-tight tracking-[-0.025em]">Notifications and install</h1>
            <p className="flex items-center gap-1.5 text-[14px] text-muted">
              Turn on reminders any time in Settings, under your name.
              <Hint label="About reminders and the app">Email and push remind you about deadlines and placement review decisions. You can also install this as an app. On iPhone, push only works after you tap Share, then Add to Home Screen, on iOS 16.4 or later.</Hint>
            </p>
            <div className="flex gap-2">
              <Button disabled={pending} onClick={() => back(4)}>Back</Button>
              <Button variant="primary" disabled={pending} onClick={() => run(() => setStep(6), 6)}>Continue</Button>
            </div>
          </>
        )}

        {step >= 6 && (
          <>
            <h1 className="text-[28px] font-bold leading-tight tracking-[-0.025em]">You are set up</h1>
            <p className="text-[14px] text-muted">
              {cohort === "INCOMING_8"
                ? "We started your board with a draft for 9th grade, based on what you told us. It is not a placement. A supervisor decides your real classes."
                : cohort === "CURRENT" && form.start === "import"
                  ? "Your board is ready. Next, import your transcript so the classes you already took fill in."
                  : "Your board is ready. Empty spots show what you need to graduate. Click one to pick a class."}
            </p>
            {cohort === "CURRENT" && form.start === "import" ? (
              <div className="flex flex-wrap gap-2">
                <Button disabled={pending} onClick={() => back(5)}>Back</Button>
                <Button variant="primary" disabled={pending} onClick={() => start(async () => { const r = await finishOnboarding(); if (r.ok) router.push("/import"); else setError(r.error); })}>Import my transcript</Button>
                <Button variant="ghost" disabled={pending} onClick={() => start(async () => { const r = await finishOnboarding(); if (r.ok) router.push("/board?tour=1"); else setError(r.error); })}>Skip, open my board</Button>
              </div>
            ) : (
              <div className="flex gap-2">
                <Button disabled={pending} onClick={() => back(5)}>Back</Button>
                <Button variant="primary" disabled={pending} onClick={() => start(async () => { const r = await finishOnboarding(); if (r.ok) router.push("/board?tour=1"); else setError(r.error); })}>Open my board</Button>
              </div>
            )}
          </>
        )}

        {error && <p role="alert" className="text-[14px] text-red">{error}</p>}
      </div>
    </div>
  );
}
