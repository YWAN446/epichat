/**
 * The details panel's content, projected from the turns' blocks (workspace
 * spec, section 4). Pure: the same blocks give the same artifacts, live or
 * replayed.
 */
import type { Block } from "@/lib/chat/events";
import type { ReportPayload } from "@/lib/report/document";
import { coerceParams, type SimParams } from "@/lib/sim/params";
import type { Locale } from "@/lib/i18n/locales";
import { isTechnicalError, type ChosenSource, type ConfigPayload, type DataPayload, type DiseasePayload, type PopulationView, type RunPayload } from "@/lib/tools/types";
import { toolDetail } from "./toolLine";

/** effective: the run's parameters as today's schema reads them, or null for a stored run they no longer validate against (the payload then keeps its stored form, which nothing may read as SimParams). */
export type RunArtifact = { turnId: string; index: number; payload: RunPayload; effective: SimParams | null };
/** One step, in no language: the page names it from `name`. `detail` is a tool's payload fields, or a search's query, or a page's title or address. */
export type ActivityItem = {
  turnId: string;
  kind: "tool" | "web_search" | "web_fetch";
  name: string;
  ok: boolean;
  detail: string;
  durationMs: number | null;
  /** The language of a held run's message in `detail`, when not English (ToolErrorPayload.language); any other tool's detail is English. */
  language?: Locale;
  /** Set when `detail` is a tool's technical failure (CONFIG ERROR, FETCH ERROR, SIMULATION ERROR: lib/tools/types.ts), in English. */
  technical?: true;
};
export type Artifacts = {
  /** The latest successful disease lookup. */
  disease: DiseasePayload | null;
  /** The latest successful configuration. */
  config: ConfigPayload | null;
  /** Successful data fetches since the last new scenario, in order. */
  data: DataPayload[];
  /**
   * The scenario's current parameters: those of the latest configuration,
   * data step, or run, so after a run they are the values it used and after a
   * revision they are what the next run will use. Null until a scenario is set
   * up, and for conversations stored before the payloads carried them, until
   * their first run.
   */
  params: SimParams | null;
  /** Where each of those values came from (follow-up spec 8.4), from the payload that gave them; null for payloads stored before the sources. */
  sources: Record<string, string> | null;
  /** The chosen references behind the reference tags (follow-up spec 9.4), from the same payload; null when it carried none. */
  references: Record<string, string> | null;
  /** Disease scope: the chosen references and confirmed web sources that stand, for the Data section. */
  chosen: ChosenSource[];
  /** Every successful run of the conversation, oldest first. */
  runs: RunArtifact[];
  /** Every tool and web step, in order. */
  activity: ActivityItem[];
  /** The latest report, cleared by a new scenario. */
  report: ReportPayload | null;
  /** Successful remember calls so far; the Profile tab re-reads its list when this grows. */
  memoryWrites: number;
  /** Round-1 spec 1: the population counts are scaled to, from the latest payload that carried it. */
  population: PopulationView | null;
};

export function emptyArtifacts(): Artifacts {
  return { disease: null, config: null, data: [], params: null, sources: null, references: null, chosen: [], runs: [], activity: [], report: null, memoryWrites: 0, population: null };
}

/**
 * Give each stored run its number in the conversation (lib/db/runs.ts numbers), where its payload has none: runs stored
 * before 2026-12-15. Without it the Runs section numbered the runs it shows, and disagreed with the assistant, which counts
 * every successful run, once a reply with a run had not been kept (manual testing, 2026-12-15: Run 6 to 8 shown as 3 to 5).
 */
export function numberRuns<T extends { blocks: Block[] }>(turns: T[], numbers: Map<string, number>): T[] {
  return turns.map((turn) => ({
    ...turn,
    blocks: turn.blocks.map((block) => {
      if (block.kind !== "tool_result" || block.payload.kind !== "run" || block.payload.run_number !== undefined || !block.payload.run_id) return block;
      const number = numbers.get(block.payload.run_id);
      return number === undefined ? block : { ...block, payload: { ...block.payload, run_number: number } };
    }),
  }));
}

/** Whether the runs' numbers skip one: a run whose reply was not kept is counted and not shown. */
export function runNumbersSkip(runs: { index: number }[]): boolean {
  return runs.some((run, i) => run.index !== i + 1);
}

export function deriveArtifacts(turns: { id: string; blocks: Block[] }[]): Artifacts {
  const out = emptyArtifacts();
  // A disease looked up since the settings were last changed: it was looked up for the scenario now being set up.
  let lookedUp = false;
  for (const turn of turns) {
    for (const block of turn.blocks) {
      if (block.kind === "web_search") {
        out.activity.push({ turnId: turn.id, kind: "web_search", name: "web_search", ok: true, detail: block.query, durationMs: null });
        continue;
      }
      if (block.kind === "web_fetch") {
        out.activity.push({ turnId: turn.id, kind: "web_fetch", name: "web_fetch", ok: true, detail: block.title || block.url, durationMs: null });
        continue;
      }
      if (block.kind !== "tool_result") continue;
      const duration = block.payload?.duration_ms;
      const language = block.payload?.kind === "tool_error" ? block.payload.language : undefined;
      const technical = block.payload?.kind === "tool_error" && !language && isTechnicalError(block.payload.message);
      out.activity.push({ turnId: turn.id, kind: "tool", name: block.name, ok: block.ok, detail: toolDetail(block.payload), durationMs: typeof duration === "number" ? duration : null, ...(language ? { language } : {}), ...(technical ? { technical } : {}) });
      if (!block.ok) continue;
      const payload = block.payload;
      if (payload.kind === "disease") {
        out.disease = payload;
        lookedUp = true;
      } else if (payload.kind === "config") {
        out.config = payload;
        out.params = coerceParams(payload.params ?? null);
        out.sources = out.params ? (payload.sources ?? null) : null;
        out.references = out.params ? (payload.references ?? null) : null;
        out.chosen = payload.chosen ?? [];
        // the literature table on show is the last disease looked up: one that is not the scenario's disease would head another disease's scenario
        if (out.disease && payload.config.disease && payload.config.disease !== out.disease.canonical_name) out.disease = null;
        // and a new scenario with no disease named is not headed by the earlier scenario's table (a scenario carried over to another place keeps its disease)
        if (payload.new_scenario && !payload.carried_over && !payload.config.disease && !lookedUp) out.disease = null;
        lookedUp = false;
        if (payload.new_scenario && !payload.carried_over) out.data = [];      // a change of area keeps the country's data (round-1 spec 1)
        if (payload.new_scenario) out.report = null;
        if (payload.population !== undefined) out.population = payload.population;
      } else if (payload.kind === "data") {
        out.data.push(payload);
        if (payload.population !== undefined) out.population = payload.population;
        const p = coerceParams(payload.params ?? null);
        if (p) {
          out.params = p;
          out.sources = payload.sources ?? null;
          out.references = payload.references ?? null;
          out.chosen = payload.chosen ?? out.chosen;
        }
      } else if (payload.kind === "run") {
        const effective = coerceParams(payload.effective_params);
        // the conversation's own number when the run carries it; a run without one (stored before 2026-12-15, or never
        // stored) takes the next number. Never a number already shown: the Runs section tells runs apart by it.
        const next = (out.runs.at(-1)?.index ?? 0) + 1;
        out.runs.push({ turnId: turn.id, index: Math.max(payload.run_number ?? next, next), payload: effective ? { ...payload, effective_params: effective } : payload, effective });
        if (effective) {
          out.params = effective;
          out.sources = payload.sources ?? null;
          out.references = payload.references ?? null;
        }
      }
      else if (payload.kind === "report") out.report = payload;
      else if (payload.kind === "memory") out.memoryWrites += 1;
    }
  }
  return out;
}
