import type Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { KEPT_CODES, type Block, type NoticeCode, type StoredEvent } from "@/lib/chat/events";
import type { Stage, StepEventKind } from "@/lib/enums";
import type { ScenarioJson } from "./scenarios";

export const TURN_STOPS = ["end_turn", "max_tokens", "refusal", "tool_limit", "empty", "paused", "error", "aborted"] as const;
export type StoredStop = (typeof TURN_STOPS)[number];

/** One entry of turns.api_calls: one model call. */
export type ApiCall = {
  model: string;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
  /** Of those, the one-hour writes (round-1 spec 9); absent on calls stored before it. */
  cache_write_1h_tokens?: number;
  stop_reason: string | null;
  latency_ms: number;
  /** The model that answered: the fallback when the refusal fallback rerouted the call. */
  served_by: string;
  /** Web searches the call made, each billed on top of its tokens; absent when it made none, and on calls stored before 2026-12-11. */
  web_searches?: number;
};

export type TurnJson = {
  id: string;
  session_id: string | null;
  user_text: string;
  started_at: string;
  first_token_at: string | null;
  finished_at: string;
  stop: StoredStop;
  refusal_category: string | null;
  model: string;
  effort: string;
  api_calls: ApiCall[];
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
  cost_usd: number;
  stage_before: Stage;
  stage_after: Stage;
};

export type StepEventJson = {
  kind: StepEventKind;
  session_id: string | null;
  stage: Stage | null;
  tool: string | null;
  meta: Record<string, string | number | boolean | null>;
};

/** finish_turn's argument (migration 0002). */
export type FinishTurnPayload = {
  user_id: string;
  conversation_id: string;
  title: string | null;
  turn: TurnJson;
  events: StoredEvent[];
  /** The user message and the appended messages when the turn finished; null when it was dropped or failed. */
  messages: Anthropic.Beta.BetaMessageParam[] | null;
  scenario: ScenarioJson;
  step_events: StepEventJson[];
};

export type ReplayTurn = { id: string; seq: number; userText: string; stop: "end_turn" | "max_tokens" | "aborted"; blocks: Block[] };

export interface TurnStore {
  /** Write the whole turn in one transaction; returns the scenario id. Throws when the database refuses. */
  finishTurn(payload: FinishTurnPayload): Promise<string | null>;
  /** Every turn's typed text, in order: the Python agent's context_text. */
  userTexts(conversationId: string): Promise<string[]>;
  /**
   * The finished turns with their display blocks (thinking left out), for /chat/[id]. A reply that was stopped is among them
   * when what it had done was kept (it then ends with a notice coded in KEPT_CODES, or with one of KEPT_NOTICES if it has no code: stored before codes, or never given one).
   */
  listForReplay(conversationId: string): Promise<ReplayTurn[]>;
  /** Record that the participant asked for this reply to be stopped (the Stop button). Asking twice is one request. */
  requestStop(turnId: string, userId: string): Promise<void>;
  /** Whether the participant has asked for this reply of theirs to be stopped: the reply's own function asks while it works. */
  stopRequested(turnId: string, userId: string): Promise<boolean>;
  /** The recap block of the latest finished turn, or [] (the report's Decisions section). */
  lastRecap(conversationId: string): Promise<string[]>;
}

type EventRow = { seq: number; kind: string; payload: Record<string, unknown> };
type ReplayRow = {
  id: string;
  seq: number;
  user_text: string;
  stop: "end_turn" | "max_tokens" | "aborted";
  turn_events: EventRow[] | null;
};
const SHOWN = ["end_turn", "max_tokens", "aborted"];

/**
 * The sentences of the notices that marked a stopped reply as kept, as turns stored before notices had codes hold them (in
 * English: the person's language came later, with its code). KEPT_CODES is the rule now; these are the stored sentences, so
 * they stay as they were written whatever the catalogue says later.
 */
export const KEPT_NOTICES: readonly string[] = [
  "This reply was stopped before it finished. What it had done up to here is kept.",
  "This reply ran out of time and was cut off: one reply can take five minutes at most. What it had done up to here is kept. Ask me to continue.",
];

/** Whether a stored event is a notice that marks a stopped reply as kept: a code decides; a notice with none (stored before codes, or one that never has a code, like the web errors) is known by its sentence. */
function keptNotice(event: EventRow): boolean {
  if (event.kind !== "notice") return false;
  const code = event.payload.code;
  return typeof code !== "string" ? KEPT_NOTICES.includes(String(event.payload.message)) : KEPT_CODES.includes(code as NoticeCode);
}

/** The display blocks of a stored turn, or null when it is not shown: it was dropped, or stopped with nothing kept. */
function shownBlocks(stop: string, events: EventRow[] | null): Block[] | null {
  const rows = events ?? [];
  if (!SHOWN.includes(stop)) return null;
  if (stop === "aborted" && !rows.some(keptNotice)) return null;
  return [...rows]
    .sort((a, b) => a.seq - b.seq)
    .filter((event) => event.kind !== "thinking")
    .map((event) => ({ kind: event.kind, ...event.payload }) as Block);
}

export function supabaseTurnStore(admin: SupabaseClient): TurnStore {
  return {
    async finishTurn(payload) {
      const { data, error } = await admin.rpc("finish_turn", { p: payload });
      if (error) throw new Error(`finish_turn failed: ${error.message}`);
      return typeof data === "string" ? data : null;
    },

    async userTexts(conversationId) {
      const { data, error } = await admin.from("turns").select("user_text").eq("conversation_id", conversationId).order("seq", { ascending: true });
      if (error) throw new Error(`turns read failed: ${error.message}`);
      return ((data ?? []) as { user_text: string }[]).map((row) => row.user_text);
    },

    async listForReplay(conversationId) {
      const { data, error } = await admin
        .from("turns")
        .select("id, seq, user_text, stop, turn_events(seq, kind, payload)")
        .eq("conversation_id", conversationId)
        .in("stop", SHOWN)
        .order("seq", { ascending: true });
      if (error) throw new Error(`turns read failed: ${error.message}`);
      return ((data ?? []) as ReplayRow[]).flatMap((row) => {
        const blocks = shownBlocks(row.stop, row.turn_events);
        return blocks ? [{ id: row.id, seq: row.seq, userText: row.user_text, stop: row.stop, blocks }] : [];
      });
    },

    async requestStop(turnId, userId) {
      const { error } = await admin.from("turn_stops").upsert({ turn_id: turnId, user_id: userId }, { onConflict: "turn_id", ignoreDuplicates: true });
      if (error) throw new Error(`turn_stops write failed: ${error.message}`);
    },

    async stopRequested(turnId, userId) {
      const { data, error } = await admin.from("turn_stops").select("turn_id").eq("turn_id", turnId).eq("user_id", userId).maybeSingle();
      if (error) throw new Error(`turn_stops read failed: ${error.message}`);
      return data !== null;
    },

    async lastRecap(conversationId) {
      const { data, error } = await admin
        .from("turns")
        .select("id, turn_events(kind, payload)")
        .eq("conversation_id", conversationId)
        .in("stop", ["end_turn", "max_tokens"])
        .order("seq", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw new Error(`turns read failed: ${error.message}`);
      const events = ((data as { turn_events?: { kind: string; payload: Record<string, unknown> }[] } | null)?.turn_events ?? []);
      const recap = events.find((event) => event.kind === "recap")?.payload.items;
      return Array.isArray(recap) ? recap.filter((item): item is string => typeof item === "string") : [];
    },
  };
}
