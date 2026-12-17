"use client";

import { useTexts } from "@/components/i18n/TextsContext";
import { useEnglish, useWritten } from "@/components/i18n/useEnglish";
import type { ChipSource } from "@/lib/client/drafts";

type Props = {
  items: string[];
  /** model: the assistant's own words, in whatever language it wrote them; otherwise EpiChat's drafts, English for now. */
  source: ChipSource;
  disabled: boolean;
  onPick: (reply: string) => void;
  /** The tutorial: the reply it asks the participant to press. */
  target?: string;
};

/** The assistant's suggested replies, or the stage's drafts, as buttons above the message box. */
export function Suggestions({ items, source, disabled, onPick, target }: Props) {
  const t = useTexts().chat;
  const english = useEnglish();
  const written = useWritten();
  if (items.length === 0) return null;
  return (
    <div aria-label={t.suggestedReplies} className="mb-2.5 flex flex-wrap gap-2 px-1 pb-0.5">
      {items.map((reply) => (
        <button
          key={reply}
          {...(source === "model" ? written : english)}
          type="button"
          data-tutorial={reply === target ? "reply" : undefined}
          disabled={disabled}
          onClick={() => onPick(reply)}
          className="max-w-full rounded-2xl border border-line bg-surface px-3.5 py-1.5 text-left text-sm font-medium text-accent hover:border-accent hover:bg-accent-wash disabled:opacity-50"
        >
          {reply}
        </button>
      ))}
    </div>
  );
}
