"use client";

import { useTexts } from "@/components/i18n/TextsContext";
import { STAGE_INDEX } from "@/lib/chat/stages";
import { STAGES, type Stage } from "@/lib/enums";

const DONE = "rounded-full bg-accent-wash px-2.5 py-1 text-accent";
const CURRENT = "rounded-full bg-accent px-2.5 py-1 text-white";
const AHEAD = "rounded-full px-2.5 py-1 text-ink-faint";

/** The six stages with the current one marked, and a line about what happens now. */
export function StageStrip({ stage }: { stage: Stage }) {
  const t = useTexts().chat;
  const current = STAGE_INDEX[stage];
  return (
    <nav aria-label={t.stagesLabel} className="mb-2.5">
      <ol className="flex gap-1 overflow-x-auto text-xs font-medium whitespace-nowrap">
        {STAGES.map((candidate, index) => (
          <li key={candidate} aria-current={candidate === stage ? "step" : undefined} className={index < current ? DONE : index === current ? CURRENT : AHEAD}>
            {t.stages[candidate]}
          </li>
        ))}
      </ol>
      <p className="mt-1 text-xs text-ink-faint">{t.stageHints[stage]}</p>
    </nav>
  );
}
