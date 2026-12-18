/** The one-line summary of a reply's tool and web steps (workspace spec, section 5). */
import type { Block } from "@/lib/chat/events";
import type { Catalogue } from "@/lib/i18n/catalogue/en";
import { diseaseNameInText } from "./format";
import { toolName } from "./toolLine";

/** "42 s" under a minute, "1.8 min" above, whole minutes without the decimal; each language's units. */
export function formatDuration(t: Catalogue, ms: number): string {
  if (ms < 60_000) return t.activity.seconds(Math.max(1, Math.round(ms / 1000)));
  return t.activity.minutes(Number((ms / 60_000).toFixed(1)));
}

type Counted = "fetch" | "search" | "page";
type Piece = { text: string } | { count: Counted; n: number };

function render(t: Catalogue, piece: Piece): string {
  if ("text" in piece) return piece.text;
  const s = t.activity.summary;
  if (piece.count === "fetch") return s.fetched(piece.n);
  if (piece.count === "search") return piece.n === 1 ? s.searchedOnce : s.searched(piece.n);
  return s.read(piece.n);
}

/** One line for the turn's steps, whole pieces joined by " · "; empty when the turn made no calls. */
export function summarizeActivity(t: Catalogue, blocks: Block[]): string {
  const s = t.activity.summary;
  const pieces: Piece[] = [];
  const bump = (count: Counted) => {
    const last = pieces.at(-1);
    if (last && "count" in last && last.count === count) last.n += 1;
    else pieces.push({ count, n: 1 });
  };
  for (const block of blocks) {
    if (block.kind === "web_search") bump("search");
    else if (block.kind === "web_fetch") bump("page");
    else if (block.kind === "tool_result") {
      const payload = block.payload;
      if (!block.ok) pieces.push({ text: `⚠ ${s.failed(toolName(t, block.name).name)}` });
      else if (block.name === "lookup_disease") pieces.push({ text: payload.kind === "disease" ? s.lookedUp(diseaseNameInText(t, payload.canonical_name, payload.display_name)) : s.lookedUpDisease });
      else if (block.name === "configure_simulation") pieces.push({ text: payload.kind === "config" && payload.new_scenario ? s.newScenario : s.configured });
      else if (block.name.startsWith("fetch_")) bump("fetch");
      else if (block.name === "run_simulation" && payload.kind !== "run") pieces.push({ text: s.askedBeforeRunning });      // held for the user's choice (initial cases below one agent)
      else if (block.name === "run_simulation") pieces.push({ text: payload.kind === "run" ? s.ranIn(formatDuration(t, payload.duration_ms)) : s.ran });
      else if (block.name === "write_report") pieces.push({ text: payload.kind === "report" ? s.wroteVersion(payload.version) : s.wroteReport });
      else if (block.name === "remember") pieces.push({ text: payload.kind === "memory" ? s.rememberedThis(payload.text) : s.remembered });
      else if (block.name === "describe_parameters" && payload.kind === "parameters") pieces.push({ text: s.listed(payload.count) });
      else pieces.push({ text: toolName(t, block.name).name });
    }
  }
  return pieces.map((piece) => render(t, piece)).join(" · ");
}
