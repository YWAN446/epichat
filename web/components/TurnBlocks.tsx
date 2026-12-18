import { useTexts } from "@/components/i18n/TextsContext";
import { useStoredIn } from "@/components/i18n/useEnglish";
import type { Block } from "@/lib/chat/events";
import { withoutHidden } from "@/lib/chat/next";
import { tryNextLabels, type TryNext } from "@/lib/client/tryNext";
import type { ExportFormat } from "@/lib/enums";
import { Markdown } from "./Markdown";
import { ReportLine } from "./ReportLine";
import { RunSummary } from "./RunSummary";

/** One turn's blocks in order: prose, the run summary, the report line, notices. Tool and web steps live in the activity line; stage, suggestions, and recap blocks render nothing here. */
export function TurnBlocks({ blocks, onExport, turnId, tryNext, optionTarget, practice }: { blocks: Block[]; onExport?: (format: ExportFormat) => void; turnId?: string; tryNext?: TryNext; /** The tutorial: the Try next option to mark, and a report line without downloads. */ optionTarget?: string; practice?: boolean }) {
  const texts = useTexts();
  // A coded notice is worded by its code, in the page's language; one without a code is shown as it was stored, marked when
  // that is not the page's language (English, for one stored before notices had a language).
  const stored = useStoredIn();
  return (
    <>
      {blocks.map((block, index) => {
        switch (block.kind) {
          case "text": {
            const text = withoutHidden(block.text);
            return text ? <Markdown key={index} text={text} /> : null;
          }
          case "tool_result":
            if (!block.ok) return null;
            if (block.payload.kind === "run") {
              // follow-up spec 7.4: the latest run offers what_if's replies; every other run is the summary alone
              const offered = tryNext?.key === `${turnId}:${index}` ? tryNext : undefined;
              return <RunSummary key={index} payload={block.payload} options={offered ? tryNextLabels(texts, block.payload) : undefined} onPick={offered?.onPick} optionTarget={offered ? optionTarget : undefined} />;
            }
            if (block.payload.kind === "report") return <ReportLine key={index} payload={block.payload} onExport={onExport} practice={practice} />;
            return null;
          case "notice": {
            const coded = block.code ? texts.problems.notices[block.code] : undefined;
            return (
              <p key={index} role="status" {...(coded ? {} : stored(block.language))} className="my-2 rounded-r-lg border-l-[3px] border-warn bg-warn-wash px-3.5 py-2 text-sm text-warn-ink">
                {coded ?? block.message}
              </p>
            );
          }
          default:
            return null;
        }
      })}
    </>
  );
}
