import { z } from "zod";
import { PARAMETERS, lookup, type ParameterSummary } from "@/lib/disease/db";
import { composeReport } from "@/lib/report/compose";
import { wordCount, type ReportPayload } from "@/lib/report/document";
import { notesLanguage } from "./shared";
import type { DiseasePayload, ToolDeps, ToolOutcome } from "./types";

export const WriteReportInput = z.strictObject({
  title: z.string().trim().min(3).max(120).optional(),
  summary: z.string().trim().min(80).max(1500),
  meaning: z.string().trim().min(40).max(4000),
  limitations: z.string().trim().min(40).max(4000),
  next_steps: z.string().trim().min(20).max(2000),
  /** Audit 2026-12-07: the choices made for this scenario, one per line; without them the report lists the conversation's recap. */
  decisions: z.array(z.string().trim().min(3).max(200)).min(1).max(12).optional(),
  /** Round-1 spec 8: the Runs section's numbers of the runs to cover; absent for every run of the scenario. */
  runs: z.array(z.number().int().min(1)).min(1).max(12).refine((r) => new Set(r).size === r.length, "no duplicates").optional(),
});
export type WriteReportArgs = z.infer<typeof WriteReportInput>;

export const NOT_READY = "REPORT NOT READY: run the simulation before writing a report.";
export const NOT_SAVED = "REPORT NOT SAVED: the report could not be stored. Say so and offer to try again.";

/** The same summaries lookup_disease returns, for the appendix. */
function literatureFor(disease: string | null): DiseasePayload | null {
  const entry = disease ? lookup(disease) : null;
  if (!entry) return null;
  const parameters: Record<string, ParameterSummary> = {};
  for (const p of PARAMETERS) {
    const summary = entry.summaries[p];
    if (summary) parameters[p] = summary;
  }
  return { kind: "disease", canonical_name: entry.key, display_name: entry.display_name, parameters };
}

/** A number after "Run" that is a count, not a run: "Run 20 replicates", "Run 30 more days", "Run 5, 39,699 people", "Run 6-40%". */
const NOT_A_RUN = String.raw`(?!\d|[,.]\d|%| ?(?:replicates?|days?|weeks?|months?|years?|more|times|agents|people|fewer)\b)`;
const RUN_LIST = new RegExp(String.raw`\bRuns?[ \u00a0]#?(\d+)${NOT_A_RUN}((?:(?:,? and |, | to |–)\d+${NOT_A_RUN})*)`, "g");

/**
 * The run numbers a text names: "Run 3", "Runs 3 and 5", "Runs 3, 4 and 5", "Runs 3 to 5" (every run of the range). A number
 * above the conversation's highest run is a count ("Run 151 fewer"), and so is one followed by a unit.
 */
export function namedRuns(text: string, highest: number): number[] {
  const found: number[] = [];
  for (const match of text.matchAll(RUN_LIST)) {
    let last = Number(match[1]);
    found.push(last);
    for (const more of match[2].matchAll(/(,? and |, | to |–)(\d+)/g)) {
      const n = Number(more[2]);
      if (more[1] === " to " || more[1] === "–") for (let k = last + 1; k < n; k++) found.push(k);
      found.push(n);
      last = n;
    }
  }
  return found.filter((n) => n >= 1 && n <= highest);
}

/** "3", "3 and 5", "3, 4 and 5". */
const listText = (n: number[]): string => (n.length <= 1 ? n.join("") : `${n.slice(0, -1).join(", ")} and ${n.at(-1)}`);

/**
 * Report spec, section 6: the model narrates, code assembles, the store keeps every version. The report is written in the
 * language of the page it is written from (deps.texts), and keeps it: the row, the document and the payload say which. What
 * the assistant reads stays English, the report's own title quoted in it.
 */
export async function writeReport(input: WriteReportArgs, deps: ToolDeps): Promise<ToolOutcome> {
  const scenario = deps.scenario;
  if (!scenario.hasRun) return { content: NOT_READY };
  const all = await deps.reports.runs();
  if (all.length === 0) return { content: NOT_READY };
  // round-1 spec 8: only the runs asked for, by the panel's numbers
  const missing = (input.runs ?? []).filter((n) => !all.some((r) => r.index === n));
  if (missing.length > 0) {
    return { content: `REPORT NOT WRITTEN: run ${listText(missing)} ${missing.length === 1 ? "is" : "are"} not one of this scenario's runs; its runs are ${listText(all.map((r) => r.index))}.` };
  }
  const runs = input.runs ? all.filter((r) => input.runs!.includes(r.index)) : all;
  // audit 2026-12-07: the tables name runs by the Runs section's numbers, so the text must too ("Run 1" beside a table of Run 5 and Run 6)
  const covered = runs.map((r) => r.index);
  const wrong = [...new Set([input.title ?? "", input.summary, input.meaning, input.limitations, input.next_steps, ...(input.decisions ?? [])].flatMap((text) => namedRuns(text, Math.max(...all.map((r) => r.index)))))]
    .filter((n) => !covered.includes(n)).sort((a, b) => a - b);
  if (wrong.length > 0) {
    return { content: `REPORT NOT WRITTEN: the text names Run ${listText(wrong)}, but this report's tables and figure cover Run ${listText(covered)}, numbered as in the Runs section. Name the covered runs by those numbers, describe any other run in words without a number, and call write_report again.` };
  }
  const [recap, version] = await Promise.all([deps.reports.recap(), deps.reports.nextVersion()]);
  const document = composeReport(
    { scenario, runs, recap, literature: literatureFor(scenario.disease), narrative: input, version, conversationTitle: deps.reports.conversationTitle },
    new Date(),
    deps.texts,
  );
  const id = await deps.reports.insert({ version, title: document.title, language: document.language, narrative: input, document });
  if (!id) return { content: NOT_SAVED, isError: true, payload: { kind: "tool_error", message: NOT_SAVED } };
  scenario.hasReport = true;
  scenario.reportCurrent = true;
  const words = wordCount(input);
  // an English report's payload is what it always was: no unit for a count in words, no language for English
  const payload: ReportPayload = {
    kind: "report",
    report_id: id,
    version,
    title: document.title,
    sections: document.sections.map((s) => ({ id: s.id, heading: s.heading })),
    words: words.count,
    ...(words.unit === "characters" ? { unit: "characters" as const } : {}),
    ...notesLanguage(deps),
  };
  return {
    content: `Report written: "${document.title}", version ${version}, covering Run ${listText(covered)}, ${document.sections.length} sections, ~${words.count} ${words.unit === "characters" ? "characters" : "words"}. The participant can download it from the Dashboard's Report section as Markdown, HTML, Word, or PDF.`,
    payload,
  };
}
