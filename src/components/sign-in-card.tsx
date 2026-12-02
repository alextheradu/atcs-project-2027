"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { beginSignIn, confirmAgeAndSignIn, type SignInStep } from "@/lib/account/actions";
import { TAB_OAUTH_PENDING_KEY, parseSessionReason, type SessionEndReason } from "@/lib/auth/tab-session";
import { answerAge } from "@/lib/onboarding/actions";

const ERRORS: Record<string, string> = {
  domain_not_allowed: "That email domain is not allowed yet. Use your school Google account.",
  invite_required: "Sign-up is invite only right now. Ask an admin for an invite.",
  account_unlinked: "That Google account is no longer linked to an account here. Sign in with your main school account.",
  email_not_verified: "Google says that email is not verified.",
  age_required: "Tell us if you are 13 or older first.",
  under_13: "This tool is for students 13 and older.",
  rate_limited: "Too many attempts. Wait a few minutes and try again.",
  AccessDenied: "Sign-in was denied.",
};

const REASON_MESSAGES: Record<SessionEndReason, string> = {
  timeout: "Signed out after being away. Sign in again to continue.",
  left: "You left the page, so your session ended. Sign in again to continue.",
};

function markOAuthPending() {
  try {
    window.sessionStorage.setItem(TAB_OAUTH_PENDING_KEY, "1");
  } catch {}
}

export function SignInCard({ returnedReason = null }: { returnedReason?: SessionEndReason | null }) {
  // The server decides: a browser that already said "13 or older" goes to Google, any other gets the question.
  const [state, begin, starting] = useActionState<SignInStep | null>(beginSignIn, null);
  // Under 13 stores no age, only a short lived signed block. "13 or older" is a short lived signed flag.
  const [saidUnder, setSaidUnder] = useState(false);
  const ask = useRef<HTMLDialogElement>(null);
  const params = useSearchParams();
  const error = params.get("error");
  const reason = parseSessionReason(params.get("reason")) ?? returnedReason;
  const under = saidUnder || state?.step === "blocked";

  // A new answer from the server each time, so the question opens again after it was closed.
  useEffect(() => {
    if (state?.step === "ask" && !ask.current?.open) ask.current?.showModal();
  }, [state]);

  return (
    <div className="soft w-full max-w-[400px] p-5">
      <h2 className="text-[20px] font-bold">Sign in</h2>
      <p className="mt-0.5 text-[14px] text-muted">Use your school Google account.</p>

      {under ? (
        <div className="mt-6" role="status">
          <p className="text-[15px] font-semibold">Come back when you are 13.</p>
          <p className="mt-1 text-[14px] text-muted">This tool is for students 13 and older. We did not save anything. Ask a parent or your school if you need help with course selection.</p>
        </div>
      ) : (
        <>
          {error && (
            <p role="alert" className="mt-4 text-[14px] text-red">
              {ERRORS[error] ?? "Could not sign you in."}
            </p>
          )}
          {!error && reason && (
            <div role="status" className="mt-4 flex items-start gap-2.5 rounded-[10px] bg-fill-2 px-3.5 py-2.5 text-[13px] leading-snug text-fg">
              <span aria-hidden className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-yellow" />
              <span>{REASON_MESSAGES[reason]}</span>
            </div>
          )}
          <form action={begin} onSubmit={markOAuthPending} className="mt-5">
            <Button variant="primary" size="lg" className="w-full" type="submit" disabled={starting}>
              Continue with Google
            </Button>
          </form>
        </>
      )}

      <dialog
        ref={ask}
        aria-labelledby="age-question"
        onClick={(e) => e.target === ask.current && ask.current?.close()}
        className="m-auto w-[calc(100%-32px)] max-w-[380px] rounded-[20px] bg-fill p-6 text-fg backdrop:bg-black/60"
      >
        <h2 id="age-question" className="text-[20px] font-bold tracking-[-0.02em]">Are you 13 or older?</h2>
        <p className="mt-1.5 text-[14px] leading-relaxed text-muted">
          This tool is for students 13 and older. We remember only your answer, never your age or birthday.
        </p>
        <div className="mt-6 flex flex-col gap-2.5">
          <form action={confirmAgeAndSignIn} onSubmit={markOAuthPending}>
            <Button variant="primary" size="lg" className="w-full" type="submit">Yes, I am 13 or older</Button>
          </form>
          <Button
            size="lg"
            className="w-full"
            onClick={() => {
              setSaidUnder(true);
              ask.current?.close();
              void answerAge(false);
            }}
          >
            No, I am under 13
          </Button>
        </div>
      </dialog>
    </div>
  );
}
