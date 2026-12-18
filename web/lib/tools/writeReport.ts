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

/** The words after a number that make it a count in English. */
const ENGLISH_UNITS = "replicates?|days?|weeks?|months?|years?|more|times|agents|people|fewer";
/** A number after "Run" that is a count, not a run: "Run 20 replicates", "Run 30 more days", "Run 5, 39,699 people", "Run 6-40%". */
const NOT_A_RUN = String.raw`(?!\d|[,.]\d|%| ?(?:${ENGLISH_UNITS})\b)`;
const RUN_LIST = new RegExp(String.raw`\bRuns?[ \u00a0]#?(\d+)${NOT_A_RUN}((?:(?:,? and |, | to |–)\d+${NOT_A_RUN})*)`, "g");

// The other languages' word for a numbered run (common.run): "Simulación 3", "Simulation 3", "第 3 次运行". In Spanish and French
// the word also means a simulation in general ("una simulación de 30 días"), so a number counts only right after the word, and a
// unit after it makes it a count, as in English. Each pattern gives the first number, then its list. Spanish and French take a
// no-break space where the catalogue may write one, and "n.º 3" or "n° 3".
const WORD_START = String.raw`(?<![\p{L}\p{N}_])`;
const WORD_END = String.raw`(?![\p{L}\p{N}_])`;
const SPACE = String.raw`[ \u00a0\u202f]`;
const NUMBER_SIGN = String.raw`(?:[nN]\.?[º°]${SPACE}?|#)?`;
const notACount = (units: string) => String.raw`(?!\d|[,.]\d|${SPACE}?%|${SPACE}?(?:${units})${WORD_END})`;
const ES_NOT_A_RUN = notACount("réplicas?|días?|semanas?|mes(?:es)?|años?|más|menos|veces|vez|agentes?|personas?|habitantes?");
const ES_RUN_LIST = new RegExp(String.raw`${WORD_START}[Ss]imulaci(?:ón|ones)${SPACE}${NUMBER_SIGN}(\d+)${ES_NOT_A_RUN}((?:(?:,? y |, | a |–)\d+${ES_NOT_A_RUN})*)`, "gu");
/** French units, and English's: the capital "Simulation" is a word of both languages ("Simulation 2 years later" is a count). */
const FR_NOT_A_RUN = notACount(`répétitions?|jours?|semaines?|mois|ans?|années?|plus|moins|fois|agents?|personnes?|habitants?|${ENGLISH_UNITS}`);
const FR_NUMBER = String.raw`\d+${FR_NOT_A_RUN}`;
/**
 * French "simulation" in lower case is also English's: it counts after an article ("la simulation 3", "les simulations 3 et 5")
 * or before a list in French words ("simulations 3 à 5"), so that an English "simulation 3" reads as it always did.
 */
const FR_LOWER = String.raw`(?:(?:[Ll]a|[Ll]es|[Dd]es|[Aa]ux|[Cc]es|[Cc]ette)${SPACE}simulations?${SPACE}|simulations?${SPACE}(?=${FR_NUMBER}(?:, ${FR_NUMBER})*,? (?:et|à) \d))`;
const FR_RUN_LIST = new RegExp(String.raw`${WORD_START}(?:Simulations?${SPACE}|${FR_LOWER})${NUMBER_SIGN}(\d+)${FR_NOT_A_RUN}((?:(?:,? et |, | à |–)${FR_NUMBER})*)`, "gu");
/** The words between two numbers in Chinese: those of a list, then those of a range (至, 到, –). */
const ZH_BETWEEN = "(?:、|，|和|与|及|至|到|–)";
/** More marks of a range, read only where 次运行 closes the list: "第 3～5 次运行", "第 3-5 次运行". */
const ZH_RANGE_MARKS = "(?:～|~|-|—)";
/**
 * "第 3 次运行", "第 3、4 和 5 次运行", "第 3 次和第 5 次运行", "第 3 到第 5 次运行": the numbers are between 第 and 次运行, so none is a
 * count. Each space of an item has one place to go (" ?" before 次 and after it, never two optional spaces side by side), so a
 * long list that does not end in 次运行 fails in a time that grows with the square of its length at worst (第 before every
 * number: about 35 ms at the field limit, 4,000 characters), not with two to the power of it.
 */
const ZH_RUN_LIST = new RegExp(String.raw`第 ?(\d+)((?: ?(?:次 ?)?(?:${ZH_BETWEEN}|${ZH_RANGE_MARKS}) ?(?:第 ?)?\d+)*) ?次运行`, "g");
const ZH_NOT_A_RUN = String.raw`(?!\d|[,.]\d| ?(?:%|％|天|日|周|星期|个|月|年|次|遍|倍|轮|回|人|名|位|例|万|千|百|亿|小时|分钟|种|组|套|批|份|条|场|岁|多|余))`;
/** The short form, "运行 3", "运行 3 和 5": not the 运行 of "第 3 次运行", which ZH_RUN_LIST reads; "运行 30 天" is a count. */
const ZH_RUN_SHORT = new RegExp(String.raw`(?<!次)运行 ?#?(\d+)${ZH_NOT_A_RUN}((?: ?${ZH_BETWEEN} ?\d+${ZH_NOT_A_RUN})*)`, "g");

/** Each language's numbered runs, with the words between two numbers that make a range (every run between counts). */
const RUN_WORDS: { list: RegExp; range: RegExp }[] = [
  { list: RUN_LIST, range: /^(?: to |–)$/ },
  { list: ES_RUN_LIST, range: /^(?: a |–)$/ },
  { list: FR_RUN_LIST, range: /^(?: à |–)$/ },
  { list: ZH_RUN_LIST, range: /至|到|–|～|~|-|—/ },
  { list: ZH_RUN_SHORT, range: /至|到|–/ },
];

/**
 * The run numbers a text names, in the four languages of the pages, in the order it names them: "Run 3", "Runs 3 and 5",
 * "Runs 3, 4 and 5", "Runs 3 to 5" (every run of the range), and their forms in Spanish, French and Chinese. A number above the
 * conversation's highest run is a count ("Run 151 fewer"), and so is one followed by a unit.
 */
export function namedRuns(text: string, highest: number): number[] {
  const found: { at: number; runs: number[] }[] = [];
  for (const { list, range } of RUN_WORDS) {
    for (const match of text.matchAll(list)) {
      let last = Number(match[1]);
      const runs = [last];
      for (const more of match[2].matchAll(/(\D+)(\d+)/g)) {
        const n = Number(more[2]);
        // a number above the highest run is a count: the runs between stop there ("Runs 1 to 999999999999")
        if (range.test(more[1])) for (let k = last + 1; k < Math.min(n, highest + 1); k++) runs.push(k);
        runs.push(n);
        last = n;
      }
      found.push({ at: match.index, runs });
    }
  }
  return found.sort((a, b) => a.at - b.at).flatMap((f) => f.runs).filter((n) => n >= 1 && n <= highest);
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
