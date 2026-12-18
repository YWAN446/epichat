import type { Catalogue } from "@/lib/i18n/catalogue/en";
import { fmtValue } from "@/lib/sim/pyformat";
import type { CardPayload } from "@/lib/tools/types";

/** The tools EpiChat has a name for (t.activity.tools). */
export type ToolName = keyof Catalogue["activity"]["tools"];

/** epichat/chat_controller.py _AGENT_TOOL_LABELS: the icon before each tool's name. */
const TOOL_ICONS: Record<ToolName, string> = {
  configure_simulation: "⚙️",
  lookup_disease: "📖",
  fetch_demographics: "🔧",
  fetch_health_system: "🔧",
  fetch_vaccination_coverage: "🔧",
  run_simulation: "▶️",
  write_report: "📝",
  remember: "🧠",
  describe_parameters: "📋",
  web_search: "🔎",
  web_fetch: "📄",
};
/** A tool EpiChat has no name for: the wrench, then the tool's own name. */
const UNKNOWN_ICON = "🔧";

/** Whether EpiChat has a name for the tool; a name an object has of its own ("constructor") is no tool. */
export function isNamedTool(name: string): name is ToolName {
  return Object.hasOwn(TOOL_ICONS, name);
}

/** A tool's icon and its name, apart: the name in the page's language, or the tool's own where EpiChat has none. */
export function toolName(t: Catalogue, name: string): { icon: string; name: string } {
  return isNamedTool(name) ? { icon: TOOL_ICONS[name], name: t.activity.tools[name] } : { icon: UNKNOWN_ICON, name };
}

const MAX_CHARS = 160;
/** The card's own bookkeeping, never part of the line; `changed` is a list of objects the line could not read, `language` the language of a payload's notes. */
const HIDDEN = new Set(["kind", "duration_ms", "series", "changed", "language"]);

/** The technical detail of a tool call: Python's format_agent_tool_line over the payload's first four fields, in no language. */
export function toolDetail(payload: CardPayload | undefined): string {
  const fields = Object.entries(payload ?? {}).filter(([key]) => !HIDDEN.has(key)).slice(0, 4);
  const detail = fields.map(([key, value]) => `${key}: ${fmtValue(value)}`).join("; ");
  return detail.length > MAX_CHARS ? `${detail.slice(0, MAX_CHARS - 3)}…` : detail;
}

/** The persistent chat line for one tool call: the tool's icon and name, and the detail. */
export function toolLine(t: Catalogue, name: string, payload: CardPayload | undefined, ok: boolean): { icon: string; name: string; detail: string; warn: boolean } {
  return { ...toolName(t, name), detail: toolDetail(payload), warn: !ok };
}
