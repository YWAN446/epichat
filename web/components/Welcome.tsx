"use client";

import type { ReactNode } from "react";
import { useTexts } from "@/components/i18n/TextsContext";
import { useEnglish } from "@/components/i18n/useEnglish";
import { draftsOf, type ChipSource } from "@/lib/client/drafts";
import type { Problem } from "@/lib/client/problem";
import { introQuestions } from "@/lib/client/welcome";

const CHIP = "rounded-full border border-line bg-surface px-3.5 py-1.5 text-sm font-medium text-accent hover:border-accent hover:bg-accent-wash disabled:opacity-50";

type Props = {
  disabled: boolean;
  contactEmail: string;
  error: Problem | null;
  onPick: (text: string, source: ChipSource) => void;
  /** The tutorial: the question or example it asks the participant to press. */
  target?: string;
  /** The one-time offer of the first-use tutorial, above the heading. */
  offer?: { onTake: () => void; onDecline: () => void };
  /** The composer, centered under the line. */
  children: ReactNode;
};

/** The empty conversation: the heading, the composer, four introduction questions, and the examples. */
export function Welcome({ disabled, contactEmail, error, onPick, target, offer, children }: Props) {
  const texts = useTexts();
  const t = texts.chat.welcome;
  // the questions and the examples are EpiChat's messages to the assistant, in the page's language: each button reads what it sends
  const english = useEnglish();
  return (
    <section aria-labelledby="welcome-heading" className="flex flex-1 flex-col justify-center">
      {offer && (
        <div className="mb-6 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 rounded-xl border border-accent bg-accent-wash px-4 py-3 text-sm">
          <p className="text-ink">{t.tutorialOffer}</p>
          <div className="flex gap-2">
            <button type="button" onClick={offer.onTake} className="rounded-full bg-accent px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-accent-deep">
              {t.takeTutorial}
            </button>
            <button type="button" onClick={offer.onDecline} className="rounded-full border border-line bg-surface px-3.5 py-1.5 text-sm font-medium text-ink-soft hover:border-accent">
              {t.notNow}
            </button>
          </div>
        </div>
      )}
      <h1 id="welcome-heading" className="mb-6 text-center text-2xl font-semibold text-ink sm:text-3xl">{t.heading}</h1>
      {error && (
        <p role="alert" {...(error.english ? english : {})} className="mb-3 rounded-r-lg border-l-[3px] border-warn bg-warn-wash px-3.5 py-2.5 text-sm text-warn-ink">
          {error.text}
        </p>
      )}
      {children}
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {introQuestions(texts).map((question) => (
          <button key={question} type="button" data-tutorial={question === target ? "example" : undefined} disabled={disabled} onClick={() => onPick(question, "intro")} className={CHIP}>
            {question}
          </button>
        ))}
      </div>
      <p className="mt-6 text-center text-xs font-semibold tracking-wide text-ink-faint uppercase">{t.tryAnExample}</p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        {draftsOf(texts).understand.map((draft) => (
          <button key={draft} type="button" data-tutorial={draft === target ? "example" : undefined} disabled={disabled} onClick={() => onPick(draft, "draft")} className={CHIP}>
            {draft}
          </button>
        ))}
      </div>
      {contactEmail && <p className="mt-6 text-center text-xs text-ink-faint">{t.questions(contactEmail)}</p>}
      <p className="mt-2 text-center text-xs text-ink-faint">{t.profileHint}</p>
    </section>
  );
}
