import type { Block, ChatStreamEvent, DiscardCode } from "@/lib/chat/events";
import type { Stage } from "@/lib/enums";
import type { Catalogue } from "@/lib/i18n/catalogue/en";
import type { Locale } from "@/lib/i18n/locales";
import { isNamedTool } from "./toolLine";

/** A reply's end: kept, with the notice under it (in `noticeLanguage` when not English), or not, with what the person is told, in their language. */
export type TurnOutcome = { ok: true; turnId: string; conversationId: string; notice: string | null; noticeLanguage?: Locale } | { ok: false; message: string; code?: DiscardCode };

/** What the reply is doing while the page waits: thinking, or running a tool, by the tool's name. The page words it (statusText). */
export type TurnStatus = "thinking" | { tool: string };

export type TurnProgress = {
  /** The reply so far, in the shape turn_events stores. */
  blocks: Block[];
  status: TurnStatus | null;
  stage: Stage | null;
  suggestions: string[];
  /** The decisions so far, from the reply's recap block. */
  recap: string[];
  /** Set once the turn has ended, one way or the other. */
  result: TurnOutcome | null;
};

/** How long a reply that was asked to stop may take to end its stream before the page lets go of it (chat.reply.stopSlow). */
export const STOP_WAIT_MS = 45_000;

/** The status line's words, such as "Running the simulation…"; a tool EpiChat has no name for, by its own. */
export function statusText(t: Catalogue, status: TurnStatus): string {
  if (status === "thinking") return t.activity.status.thinking;
  return isNamedTool(status.tool) ? t.activity.status.tools[status.tool] : t.activity.status.unknownTool(status.tool);
}

export function startTurn(): TurnProgress {
  return { blocks: [], status: "thinking", stage: null, suggestions: [], recap: [], result: null };
}

function withBlock(progress: TurnProgress, block: Block, status: TurnStatus | null): TurnProgress {
  return { ...progress, blocks: [...progress.blocks, block], status };
}

/** Fold one server event into the turn. A text delta extends the open text block; any other block starts a new one. */
export function applyEvent(progress: TurnProgress, event: ChatStreamEvent): TurnProgress {
  switch (event.type) {
    case "start":
      return progress;       // the page keeps the turn's id itself (components/Chat.tsx)
    case "text": {
      const last = progress.blocks.at(-1);
      const blocks =
        last?.kind === "text"
          ? [...progress.blocks.slice(0, -1), { kind: "text" as const, text: last.text + event.delta }]
          : [...progress.blocks, { kind: "text" as const, text: event.delta }];
      return { ...progress, blocks, status: null };
    }
    case "tool_use":
      return withBlock(progress, { kind: "tool_use", id: event.id, name: event.name, input: event.input }, { tool: event.name });
    case "tool_result":
      return withBlock(progress, { kind: "tool_result", id: event.id, name: event.name, ok: event.ok, payload: event.payload }, "thinking");
    case "web_search":
      return withBlock(progress, { kind: "web_search", query: event.query }, { tool: "web_search" });
    case "web_fetch":
      return withBlock(progress, { kind: "web_fetch", url: event.url, title: event.title }, { tool: "web_fetch" });
    case "notice":
      return withBlock(progress, { kind: "notice", message: event.message, ...(event.code ? { code: event.code } : {}), ...(event.language ? { language: event.language } : {}) }, progress.status);
    case "stage":
      return { ...withBlock(progress, { kind: "stage", stage: event.stage }, progress.status), stage: event.stage };
    case "suggestions":
      return { ...withBlock(progress, { kind: "suggestions", items: event.items }, progress.status), suggestions: event.items };
    case "recap":
      return { ...withBlock(progress, { kind: "recap", items: event.items }, progress.status), recap: event.items };
    case "done":
      return { ...progress, status: null, result: { ok: true, turnId: event.turnId, conversationId: event.conversationId, notice: event.notice, ...(event.noticeLanguage ? { noticeLanguage: event.noticeLanguage } : {}) } };
    case "discard":
      return { ...progress, status: null, result: { ok: false, message: event.message, ...(event.code ? { code: event.code } : {}) } };
    case "error":
      return { ...progress, status: null, result: { ok: false, message: event.message } };
  }
}

/** The conversation's stage: the last stage block anywhere, or the first stage before any turn. */
export function lastStage(turns: { blocks: Block[] }[]): Stage {
  for (let i = turns.length - 1; i >= 0; i--) {
    for (let j = turns[i].blocks.length - 1; j >= 0; j--) {
      const block = turns[i].blocks[j];
      if (block.kind === "stage") return block.stage;
    }
  }
  return "understand";
}

/** The chips to show: the last turn's suggestions, if it made any. */
export function lastSuggestions(turns: { blocks: Block[] }[]): string[] {
  const last = turns.at(-1);
  if (!last) return [];
  const block = last.blocks.find((b): b is Extract<Block, { kind: "suggestions" }> => b.kind === "suggestions");
  return block?.items ?? [];
}

/** The decisions so far: the newest turn's recap block, or none. */
export function lastRecap(turns: { blocks: Block[] }[]): string[] {
  for (let i = turns.length - 1; i >= 0; i--) {
    for (let j = turns[i].blocks.length - 1; j >= 0; j--) {
      const block = turns[i].blocks[j];
      if (block.kind === "recap") return block.items;
    }
  }
  return [];
}
