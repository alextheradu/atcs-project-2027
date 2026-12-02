"use client";

import { useState, useTransition } from "react";
import { SAVE_INTERRUPTED } from "@/components/draft-state";
import { Hint } from "@/components/ui/hint";
import { setWanted } from "@/lib/recommend/actions";

/** "I want to take this": puts the class on the student's wanted list, so the Board suggests a year for it. */
export function WantButton({ slug, initial }: { slug: string; initial: boolean }) {
  const [wanted, setLocal] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const toggle = () => {
    const next = !wanted;
    setError(null);
    setLocal(next);
    start(async () => {
      try {
        const r = await setWanted({ slug, wanted: next });
        if (!r.ok) { setLocal(!next); setError(r.error); }
      } catch { setLocal(!next); setError(SAVE_INTERRUPTED); }
    });
  };
  return (
    <span className="flex flex-wrap items-center gap-2">
      <button type="button" className="btn" aria-pressed={wanted} disabled={pending} onClick={toggle}>
        {wanted ? "On my want list" : "I want to take this"}
      </button>
      <Hint label="About the want list">Your board suggests a year for classes on your want list. It does not add the class or promise a seat.</Hint>
      {error && <span role="alert" className="text-sm text-red">{error}</span>}
    </span>
  );
}
