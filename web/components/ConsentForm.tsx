"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import type { FirstSteps } from "@/lib/participant";
import { MINIMUM_AGE } from "@/lib/terms";
import { ConsentText } from "./ConsentText";

const PRIMARY = "rounded-full bg-accent px-5 py-2.5 font-semibold text-white hover:bg-accent-deep disabled:bg-line disabled:text-ink-faint";
// The two study answers are equals: "no" is a button of the same size, not a quiet link.
const SECOND = "rounded-full border border-line bg-surface px-5 py-2.5 font-semibold text-ink hover:border-accent hover:bg-accent-wash disabled:text-ink-faint disabled:hover:border-line disabled:hover:bg-surface";
const ERROR = "rounded-r-lg border-l-[3px] border-warn bg-warn-wash px-3.5 py-2.5 text-sm text-warn-ink";
const LINK = "text-accent underline underline-offset-2";

type Body = { confirm?: { adult: true; terms: true }; study?: "join" | "decline" };
export type Links = { terms: string; privacy: string };

/** Send the answer; resolves to whether it was saved. */
async function save(body: Body): Promise<boolean> {
  const response = await fetch("/api/consent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  return !!response && response.ok;
}

/**
 * The first steps after signing in, as far as they are still owed: the two
 * boxes (18 or older; the terms and the privacy notice), then the choice about
 * the usability study. Both answers to the study lead into EpiChat.
 */
export function ConsentForm({ markdown, ask, links }: { markdown: string; ask: FirstSteps; links: Links }) {
  const router = useRouter();
  const hint = useId();
  const [adult, setAdult] = useState(false);
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = !ask.terms || (adult && terms);

  async function send(study?: "join" | "decline") {
    setBusy(true);
    setError(null);
    const saved = await save({ ...(ask.terms ? { confirm: { adult: true, terms: true } } : {}), ...(study ? { study } : {}) });
    if (!saved) {
      setBusy(false);
      setError("That did not save. Please try again.");
      return;
    }
    // The chat sends on anyone who still owes the questionnaire.
    router.replace("/chat");
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-8">
      {ask.terms && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Terms of use</h2>
          <label className="flex items-start gap-2.5">
            <input type="checkbox" checked={adult} onChange={(event) => setAdult(event.target.checked)} className="mt-1 accent-accent" />
            <span>I am {MINIMUM_AGE} or older.</span>
          </label>
          <label className="flex items-start gap-2.5">
            <input type="checkbox" checked={terms} onChange={(event) => setTerms(event.target.checked)} className="mt-1 accent-accent" />
            <span>
              I agree to the{" "}
              <a href={links.terms} target="_blank" rel="noreferrer" className={LINK}>terms of use</a>{" "}
              and have read the{" "}
              <a href={links.privacy} target="_blank" rel="noreferrer" className={LINK}>privacy notice</a>.
            </span>
          </label>
        </section>
      )}

      {ask.study ? (
        <section className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">The usability study <span className="font-normal text-ink-soft">(optional)</span></h2>
          <ConsentText markdown={markdown} />
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" disabled={busy || !ready} aria-describedby={ready ? undefined : hint} onClick={() => void send("join")} className={PRIMARY}>
              Join the study
            </button>
            <button type="button" disabled={busy || !ready} aria-describedby={ready ? undefined : hint} onClick={() => void send("decline")} className={SECOND}>
              Use EpiChat without joining
            </button>
          </div>
        </section>
      ) : (
        <div>
          <button type="button" disabled={busy || !ready} aria-describedby={ready ? undefined : hint} onClick={() => void send()} className={PRIMARY}>
            Continue
          </button>
        </div>
      )}
      {!ready && <p id={hint} className="text-sm text-ink-soft">Tick both boxes above to continue.</p>}
      {error && <p role="alert" className={ERROR}>{error}</p>}
    </div>
  );
}

/** The account menu's way to change the study choice: one button, joining or leaving. */
export function StudyChange({ joined }: { joined: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change() {
    setBusy(true);
    setError(null);
    const saved = await save({ study: joined ? "decline" : "join" });
    setBusy(false);
    if (!saved) {
      setError("That did not save. Please try again.");
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-3">
      <div>
        <button type="button" disabled={busy} onClick={() => void change()} className={joined ? SECOND : PRIMARY}>
          {joined ? "Leave the study" : "Join the study"}
        </button>
      </div>
      {error && <p role="alert" className={ERROR}>{error}</p>}
    </div>
  );
}
