"use client";

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { firstStepsBody, missingTick, type FirstStepsBody } from "@/lib/firstStepsForm";
import type { FirstSteps } from "@/lib/participant";
import { MINIMUM_AGE } from "@/lib/terms";
import { ConsentText } from "./ConsentText";

// The two answers about the study look the same: neither is the highlighted one.
const CHOICE = "rounded-full border border-line bg-surface px-5 py-2.5 font-semibold text-ink hover:border-accent hover:bg-accent-wash disabled:text-ink-faint aria-disabled:text-ink-faint aria-disabled:hover:border-line aria-disabled:hover:bg-surface";
const PRIMARY = "rounded-full bg-accent px-5 py-2.5 font-semibold text-white hover:bg-accent-deep disabled:bg-line disabled:text-ink-faint aria-disabled:bg-line aria-disabled:text-ink-faint";
const ERROR = "rounded-r-lg border-l-[3px] border-warn bg-warn-wash px-3.5 py-2.5 text-sm text-warn-ink";
const LINK = "text-accent underline underline-offset-2";
const NOTE = "rounded-r-lg border-l-[3px] border-accent bg-accent-wash px-3.5 py-2.5 text-sm text-ink";

export type Links = { terms: string; privacy: string };

/** Send the answer; resolves to whether it was saved. */
async function save(body: FirstStepsBody): Promise<boolean> {
  const response = await fetch("/api/consent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  return !!response && response.ok;
}

function NewTab() {
  return <span className="sr-only"> (opens in a new tab)</span>;
}

type Props = {
  markdown: string;
  ask: FirstSteps;
  links: Links;
  /** The person is in the study already (enrolled while it was required, or under an earlier consent text) and is asked again. */
  member: boolean;
  /** They agreed to earlier terms: the page says the terms changed, and since when. */
  termsChangedOn: string | null;
};

/**
 * The first steps after signing in, as far as they are still owed: the two
 * boxes (18 or older; the terms and the privacy notice), then the choice about
 * the usability study. Both answers to the study lead into EpiChat.
 */
export function ConsentForm({ markdown, ask, links, member, termsChangedOn }: Props) {
  const router = useRouter();
  const hint = useId();
  const adultBox = useRef<HTMLInputElement>(null);
  const termsBox = useRef<HTMLInputElement>(null);
  const [adult, setAdult] = useState(false);
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const missing = missingTick(ask, { adult, terms });

  async function send(study?: "join" | "decline") {
    const body = firstStepsBody(ask, { adult, terms }, study);
    if (!body) {
      // The buttons stay reachable by keyboard; pressed too early, they lead back to the box that is missing, which reads the hint.
      (missing === "adult" ? adultBox : termsBox).current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    if (!(await save(body))) {
      setBusy(false);
      setError("That did not save. Please try again.");
      return;
    }
    // The chat sends on anyone who still owes the questionnaire.
    router.replace("/chat");
    router.refresh();
  }

  const button = (label: string, className: string, study?: "join" | "decline") => (
    <button type="button" disabled={busy} aria-disabled={missing ? true : undefined} aria-describedby={missing ? hint : undefined} onClick={() => void send(study)} className={className}>
      {label}
    </button>
  );

  return (
    <div className="flex flex-col gap-8">
      {ask.terms && (
        <section className="flex flex-col gap-3">
          <h3 className="text-lg font-semibold">Terms of use</h3>
          {termsChangedOn && <p className={NOTE}>The terms of use or the privacy notice changed on {termsChangedOn}. Please read them and agree again.</p>}
          <label className="flex items-start gap-2.5">
            <input ref={adultBox} type="checkbox" required checked={adult} onChange={(event) => setAdult(event.target.checked)} aria-describedby={missing ? hint : undefined} className="mt-1 accent-accent" />
            <span>I am {MINIMUM_AGE} or older.</span>
          </label>
          <label className="flex items-start gap-2.5">
            <input ref={termsBox} type="checkbox" required checked={terms} onChange={(event) => setTerms(event.target.checked)} aria-describedby={missing ? hint : undefined} className="mt-1 accent-accent" />
            <span>
              I agree to the{" "}
              <a href={links.terms} target="_blank" rel="noreferrer" className={LINK}>terms of use<NewTab /></a>{" "}
              and have read the{" "}
              <a href={links.privacy} target="_blank" rel="noreferrer" className={LINK}>privacy notice<NewTab /></a>.
            </span>
          </label>
        </section>
      )}

      {ask.study ? (
        <section className="flex flex-col gap-4">
          <h3 className="text-lg font-semibold">The usability study <span className="font-normal text-ink-soft">(optional)</span></h3>
          {member && (
            <p className={NOTE}>
              You are taking part in the usability study. Taking part is optional, and the study&apos;s consent text has changed, so please read it and
              choose again. If you leave, you can go on using EpiChat; what was collected while you took part is kept for the study.
            </p>
          )}
          <ConsentText markdown={markdown} />
          <div className="flex flex-wrap items-center gap-3">
            {button(member ? "Stay in the study" : "Join the study", CHOICE, "join")}
            {button(member ? "Leave the study and keep using EpiChat" : "Use EpiChat without joining", CHOICE, "decline")}
          </div>
        </section>
      ) : (
        <div>{button("Continue", PRIMARY)}</div>
      )}
      {missing && <p id={hint} className="text-sm text-ink-soft">Tick both boxes under &ldquo;Terms of use&rdquo; to continue.</p>}
      {error && <p role="alert" className={ERROR}>{error}</p>}
    </div>
  );
}

/**
 * The account menu's way to change the study choice: one button under the
 * consent text. Joining takes a tick that the text was read; leaving does not.
 */
export function StudyChange({ joined }: { joined: boolean }) {
  const router = useRouter();
  const readBox = useRef<HTMLInputElement>(null);
  const [read, setRead] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const waiting = !joined && !read;

  async function change() {
    if (waiting) {
      readBox.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    const saved = await save({ study: joined ? "decline" : "join" });
    setBusy(false);
    if (!saved) {
      setError("That did not save. Please try again.");
      return;
    }
    setRead(false);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-3">
      {!joined && (
        <label className="flex items-start gap-2.5">
          <input ref={readBox} type="checkbox" checked={read} onChange={(event) => setRead(event.target.checked)} className="mt-1 accent-accent" />
          <span>I have read the text above and want to take part in the study.</span>
        </label>
      )}
      <div>
        <button type="button" disabled={busy} aria-disabled={waiting ? true : undefined} onClick={() => void change()} className={CHOICE}>
          {joined ? "Leave the study" : "Join the study"}
        </button>
      </div>
      {error && <p role="alert" className={ERROR}>{error}</p>}
    </div>
  );
}
