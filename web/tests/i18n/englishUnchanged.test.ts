import { readdirSync, readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { COUNTS_CALLS, COUNTS_CASES, FIT_BRANCHES, FIT_RUNS, FULL_PROFILE, MEMORIES, REFERENCE_CASES, TOOL_STEPS, WHAT_IF_PAYLOADS, conversation, markup, recorded, screens } from "../helpers/screens";
import { fakeAdmin } from "../helpers/fakeAdmin";
import { database, routeAnswers } from "../helpers/routeAnswers";
import { BARE_NUMBERS, NARROW_COUNTS, leaves } from "../helpers/i18n";
import { searchError } from "../chat/helpers";
import { FIXTURE, everyBranch, namedBranches } from "../report/fixture";
import { makeDeps } from "../tools/helpers";
import { GET as readReport, slugOf } from "@/app/api/reports/[id]/route";
import { systemBlocks } from "@/lib/chat/prompt";
import { parseChatRequest } from "@/lib/chat/request";
import { STOPPED_MARK, STOPPED_TOOL, TIMED_OUT_MARK, TOOL_LIMIT_RESULT, eventOfBlock } from "@/lib/chat/runTurn";
import { draftsOf } from "@/lib/client/drafts";
import { referenceMessage } from "@/lib/client/references";
import { tryNextLabels } from "@/lib/client/tryNext";
import { statusText } from "@/lib/client/turn";
import { introQuestions } from "@/lib/client/welcome";
import { loadSettings } from "@/lib/config";
import { countsBlock, parseTable, type CountsSource } from "@/lib/counts/table";
import { en } from "@/lib/i18n/catalogue/en";
import { examplesFor } from "@/lib/i18n/examples";
import { LOCALES } from "@/lib/i18n/locales";
import { MARK_OPEN } from "@/lib/i18n/marks";
import { apiRefusal } from "@/lib/participant";
import { aboutBlock } from "@/lib/profile/about";
import { composeReport, type ComposeInput } from "@/lib/report/compose";
import { wordCount, type ReportDocument, type ReportNarrative } from "@/lib/report/document";
import { renderHtml } from "@/lib/report/html";
import { renderMarkdown } from "@/lib/report/markdown";
import { calibrationNotes, type CalibrationResult } from "@/lib/sim/calibration";
import type { SimSuccess } from "@/lib/sim/client";
import { validateParams, withR0, type SimParams } from "@/lib/sim/params";
import { scriptSources } from "@/lib/sim/scriptSources";
import { adminClient } from "@/lib/supabase/admin";
import { rateNotInCounts } from "@/lib/tools/shared";
import type { RunPayload, ToolOutcome } from "@/lib/tools/types";
import { namedRuns, writeReport, type WriteReportArgs } from "@/lib/tools/writeReport";
import { capMessage } from "@/lib/usage";

// the routes' database, simulation service and picture reader are fakes (tests/helpers/routeAnswers.ts); the participant is screens.ts's
vi.mock("@/lib/supabase/admin", () => ({ adminClient: vi.fn() }));
vi.mock("@/lib/sim/client", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/sim/client")>()), createSimClient: vi.fn() }));
vi.mock("@/lib/counts/readImage", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/counts/readImage")>()), readCountsImage: vi.fn() }));

// The builders the catalogue will take over, each called in one place only.
const notesOf = (c: CalibrationResult) => calibrationNotes(en, c);
const rateWarning = (p: SimParams) => rateNotInCounts(en, p);
const referenceOf = (r: (typeof REFERENCE_CASES)[number]) => referenceMessage(en, r.parameter, r.index, r.ref, r.unit, r.disease);
const countsOf = (raw: string, from: { name: string; source: CountsSource }) => countsBlock(en, parseTable(raw)!, from);

/** What the assistant reads of a tool's result; a held run also shows the person a message of its own, which is added. */
function toolText(outcome: ToolOutcome): string {
  const shown = outcome.payload?.kind === "tool_error" ? outcome.payload.message : null;
  return shown !== null && shown !== outcome.content ? `${outcome.content}\n\n${shown}` : outcome.content;
}

// Each tool, at each place it uses a builder the catalogue will take over, in a conversation made once (tests/helpers/screens.ts).
const TOOL_CALLS: [string, () => Promise<ToolOutcome>][] = TOOL_STEPS.map((label) => [label, async () => (await conversation()).steps.find((step) => step.label === label)!.outcome]);

const SCREENS = await screens("en");

/** When every branch's report is written: fixed, so that nothing depends on the day or the machine's time zone. */
const BRANCH_NOW = new Date("2026-10-09T15:00:00Z");
/** Each input of everyBranch() by its name. */
const BRANCH_NAMES = namedBranches().map(([name]) => name);
const BRANCHES: [string, ComposeInput][] = everyBranch().map((input, i) => [BRANCH_NAMES[i], input]);
/** The branches recorded as Markdown and HTML too: figures with their shading and Rt, replicates with their notes, a diagram and repairs. */
const RENDERED = ["differences", "replicates", "diagram"];

/** The recordings besides the tools' and the screens'. */
const OTHERS = ["system.txt", "about.txt", "status.txt", "report.md.txt", "report.html.txt", "report-conversation.md.txt", "report-conversation.html.txt", "report-library.md.txt", "report-library.html.txt", "script.txt", "notes.txt", "warnings-built-directly.txt", "messages.txt", "buttons.txt", "report-words.txt",
  ...BRANCH_NAMES.flatMap((name) => [`report-branch-${name}.json.txt`, ...(RENDERED.includes(name) ? [`report-branch-${name}.md.txt`, `report-branch-${name}.html.txt`] : [])])];

const COMPOSE_SOURCE = readFileSync(new URL("../../lib/report/compose.ts", import.meta.url), "utf8").replace(/\r\n/g, "\n");
/** A literal as COMPOSE_WORDS and COMPOSE_CODE write it: its pieces, each `${…}` between them written {}. */
const literalText = (pieces: string[]) => pieces.join("{}");

/**
 * The literals of lib/report/compose.ts that are code, not words a reader sees: module paths, the keys of series, stats and
 * rows, the ids and kinds of blocks and sections, a date's options, the document's language. Each is in the file.
 */
const COMPOSE_CODE = new Set([
  "@/lib/client/format", "@/lib/client/parameters", "@/lib/i18n/catalogue/en", "@/lib/db/runs", "@/lib/disease/db", "@/lib/report/document", "@/lib/sim/params",
  "@/lib/sim/headline", "@/lib/sim/pyformat", "@/lib/sim/units", "@/lib/client/spans", "@/lib/client/diagram", "@/lib/client/byAge", "@/lib/client/chart",
  "@/lib/sim/calibration", "@/lib/tools/configView", "@/lib/tools/population", "@/lib/tools/types",
  "n_infectious", "n_infected", "{}_p10", "{}_p90", "{}_low95", "{}_high95", "cum_infections", "rt", "number",
  "vaccine", "treatment", "testing", "cured_testing", "isolation", "attack_rate", "infections_per_person", "deaths", "peak_day", "peak_infected",
  "rising", "unfinished", "most_died_out", "warning", "cases", "ode", "abm",
  "interventions", "country", "r0", "ran_as", "population", "fitted_to", "calibrated_to", "initial_infections", "ref:", "web:",
  "table", "note", "figure", "paragraph", "keyValues", "bullets", "diagram", "infected", "cumulative", "calibration", "calibration-deaths", "by-age", "model-diagram",
  "summary", "results", "meaning", "modelled", "decisions", "limitations", "next_steps", "appendix",
  "en-GB", "numeric", "long", "UTC", "en",
]);

/**
 * The literals of lib/report/compose.ts that hold words a reader sees, in the order they stand, by a short key: each with the
 * input of everyBranch() whose document holds it and, for a literal whose words could stand anywhere, a part of the text of
 * that document it stands in. A literal whose words move to the catalogue leaves this list.
 */
const COMPOSE_WORDS: [key: string, literal: string, reachedBy: string, seen?: string][] = [
  ["title.unnamedDisease", "Epidemic", "no-disease", "Epidemic in Example City"],
  ["title.in", " in {}", "one-run", "Measles in Kenya, SIR"],
  ["title.library", ", Starsim library model", "library-and-measures"],
  ["title.model", ", {} model", "one-run", "Kenya, SIR model, 182 days"],
  ["runLabel", "Run {}", "one-run", "Run 1"],
  ["list", "{} and {}", "replicates", "Run 1, Run 2 and Run 3: each"],
  ["figure.caption", "People infected over time, every run", "one-run"],
  ["figure.fitBand", " The shaded band of {} holds 95% of {} curves at values the fit to the counts allows{}, every other value held fixed.", "fit-band"],
  ["figure.fitBand.run", "Run {}", "fit-bands-and-replicates", "The shaded band of Run 1 and Run 2 holds"],
  ["figure.fitBand.each", "each run's", "fit-bands-and-replicates", "holds 95% of each run's curves"],
  ["figure.fitBand.one", "the", "fit-band", "holds 95% of the curves"],
  ["figure.fitBand.runs", " ({} runs)", "fit-band", "allows (200 runs), every"],
  ["figure.replicates", "Run {}'s {} replicates{}", "replicates", "of Run 1's 3 replicates, "],
  ["figure.replicates.tookOff", " that took off", "replicates", "Run 2's 2 replicates that took off and"],
  ["figure.replicates.unnumbered", "Run {}'s replicates", "stored-before", "3 replicates, Run 2's replicates and"],
  ["figure.replicateBand", "{}. The shaded band{} is the 10th to 90th percentile of {}.{}", "replicates"],
  ["figure.replicateBand.of", " of {}", "fit-bands-and-replicates", "The shaded band of Run 3 is the 10th"],
  ["figure.replicateBand.run", "Run {}", "fit-bands-and-replicates", "The shaded band of Run 3 is"],
  ["difference.none", "no change", "differences", "no change"],
  ["difference.sameDay", "same day", "differences"],
  ["difference.day", "day", "differences", "−1 day"],
  ["difference.days", "days", "differences", "+3 days"],
  ["difference.points", " points of attack rate", "differences", "−3,000 (−15.0 points of attack rate)"],
  ["difference.caption", "Difference from {}{}", "differences", "Difference from Run 1 (no interventions)"],
  ["difference.noInterventions", " (no interventions)", "differences"],
  ["difference.columns.run", "Run", "differences"],
  ["difference.columns.peakDay", "Peak day", "differences"],
  ["difference.columns.peakInfected", "Peak infected", "differences"],
  ["difference.columns.infections", "Infections", "differences"],
  ["difference.columns.deaths", "Disease deaths", "differences"],
  ["results.columns.doses", "Doses", "library-and-measures"],
  ["results.columns.treatments", "Treatments given", "library-and-measures"],
  ["results.columns.tests", "Tests", "library-and-measures"],
  ["results.columns.cured", "Cured after a positive test", "library-and-measures"],
  ["results.columns.isolated", "People isolated", "library-and-measures"],
  ["results.caption", "Results by run", "one-run"],
  ["results.columns.run", "Run", "one-run"],
  ["results.columns.peakDay", "Peak day", "one-run"],
  ["results.columns.peakInfected", "Peak infected", "one-run"],
  ["results.columns.perPerson", "Infections per person", "baseline-measures"],
  ["results.columns.someAgain", "Attack rate (infections per person where people can be infected again)", "library-and-measures"],
  ["results.columns.attackRate", "Attack rate", "one-run"],
  ["results.columns.deaths", "Disease deaths", "one-run"],
  ["results.columns.hospital", "Peak in hospital", "library-and-measures"],
  ["results.columns.icu", "Peak in intensive care", "library-and-measures"],
  ["results.soFar", " so far", "warnings", "Day 182 so far"],
  ["note.warning", "Warning on Run {}: {}{}.", "warnings", "Warning on Run 3: the case fatality ratio is outside the literature range."],
  ["note.unfinished", "{} ended before the epidemic did: the numbers marked \"so far\" are not final.", "warnings"],
  ["note.unfinished.run", "Run {}", "warnings", "Run 4 and Run 5 ended"],
  ["note.olderRuns", "{}: the peak and the curve count the infectious only (runs before 7 December 2026); the other runs count everyone infected, the exposed included.", "stored-before"],
  ["note.olderRuns.run", "Run {}", "stored-before", "Run 1 and Run 2: the peak"],
  ["note.posterior", "Run {}: {}.", "fit-band", "Run 1: the brackets and the shaded band"],
  ["note.medians.run", "Run {}", "replicates", "Run 1, Run 2 and Run 3: each number"],
  ["note.medians", "{}: each number is the median over the run's replicates that took off{}, with the lowest and highest in brackets. The figure draws the middle replicate.", "replicates"],
  ["note.medians.means", " (the mean over all of them for {}, stored before 7 December 2026)", "stored-before"],
  ["note.medians.means.run", "Run {}", "stored-before", "all of them for Run 1, stored"],
  ["note.diedOut", "Run {}: {} of {} replicates died out early{}.", "replicates", "Run 3: 3 of 3 replicates died out early."],
  ["note.diedOut.some", " and are left out of its numbers and its curve", "replicates"],
  ["figure.shaded", " Shaded: {}.", "differences", " Shaded: Run 2: vaccination, days 20 to 60; Run 3: transmission reduction"],
  ["figure.infected.x", "Day", "one-run"],
  ["figure.infected.y", "People infected", "one-run"],
  ["figure.cumulative", "Cumulative infections by run. Between two runs of the same population and model, the gap between their lines on a day is the infections averted by then.{}", "differences"],
  ["figure.cumulative.x", "Day", "differences"],
  ["figure.cumulative.y", "Cumulative infections", "differences"],
  ["figure.rt.x", "Day", "differences"],
  ["figure.rt.y", "Reproduction number (Rt)", "differences"],
  ["figure.rt.level", "Rt = 1", "differences"],
  ["figure.rt", "The effective reproduction number over time (Starsim's Rt): how many people one case infects on that day, given the measures in place and the share still susceptible. Infections rise while it is above 1 and fall below it.{}{}", "differences"],
  ["figure.rt.missing", " Not available for every run: not for a run on contacts that only agents can run (households, schools and workplaces among them), with treatment, testing or isolation, a long run of a model split into many groups, or a run made before this figure was added.", "differences"],
  ["figure.calibration.x", "Day", "calibration"],
  ["figure.calibration.y", "{} per {}", "calibration", "Reported deaths per week"],
  ["figure.calibration", "Run {}: the {} and the fitted model{}.{}", "calibration", "Run 1: the reported deaths and the fitted model."],
  ["figure.calibration.band", ", with the 95% range of the fitted curve shaded (single counts scatter more widely)", "calibration"],
  ["figure.calibration.fitted", "Fitted model", "calibration"],
  ["byAge.caption", "{} by age group. {}", "by-age", "Run 1 by age group. The people"],
  ["byAge.figure", "{}: new infections a day in each age group.", "by-age", "Run 1: new infections a day in each age group."],
  ["byAge.figure.x", "Day", "by-age"],
  ["byAge.figure.y", "New infections per day", "by-age"],
  ["note.noCurve", "{}'s curve is not available.", "differences", "Run 5's curve is not available."],
  ["modelled.diseaseNotNamed", "not named", "no-disease"],
  ["modelled.noInterventions", "none", "one-run"],
  ["modelled.countryNotSet", "not set", "no-disease"],
  ["modelled.r0", "R₀", "one-run"],
  ["modelled.approx", "{} (approx.)", "one-run", "2.5 (approx.)"],
  ["modelled.run", "Run {}", "differences", "Run 1: none; Run 2: Vaccination campaign"],
  ["modelled.fittedTo", "{} (reached {} in {} runs)", "area-and-fit", "attack rate 60% (reached 59% in 5 runs)"],
  ["modelled.calibratedTo", "{} (Run {})", "calibration", "reported cases and deaths (Run 1)"],
  ["sources.caption", "Data sources", "one-run"],
  ["sources.columns.source", "Source", "one-run"],
  ["sources.columns.field", "Field", "one-run"],
  ["sources.columns.value", "Value", "one-run"],
  ["sources.columns.citation", "Citation", "one-run"],
  ["sources.literature", "Literature", "data-sources"],
  ["sources.web", "Web", "data-sources"],
  ["noData.web", "No real data was fetched; every value is one the user set, a web-sourced value the user confirmed, a literature value or an assumption.", "web-values"],
  ["noData", "No real data was fetched; every value is one the user set, a literature value or an assumption.", "differences"],
  ["structure.diagram", "Model diagram ({}): the states a person passes through, from Starsim's own diagram of the model. Dashed: transmission. Measures such as vaccination and treatment act on these arrows and are not drawn{}.", "calibration", "Model diagram (Run 1): the states"],
  ["structure.diagram.births", "; nor are births and deaths from other causes, which every state has", "diagram"],
  ["structure.table", "Model structure ({}): each transition between states, with its rate or duration as Starsim states it. Measures such as vaccination and treatment act on these and are listed above.", "calibration", "Model structure (Run 1): each"],
  ["structure.columns.transition", "Transition", "calibration"],
  ["structure.columns.from", "From", "calibration"],
  ["structure.columns.to", "To", "calibration"],
  ["structure.columns.rate", "Rate or duration", "calibration"],
  ["starsim.notRecorded", "not recorded", "stored-before", "not recorded (Run 2)"],
  ["starsim.noRuns", "not recorded", "no-runs"],
  ["starsim.run", "Run {}", "stored-before", "3.3.2 (Run 1); not recorded"],
  ["appendix.seed", "{} asked; ran as {} {}, about {} people", "diagram", "20 people asked; ran as 1 agent, about 1,170 people"],
  ["appendix.seed.agent", "agent", "diagram", "ran as 1 agent, about"],
  ["appendix.seed.agents", "agents", "diagram", "ran as 3 agents, about"],
  ["appendix.parameters", "Effective parameters", "one-run"],
  ["appendix.parameters.column", "Parameter", "one-run"],
  ["appendix.repairs", "Repairs", "diagram"],
  ["appendix.repairs.run", "Run", "diagram"],
  ["appendix.repairs.attempt", "Attempt", "diagram"],
  ["appendix.repairs.error", "Error", "diagram"],
  ["appendix.repairs.changes", "Changes", "diagram"],
  ["appendix.literature", "Literature parameters", "one-run"],
  ["appendix.literature.parameter", "Parameter", "one-run"],
  ["appendix.literature.typical", "Typical", "one-run"],
  ["appendix.literature.range", "Range", "one-run"],
  ["appendix.literature.status", "Status", "one-run"],
  ["appendix.literature.source", "Consensus source", "one-run"],
  ["appendix.epichat", "EpiChat", "one-run"],
  ["appendix.web", "web", "one-run"],
  ["appendix.starsim", "Starsim", "one-run"],
  ["appendix.format", "Report format", "one-run"],
  ["subtitle", "EpiChat report · version {} · {}", "one-run", "EpiChat report · version 1 · 9 October 2026"],
  ["decisions.none", "The conversation recorded no decisions.", "warnings"],
];

/** Every string a document holds, in its blocks and their lines and cells. */
function textsOf(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(textsOf);
  return value && typeof value === "object" ? Object.values(value).flatMap(textsOf) : [];
}
/** A literal as a pattern: its words in order, anything where its `${…}` stand. */
const asWords = (literal: string) => new RegExp(literal.split("{}").map((words) => words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[\\s\\S]*?"));

/** The run numbers a text names (namedRuns), with the highest run of the conversation: each form of a list, each unit of a count. */
const NAMED_RUNS: [text: string, highest: number][] = [
  // a run, and the lists and ranges of runs
  ["Run 3 cut contacts.", 6], ["Runs 3 and 5 differ.", 6], ["Runs 3, 4 and 5 agree.", 6], ["Runs 3, 4, and 5 agree.", 6], ["Runs 2 to 5 agree.", 6],
  ["Runs 2–4 agree.", 6], ["Runs 1 to 3 and 5.", 6], ["Runs 1, 3 to 5 and 6.", 6], ["Runs 4 to 2.", 6], ["Run #2 is the baseline.", 6], ["Run\u00a04 is the baseline.", 6],
  ["Run 1 and Run 6.", 6], ["Run 3, then Run 3 again.", 6], ["Better than Run 5, the baseline. See Run 6.", 6], ["Runs 10 and 12 differ.", 12],
  ["run 3 and runs 4 to 5, in lower case; Rerun 5.", 6],
  // numbers that are not runs: above the highest run, or a count followed by its unit
  ["Run 0 and Run 7.", 6], ["Run 151 is not a run of this conversation.", 6], ["Runs 5 to 9 agree.", 6], ["Run 1 replicate.", 6], ["Run 20 replicates.", 30],
  ["Run 2days of data.", 6], ["Run 1 day more.", 6], ["Run 3 days more.", 6], ["Run 1 week more.", 6], ["Run 2 weeks more.", 6], ["Run 1 month.", 6], ["Run 6 months.", 6],
  ["Run 1 year.", 6], ["Run 2 years.", 6], ["Run 3 more.", 6], ["Run 5 times.", 6], ["Run 4 agents.", 6], ["Run 5 people.", 6], ["Run 6 fewer.", 6],
  ["Run 40% of the people.", 60], ["Run 5.5 is not a run.", 6], ["Compared with Run 5, 39,699 people.", 6], ["Runs 3 and 5 days.", 6], ["Run 6-40% cut.", 6],
];

/** The words of a narrative that wordCount counts: the four sections, not the title or the decisions. */
const WORD_COUNTS: [name: string, narrative: ReportNarrative][] = [
  ["the report tests' narrative", FIXTURE.narrative],
  ["bullets, bold, numbers and a numbered line", { summary: "**Run 2** cut the peak by 1,200 people (−40%).", meaning: "- Fewer deaths\n- A later peak, on day 61\n1. Then a second wave", limitations: "Mixing is homogeneous; ages are national.", next_steps: "Try 95% coverage — and an earlier start." }],
  ["spaces, tabs and blank lines", { summary: "  Many   spaces\tand\ttabs\n\n\nand blank lines.  ", meaning: "\n- one\n\n- two\n", limitations: " ", next_steps: "end" }],
  ["a title and decisions, which it leaves out", { title: "Ten words in a title that the count leaves out entirely", decisions: ["Three more words", "and two"], summary: "Five words in the summary.", meaning: "One.", limitations: "Two words.", next_steps: "Three words here." }],
  ["symbols and punctuation", { summary: "R₀ = 15 – 18; CFR 1.5% (0.5–6%).", meaning: "- “Quoted” words, e.g. abbreviations.", limitations: "N/A", next_steps: "→ Next: re-run with 3 replicates." }],
];

/** Report titles in ASCII and the version of each, for the file a report downloads as. */
const TITLES: [title: string, version: number][] = [
  ["Measles in Kenya, SIR model, 1 year", 1],
  ["COVID-19 in Lombardy: three runs", 3],
  // cut at 60 characters where a dash falls, and inside a word
  ["Measles in Kenya: closing schools and a vaccination campaign from day 20 to day 60", 1],
  ["Influenza in a boarding school: isolation of the sick from day 3 and masks for all", 1],
  ["  --Leading and trailing marks!--  ", 1],
  ["Run 3 vs. Run 5: 90% coverage (2026)", 12],
  ["UPPER and lower CASE,\ta tab and\na new line", 1],
  ["!!! ???", 1],
];

/** A narrative that names no run. */
const UNNUMBERED: WriteReportArgs = { summary: "An epidemic of measles in Kenya, with and without vaccination.", meaning: "- Vaccination lowers the peak.", limitations: "Homogeneous mixing.", next_steps: "Try 95% coverage." };

/** What write_report answers the assistant: its three refusals, the report it cannot store, and the report written. */
async function writeReportAnswers(): Promise<string[]> {
  const ready = () => ({ ...FIXTURE.scenario, hasRun: true });
  const answer = async (label: string, input: WriteReportArgs, over: Parameters<typeof makeDeps>[0] = {}) =>
    `${label}: ${(await writeReport(input, makeDeps({ scenario: ready(), reportRuns: FIXTURE.runs, ...over }))).content}`;
  return [
    await answer("before any run", UNNUMBERED, { scenario: { ...FIXTURE.scenario, hasRun: false } }),
    await answer("no run stored", UNNUMBERED, { reportRuns: [] }),
    await answer("a run asked for that is not the scenario's", { ...UNNUMBERED, runs: [4] }),
    await answer("two runs asked for that are not the scenario's", { ...UNNUMBERED, runs: [4, 6] }),
    await answer("the text names a run the report does not cover", { ...UNNUMBERED, summary: "Run 3 is the baseline.", runs: [1, 2] }),
    await answer("the text names two runs the report does not cover", { ...UNNUMBERED, meaning: "- Runs 2 and 3 differ.", runs: [1] }),
    await answer("the report cannot be stored", UNNUMBERED, { reportId: null }),
    await answer("written, every run, its title made from the scenario", UNNUMBERED),
    await answer("written, one run, a title given", { ...UNNUMBERED, title: "Measles in Kenya: the vaccine run", runs: [2] }),
    await answer("written, two runs", { ...UNNUMBERED, runs: [1, 3] }),
  ];
}

/** A text as the recording shows it: quoted, its no-break spaces written out. */
const quoted = (text: string) => JSON.stringify(text).replace(/\u00a0/g, "\\u00a0");

/**
 * The string literals and templates in a stretch of TypeScript, comments left out, in the order they open: each as its static
 * pieces (a template's text between its `${…}`, each of which may hold literals of its own).
 */
function literalsOf(source: string): string[][] {
  const literals: string[][] = [];
  let i = 0;
  const template = () => {
    const pieces: string[] = [];
    literals.push(pieces);
    let piece = "";
    while (i < source.length) {
      if (source[i] === "`") break;
      if (source[i] === "$" && source[i + 1] === "{") {
        pieces.push(piece);
        piece = "";
        i += 2;
        code("}");
        continue;
      }
      piece += source[i] === "\\" ? source[++i] : source[i];
      i += 1;
    }
    i += 1;
    pieces.push(piece);
  };
  function code(close?: string) {
    let depth = 0;
    while (i < source.length) {
      const ch = source[i];
      if (ch === "/" && source[i + 1] === "/") i = source.indexOf("\n", i);
      else if (ch === "/" && source[i + 1] === "*") i = source.indexOf("*/", i) + 2;
      else if (ch === '"' || ch === "'") {
        let end = i + 1;
        while (source[end] !== ch) end += source[end] === "\\" ? 2 : 1;
        literals.push([source.slice(i + 1, end)]);
        i = end + 1;
      } else if (ch === "`") {
        i += 1;
        template();
      } else {
        if (close && ch === "{") depth += 1;
        if (close && ch === "}" && depth-- === 0) {
          i += 1;
          return;
        }
        i += 1;
      }
    }
  }
  code();
  return literals;
}

/** The static pieces of the string literals and templates in a stretch of TypeScript, comments left out. */
const literalPieces = (source: string): string[] => literalsOf(source).flat();

const CALIBRATION_SOURCE = readFileSync(new URL("../../lib/sim/calibration.ts", import.meta.url), "utf8").replace(/\r\n/g, "\n");
/** calibrationNotes: from its comment to calibrationTold's (each found, checked below). */
const NOTES_FROM = CALIBRATION_SOURCE.indexOf("/** What a reader needs beside the fitted numbers");
const NOTES_TO = CALIBRATION_SOURCE.indexOf("/** What the assistant reads after a run");
const NOTES_SOURCE = CALIBRATION_SOURCE.slice(NOTES_FROM, NOTES_TO);

/**
 * The forms an entry of a fit's notes writes: a text as it is, a function called with each of its examples
 * (lib/i18n/examples.ts), every value a mark but an entry of the same notes, which stays as it is. So each option, setting
 * and name is reached in the lists that hold it, one, two or three of them joined. A form a number chooses (a day or days)
 * is in COUNTED. Each form is labelled by its key, and a function's by the first example that writes it (#1 is the first).
 */
function formsOf(key: string, entry: unknown, examples: unknown, own: ReadonlySet<string>): [label: string, form: string][] {
  if (typeof entry === "string") return [[key, entry]];
  const write = entry as (...values: unknown[]) => string;
  const mark = (value: unknown) => (typeof value === "string" && own.has(value) ? value : MARK_OPEN);
  const forms = new Map<string, string>();
  (examples as unknown[][]).forEach((args, i) => {
    const form = write(...args.map((value) => (Array.isArray(value) ? value.map(mark) : mark(value))));
    if (!forms.has(form)) forms.set(form, `${key}#${i + 1}`);
  });
  return [...forms].map(([form, label]) => [label, form]);
}

/** Lists of numbers by entry and place, read at any key. */
type Places = Record<string, Record<number, string> | undefined>;

/**
 * The forms of an entry of a fit's notes with each number it counts at 1, the other values marks as in formsOf: the singular
 * of the noun after it ("1 day"), which a mark does not write. A number of NARROW_COUNTS (never 1) or BARE_NUMBERS (no noun)
 * has none. Each form is labelled by its key and the place of the number.
 */
function onesOf(key: string, entry: unknown, examples: unknown, own: ReadonlySet<string>): [label: string, form: string][] {
  if (typeof entry === "string") return [];
  const write = entry as (...values: unknown[]) => string;
  const mark = (value: unknown) => (typeof value === "string" && own.has(value) ? value : MARK_OPEN);
  const at = `notes.fit.${key}`;
  const forms = new Map<string, string>();
  for (const args of examples as unknown[][]) {
    args.forEach((value, place) => {
      if (typeof value !== "number" || (NARROW_COUNTS as Places)[at]?.[place] !== undefined || (BARE_NUMBERS as Places)[at]?.[place] !== undefined) return;
      const form = write(...args.map((other, i) => (i === place ? 1 : Array.isArray(other) ? other.map(mark) : mark(other))));
      if (!forms.has(form)) forms.set(form, `${key}(${place})`);
    });
  }
  return [...forms].map(([form, label]) => [label, form]);
}

/** A form as a pattern: its words in order, a value anywhere between them within one note (a line of notes.txt, a string of the JSON the assistant reads). */
const asPattern = (form: string) => new RegExp(form.split(new RegExp(`${MARK_OPEN}|NaN`)).map((words) => words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join('[^"\\n]+?'));

/**
 * The forms of a fit's notes that what the assistant reads after the fitted runs (FIT_RUNS) does not reach, each a
 * combination of choices that notes.txt records (FIT_BRANCHES). Checked to be missing from the runs, so that the list
 * follows them.
 */
const NOTES_ONLY = [
  // the options of a curve far from its counts, but the cases' two, the deaths' shares and the case counts with none
  ...["far.counts#2", "far.counts#3", "far.counts#4", "far.counts#5", "far.counts#6", "far.caseCounts#1", "far.caseCounts#3", "far.caseCounts#4"],
  ...["consider#3", "consider#4", "consider#5"],
  // the first periods left out, by series and period, but a week of the cases, 3-day periods and days
  ...["leftOut.cases.day", "leftOut.cases.ofDays#1", "leftOut.cases.weeks#1", "leftOut.deaths.day", "leftOut.deaths.week", "leftOut.deaths.weeks#1", "leftOut.deaths.ofDaysPlural#1"],
  // the deaths' shares taken as set, but the infections' alone and the symptomatic infections' beside a share reported
  ...["deaths.taken.symptomatic", "deaths.takenReported.infections#1"],
  // the values at an edge, but the seed alone and the R₀ with the reporting rate
  ...["edge.text#3", "edge.text#4"],
  // a sampler's interval, by whether it held the scatter and how approximate it was, and the settings it does not cover
  ...["sampler.covers.fewerDraws", "sampler.coversHeld.unsettled", "sampler.notCovered#1", "sampler.notCovered#4"],
];

/** The numbers the fit's notes count, each recorded at 1 in notes.txt (onesOf). */
const COUNTED_AT_ONE = [
  "caseDelay.mean(0)", "caseDelay.spread(0)", "deaths.delayFitted.mean(0)", "deaths.delayFitted.spread(0)", "deaths.delaySet.mean(0)", "deaths.delaySet.spread(0)",
  "generation(0)", "normal.widened(0)",
];

/** The forms of a counted noun the English entries choose between, each as the notes write it. */
const COUNTED = ["for 1 count beyond", "for 4 counts beyond", "the deaths: 1 day, a spread", "the deaths: 30 days, a spread"];

describe("what English says today, word for word", () => {
  it.each(TOOL_CALLS)("the assistant reads the same result of %s", async (name, call) => recorded(`tool-${name}.txt`, toolText(await call())));

  // each combination of the choices in the counts' warnings is in the call made for it, so a recording cannot lose one unnoticed
  it.each(COUNTS_CALLS)("%s says the variant it is for", async (label, _input, says) => {
    const { content } = (await conversation()).steps.find((step) => step.label === label)!.outcome;
    for (const words of says) expect(content, words).toContain(words);
  });

  it("the assistant's instructions and the About block", () => {
    recorded("system.txt", systemBlocks("en", ["en"]).map((block) => block.text).join("\n\n"));
    recorded("about.txt", aboutBlock(FULL_PROFILE, MEMORIES)!);
  });

  it("the report, as Markdown and as HTML", async () => {
    const report = composeReport(FIXTURE, new Date("2026-10-09T15:00:00Z"));
    recorded("report.md.txt", renderMarkdown(report));
    recorded("report.html.txt", renderHtml(report));
    // the conversations' reports: a calibration, every measure, replicates; a library model, fitted start and delay, infections per person, a run unfinished
    const { report: written, libraryReport } = await conversation();
    recorded("report-conversation.md.txt", renderMarkdown(written));
    recorded("report-conversation.html.txt", renderHtml(written));
    recorded("report-library.md.txt", renderMarkdown(libraryReport));
    recorded("report-library.html.txt", renderHtml(libraryReport));
  });

  describe("a report in each of its branches (everyBranch)", () => {
    it.each(BRANCHES)("reads the same: %s", (name, input) => {
      const report = composeReport(input, BRANCH_NOW);
      recorded(`report-branch-${name}.json.txt`, JSON.stringify(report, null, 1));
      if (!RENDERED.includes(name)) return;
      recorded(`report-branch-${name}.md.txt`, renderMarkdown(report));
      recorded(`report-branch-${name}.html.txt`, renderHtml(report));
    });
  });

  // 250 literals of lib/report/compose.ts hold a letter: 122 are code (COMPOSE_CODE: 18 module paths and 62 keys, ids and
  // options, some used more than once), and 128 hold words a reader sees (COMPOSE_WORDS). Each of the 128 is reached by the
  // input of everyBranch() named beside it, whose recording holds it: no sentence of compose.ts is left unreached. As the words
  // move to the catalogue, their entries leave COMPOSE_WORDS and the count falls by as many.
  it("reaches every literal of compose.ts that holds words, each in an input of everyBranch()", () => {
    const lettered = literalsOf(COMPOSE_SOURCE).map(literalText).filter((text) => /[A-Za-z]/.test(text));
    expect(lettered).toHaveLength(250);
    expect([...COMPOSE_CODE].filter((code) => !lettered.includes(code))).toEqual([]);
    expect(lettered.filter((text) => !COMPOSE_CODE.has(text))).toEqual(COMPOSE_WORDS.map(([, literal]) => literal));
    expect(new Set(COMPOSE_WORDS.map(([key]) => key)).size).toBe(COMPOSE_WORDS.length);
    const texts = new Map(BRANCHES.map(([name, input]) => [name, textsOf(composeReport(input, BRANCH_NOW))]));
    const unreached = COMPOSE_WORDS.filter(([, literal, by, seen]) => {
      const held = texts.get(by) ?? [];
      return !held.some((text) => asWords(literal).test(text) && (seen === undefined || text.includes(seen)));
    });
    expect(unreached.map(([key, , by]) => `${key} (${by})`)).toEqual([]);
  });

  it("the words around a report: the runs a text names, its words counted, the file it downloads as, write_report's answers, the instructions with the menu", async () => {
    const sections: string[] = [];
    const section = (title: string, lines: string[]) => sections.push([`== ${title}`, ...lines].join("\n"));
    section("namedRuns(text, highest): the runs a report's text names (lib/tools/writeReport.ts)", NAMED_RUNS.map(([text, highest]) => `${quoted(text)}, highest ${highest}: [${namedRuns(text, highest).join(", ")}]`));
    section("wordCount(narrative) (lib/report/document.ts)", WORD_COUNTS.map(([name, narrative]) => `${name}: ${wordCount(narrative)}`));
    const files: string[] = [];
    try {
      for (const [title, version] of TITLES) {
        const id = "77777777-7777-4777-8777-777777777777";
        const document: ReportDocument = { version: 1, title, subtitle: `EpiChat report · version ${version}`, generatedAt: BRANCH_NOW.toISOString(), language: "en", sections: [] };
        database(fakeAdmin({ reports: [{ data: { id, user_id: "u-1", conversation_id: "c-1", version, title, document } }] }).client);
        const response = await readReport(new Request(`http://localhost/api/reports/${id}?format=md`), { params: Promise.resolve({ id }) });
        files.push(`${quoted(title)}, version ${version}: slugOf ${quoted(slugOf(title))}; Content-Disposition ${response.headers.get("Content-Disposition")}`);
      }
    } finally {
      vi.mocked(adminClient).mockReset();
    }
    section("slugOf(title), and the Content-Disposition of the report's Markdown (app/api/reports/[id]/route.ts)", files);
    section("write_report's answers (lib/tools/writeReport.ts)", await writeReportAnswers());
    // the instructions are the block system.txt records; the language block follows them
    const blocks = systemBlocks("en", LOCALES);
    expect(blocks[0]).toEqual(systemBlocks("en", ["en"])[0]);
    section(`systemBlocks("en", ${JSON.stringify(LOCALES)}): an English page with the language menu (lib/chat/prompt.ts)`, blocks.map((block, i) => {
      const { text, ...rest } = block;
      return `-- block ${i + 1} of ${blocks.length}, ${JSON.stringify(rest)}:\n${i === 0 ? "(the instructions, as system.txt records them)" : text}`;
    }));
    recorded("report-words.txt", sections.join("\n\n"));
  });

  it("the sources written into the downloaded script", async () => {
    const run = (await conversation()).runs[1];
    // measles as the database has it: each value still the database's names its source
    const valid = validateParams({ schema_version: 2, disease: { model: "seir", dur_exp: { mean_days: 12 }, dur_inf: { mean_days: 8 }, p_death: 0.015 } });
    if (!valid.ok) throw new Error(valid.error);
    const measles = withR0(valid.params, 15);
    const sources = [...scriptSources(run.dataSources, (run.result as SimSuccess).effective_params, "measles"), ...scriptSources([], measles, "measles")];
    recorded("script.txt", JSON.stringify(sources, null, 2));
  });

  // the status line and the reply's own messages show only while a reply runs or after it fails, where a static render does not reach
  it("the status line while a reply runs, and what is said when a reply fails or will not stop", () => {
    const statuses = Object.keys(en.activity.status.tools).map((tool) => `${tool}: ${statusText(en, { tool })}`);
    recorded("status.txt", [statusText(en, "thinking"), ...statuses, `an unknown tool: ${statusText(en, { tool: "something_new" })}`, en.chat.reply.interrupted, en.chat.reply.stopFailed, en.chat.reply.stopSlow].join("\n"));
  });

  describe("a fit's notes (calibrationNotes), one result per branch", () => {
    it("reads the same", () => {
      recorded("notes.txt", FIT_BRANCHES.map(([name, fit]) => [`== ${name}`, ...notesOf(fit).map((note) => `- ${note}`)].join("\n")).join("\n\n"));
    });

    // every entry of the fit's notes (notes.fit) in each of its forms, both in notes.txt and, but NOTES_ONLY, in what the
    // assistant reads after a fitted run; calibrationNotes itself writes no text, only the keys it compares and picks (caseCounts),
    // and pushes its notes in 23 places, so a new place (a new condition, even for entries already reached) needs its count here
    // and a result in notes.txt
    it("reaches every entry in each of its forms, both in notes.txt and in what the assistant reads after a fitted run", async () => {
      expect(NOTES_FROM).toBeGreaterThan(0);
      expect(NOTES_TO).toBeGreaterThan(NOTES_FROM);
      expect(NOTES_SOURCE).toContain("export function calibrationNotes(t: Catalogue, c: CalibrationResult): string[] {");
      expect(NOTES_SOURCE.match(/notes\.push\(/g)).toHaveLength(23);
      expect(literalPieces(NOTES_SOURCE).filter((piece) => !/^[a-z][A-Za-z0-9_]*$/.test(piece))).toEqual([]);
      const entries = leaves(en.notes.fit);
      const own = new Set(entries.flatMap(([, entry]) => (typeof entry === "string" ? [entry] : [])));
      const examples = examplesFor(en).notes.fit as Record<string, unknown>;
      const examplesOf = (key: string) => key.split(".").reduce<unknown>((at, part) => (at as Record<string, unknown> | undefined)?.[part], examples);
      const forms = entries.flatMap(([key, entry]) => formsOf(key, entry, examplesOf(key), own));
      expect(entries).toHaveLength(90);
      expect(forms.length).toBeGreaterThan(entries.length);
      const notes = readFileSync(new URL("../fixtures/english/notes.txt", import.meta.url), "utf8");
      const { steps } = await conversation();
      const told = FIT_RUNS.map(([label]) => steps.find((step) => step.label === label)!.outcome.content).join("\n");
      expect(forms.filter(([, form]) => !asPattern(form).test(notes)).map(([label, form]) => `${label}: ${form}`)).toEqual([]);
      expect(forms.filter(([, form]) => !asPattern(form).test(told)).map(([label]) => label)).toEqual(NOTES_ONLY);
      for (const words of COUNTED) {
        expect(notes, words).toContain(words);
        expect(told, words).toContain(words);
      }
      const ones = entries.flatMap(([key, entry]) => onesOf(key, entry, examplesOf(key), own));
      expect(ones.map(([label]) => label)).toEqual(COUNTED_AT_ONE);
      expect(ones.filter(([, form]) => !asPattern(form).test(notes)).map(([label, form]) => `${label}: ${form}`)).toEqual([]);
    });
  });

  // a day counted as one, which no recording shows in these entries (the fit's notes have theirs in notes.txt); the
  // literature's notes write "1 days" as Python's check_params does, which tests/sim/parity.test.ts holds them to
  it("a delay and a measure's start of one day", () => {
    const late = "after a person becomes infectious, but the infectious period is 1 day on average: most people recover first, so it changes little. A shorter delay (delay_days) would let it act.";
    expect([
      en.parameters.calibration.caseDelay(1),
      en.parameters.calibration.deathDelay(1),
      en.data.calibration.caseDelay(1),
      en.data.calibration.caseDelaySpread(1, 0.5),
      en.data.calibration.deathDelaySpread(1, 0.5),
      en.notes.late.treatment(1, 1),
      en.notes.late.isolation(1, 1),
    ]).toEqual([
      "cases 1 day after infection",
      "deaths 1 day after the infectious period",
      "cases reported 1 day after infection",
      "cases reported 1 day after infection (sd 0.5)",
      "deaths 1 day after the infectious period (sd 0.5)",
      `The treatment starts 1 day ${late}`,
      `The isolation starts 1 day ${late}`,
    ]);
  });

  // no configure_simulation reaches this ending of rateNotInCounts: a calibration needs at least four counts, and weekly counts give a step each
  it("the warnings no tool call reaches, built directly", () => {
    const valid = validateParams({ schema_version: 2, disease: { model: "sir" }, run: { calibration: { cases: [12, 30, 75, 160], period_days: 7, fit_reporting_rate: true } } });
    if (!valid.ok) throw new Error(valid.error);
    const weekly = valid.params;
    const lines = (["fit_seed", "fit_start"] as const).map((free) => {
      const one = { ...weekly, run: { ...weekly.run, calibration: { ...weekly.run.calibration!, cases: [12], [free]: true } } };
      return `== rateNotInCounts (lib/tools/shared.ts), weekly counts fewer than two, ${free}\n${rateWarning(one)}`;
    });
    recorded("warnings-built-directly.txt", lines.join("\n\n"));
  });

  describe("what a route or the chat answers with", () => {
    const settings = loadSettings({});

    beforeAll(() => {
      vi.spyOn(console, "error").mockImplementation(() => {});
    });
    afterAll(() => {
      vi.mocked(console.error).mockRestore();
    });

    it("reads the same", async () => {
      const lines: string[] = [];
      const add = (file: string, ...sentences: string[]) => lines.push(...sentences.map((sentence) => `${file}: ${sentence}`));
      // the chat's notices and messages, now the catalogue's (handleChat answers with them: tests/chat/handleChat.test.ts),
      // named by the file that wrote them before
      const p = en.problems;
      add("lib/chat/events.ts", p.notices.stopped, p.notices.time_limit, en.chat.reply.stoppedNothing, p.timeLimitNothing);
      add("lib/chat/handleChat.ts", p.chat.unavailable, p.chat.conversationInvalid, p.chat.conversationNotFound, p.cutOff, ...Object.values(p.discards));
      const request = (raw: string) => {
        const result = parseChatRequest(en, raw, settings);
        return result.ok ? "" : result.problem.message;
      };
      add("lib/chat/request.ts", request("not json"), request(JSON.stringify({ text: "   " })), request(JSON.stringify({ text: "x".repeat(settings.maxMessageChars + 1) })));
      // the marks and notices a reply leaves in the conversation; the first and the last are read by the model only
      const notice = eventOfBlock(en, searchError("st_1", "max_uses_exceeded") as never) as { message: string };
      add("lib/chat/runTurn.ts", TOOL_LIMIT_RESULT, STOPPED_MARK, TIMED_OUT_MARK, notice.message, STOPPED_TOOL);
      add("lib/usage.ts", capMessage(en, "daily_turns", settings), capMessage(en, "monthly_budget", settings));
      add("lib/participant.ts", ...(["sign_in", "forbidden", "consent", "profile"] as const).map((status) => apiRefusal(en, status)!.message));
      const routes = (await routeAnswers()).map(({ file, message }) => `${file}: ${message}`);
      recorded("messages.txt", [...lines, ...new Set(routes)].join("\n"));
    });

    it("has no sentence written in a route: each is the catalogue's", () => {
      const files = readdirSync(new URL("../../app/api/", import.meta.url), { recursive: true }).map(String).filter((file) => file.endsWith("route.ts"));
      expect(files.length).toBeGreaterThan(15);
      const written: string[] = [];
      for (const file of files) {
        const source = readFileSync(new URL(`../../app/api/${file.replace(/\\/g, "/")}`, import.meta.url), "utf8");
        // a message (`message: "..."`) or a sentence kept in a constant (`const NOT_READ = "The picture..."`)
        for (const match of source.matchAll(/message: (["`])((?:(?!\1).)*)\1|const [A-Z_]+ = (["`])([A-Z](?:(?!\3).)*)\3/g)) written.push(`app/api/${file}: ${match[0]}`);
      }
      expect(written).toEqual([]);
    });

    it("has every sentence of the catalogue's problems recorded, as a route or the chat answers with it", () => {
      const messages = readFileSync(new URL("../fixtures/english/messages.txt", import.meta.url), "utf8").split(/\r?\n/).map((line) => line.slice(line.indexOf(": ") + 2));
      const examples = examplesFor(en).problems as unknown as Record<string, unknown>;
      const at = (root: unknown, key: string) => key.split(".").reduce<unknown>((value, part) => (value as Record<string, unknown> | undefined)?.[part], root);
      // the heading above a failed step's detail is shown outside English only (components/panel/ActivitySection.tsx)
      const entries = leaves(en.problems).filter(([key]) => key !== "technicalDetail");
      expect(entries.length).toBeGreaterThan(40);
      for (const [key, value] of entries) {
        const sentence = typeof value === "string" ? value : (value as (...args: unknown[]) => string)(...(at(examples, key) as unknown[][])[0]);
        expect(messages, `problems.${key}`).toContain(sentence);
      }
    });
  });

  it("what the buttons send", () => {
    const sections: string[] = [];
    const section = (title: string, lines: string[]) => sections.push([`== ${title}`, ...lines].join("\n"));
    section("the questions on the welcome screen", introQuestions(en));
    for (const [stage, drafts] of Object.entries(draftsOf(en))) section(`the drafts offered at the stage ${stage}`, drafts.length > 0 ? drafts : ["(none)"]);
    for (const r of REFERENCE_CASES) section(`"Use this value" on a reference: ${r.name}`, [referenceOf(r)]);
    for (const c of COUNTS_CASES) {
      const block = countsOf(c.raw, c.from);
      section(`counts attached from ${c.name}`, [block.ok ? block.text : `(refused: ${block.reason})`]);
    }
    for (const [name, diagnostic] of WHAT_IF_PAYLOADS) {
      const offered = diagnostic.levers.map((lever) => `- ${lever.label}\n  ${lever.rationale}`);
      const buttons = tryNextLabels(en, { diagnostics: [diagnostic] } as RunPayload).map(({ label }) => `[${label}]`);
      section(`the interventions to try after a run (epichat/sim/diagnostics.py _what_if), ${name}`, [...offered, `buttons: ${buttons.join(" ")}`]);
    }
    recorded("buttons.txt", sections.join("\n\n"));
  });

  it.each(Object.keys(SCREENS))("the page reads the same: %s", (name) => recorded(`screen-${name}.html`, markup(SCREENS[name])));

  it("keeps a recording of each of these and nothing else", () => {
    const expected = [...TOOL_STEPS.map((label) => `tool-${label}.txt`), ...OTHERS, ...Object.keys(SCREENS).map((name) => `screen-${name}.html`)].sort();
    expect(readdirSync(new URL("../fixtures/english/", import.meta.url)).sort()).toEqual(expected);
  });
});
