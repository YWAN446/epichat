import type { Block } from "@/lib/chat/events";
import { optionLabel } from "@/lib/client/optionLabel";
import { en, type Catalogue } from "@/lib/i18n/catalogue/en";
import type { Lever } from "@/lib/sim/client";
import type { RunPayload } from "@/lib/tools/types";

/** Follow-up spec 7.4: the latest run shows up to three of what_if's ready replies as buttons. */
export const TRY_NEXT_MAX = 3;
const LABEL_MAX = 80;

/** What the conversation hands a turn: which run block gets the buttons (null: none) and what a press does. */
export type TryNext = { key: string | null; onPick: (label: string) => void };

/**
 * A button under a run: what it reads and sends, in the page's language where the option can be rebuilt (optionLabel), and
 * otherwise the service's English, which english marks for the page.
 */
export type TryNextOption = { label: string; english: boolean };

/** The option in the page's language when its English rebuilt is the service's label, else that label as it came. */
function shownOption(t: Catalogue, lever: Lever, label: string): TryNextOption {
  if (t.locale === "en") return { label, english: false };
  const own = optionLabel(en, lever) === label ? optionLabel(t, lever) : null;
  return own ? { label: own, english: false } : { label, english: true };
}

/**
 * The run's what_if levers as buttons, in the service's order: a label that is non-empty and at most 80 characters, no two
 * the same, three at most. None when the run raised a warning: the agent then offers the warning's options and no intervention
 * (spec 7.3), and the card must not say otherwise.
 */
export function tryNextLabels(t: Catalogue, payload: RunPayload): TryNextOption[] {
  const diagnostics = payload.diagnostics ?? [];
  if (diagnostics.some((d) => d.severity === "warning")) return [];
  const whatIf = diagnostics.find((d) => d.id === "what_if");
  const labels: string[] = [];
  const options: TryNextOption[] = [];
  for (const lever of whatIf?.levers ?? []) {
    const label = typeof lever.label === "string" ? lever.label.trim() : "";
    if (!label || label.length > LABEL_MAX || labels.includes(label)) continue;
    labels.push(label);
    options.push(shownOption(t, lever, label));
  }
  return options.slice(0, TRY_NEXT_MAX);
}

/** "<turn id>:<block index>" of the last successful run of the last turn; null when the last turn ran nothing (the conversation has moved on). */
export function latestRunKey(turns: { id: string; blocks: Block[] }[]): string | null {
  const last = turns.at(-1);
  if (!last) return null;
  for (let index = last.blocks.length - 1; index >= 0; index--) {
    const block = last.blocks[index];
    if (block.kind === "tool_result" && block.ok && block.payload.kind === "run") return `${last.id}:${index}`;
  }
  return null;
}

/** The run that gets the buttons: the latest one, and none while a reply streams. */
export function tryNextKey(turns: { id: string; blocks: Block[] }[], live: boolean): string | null {
  return live ? null : latestRunKey(turns);
}
