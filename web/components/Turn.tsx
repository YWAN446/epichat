"use client";

import { useStoredIn, useWritten } from "@/components/i18n/useEnglish";
import type { Block } from "@/lib/chat/events";
import type { Locale } from "@/lib/i18n/locales";
import { ActivityLine } from "./ActivityLine";
import type { TryNext } from "@/lib/client/tryNext";
import type { ExportFormat } from "@/lib/enums";
import { TurnBlocks } from "./TurnBlocks";

/**
 * A turn as the page shows it: the participant's text and the assistant's blocks; `notice`, under the reply, is written in
 * `noticeLanguage`, or in English without one (as a shared conversation's snapshot keeps it).
 */
export type DisplayTurn = { id: string; userText: string; blocks: Block[]; notice: string | null; noticeLanguage?: Locale };

type Props = {
  turn: DisplayTurn;
  /** The live status's words (statusText), or null once the reply is complete. */
  status: string | null;
  onActivityExpand?: () => void;
  onExport?: (format: ExportFormat) => void;
  /** The Try next buttons under the latest run (follow-up spec 7.4); absent on the share page and on the live turn. */
  tryNext?: TryNext;
  /** The tutorial's practice run: the Try next option to mark, and no report downloads. */
  optionTarget?: string;
  practice?: boolean;
  /** The tutorial: this turn's answer is what the current card shows. */
  answerTarget?: boolean;
};

export function Turn({ turn, status, onActivityExpand, onExport, tryNext, optionTarget, practice, answerTarget }: Props) {
  const stored = useStoredIn();
  const written = useWritten();
  return (
    <article className="py-4">
      <p {...written} className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-accent-wash px-4 py-2.5 whitespace-pre-wrap">{turn.userText}</p>
      <div className={practice && status === null ? "mt-4 tutorial-appear" : "mt-4"} data-tutorial={answerTarget ? "answer" : undefined}>
        <ActivityLine blocks={turn.blocks} status={status} onExpand={onActivityExpand} />
        <TurnBlocks blocks={turn.blocks} onExport={onExport} turnId={turn.id} tryNext={tryNext} optionTarget={optionTarget} practice={practice} />
        {turn.notice && (
          <p role="status" {...stored(turn.noticeLanguage)} className="my-2 rounded-r-lg border-l-[3px] border-warn bg-warn-wash px-3.5 py-2 text-sm text-warn-ink">
            {turn.notice}
          </p>
        )}
      </div>
    </article>
  );
}
