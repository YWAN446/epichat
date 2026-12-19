/** The tutorial's recorded practice conversation (tutorial spec, "Decided how"): its shape, and the check that today's steps can play it. */
import { z } from "zod";
import type { DisplayTurn } from "@/components/Turn";
import recordingFile from "@/data/tutorial/recording.json";
import type { Block } from "@/lib/chat/events";
import { deriveArtifacts } from "@/lib/client/artifacts";
import { chipsFor, draftsOf } from "@/lib/client/drafts";
import { tryNextLabels } from "@/lib/client/tryNext";
import { lastStage, lastSuggestions } from "@/lib/client/turn";
import { en, type Catalogue } from "@/lib/i18n/catalogue/en";
import type { ReportDocument } from "@/lib/report/document";

export type Recording = {
  version: 1;
  title: string;
  /**
   * The exact chip texts the steps press, in order; each is also that turn's message. `questions`: the replies to the
   * questions the assistant asked between the data and the run, in order; absent or empty when it asked none.
   */
  press: { example: string; dataReply: string; questions?: string[]; runReply: string; option: string; reportReply: string };
  /**
   * The turns, one per press: the example, the data, one per question, the run, the what-if run, the report, so five
   * and the number of questions. Every run carries its chart series and no run id.
   */
  turns: DisplayTurn[];
  report: ReportDocument;
};

const Shape = z.object({
  version: z.literal(1),
  title: z.string().min(1),
  press: z.strictObject({
    example: z.string().min(1), dataReply: z.string().min(1), questions: z.array(z.string().min(1)).optional(), runReply: z.string().min(1), option: z.string().min(1), reportReply: z.string().min(1),
  }),
  turns: z.array(z.object({ id: z.string().min(1), userText: z.string().min(1), blocks: z.array(z.object({ kind: z.string() }).loose()), notice: z.null() })).min(5),
  report: z.object({ version: z.literal(1), title: z.string(), subtitle: z.string(), generatedAt: z.string(), language: z.string(), sections: z.array(z.object({ id: z.string(), heading: z.string(), blocks: z.array(z.unknown()) })).min(1) }),
});

function lastRun(turn: DisplayTurn) {
  const blocks = turn.blocks.filter((block): block is Extract<Block, { kind: "tool_result" }> => block.kind === "tool_result" && block.ok && block.payload.kind === "run");
  const payload = blocks.at(-1)?.payload;
  return payload && payload.kind === "run" ? payload : null;
}

/**
 * Why the steps cannot play the recording from start to finish on a conversation drawn with the texts `texts`, or null
 * when they can. Its buttons (the welcome's example, the suggested replies, the option under the first run) must be the
 * ones those texts show, and its report must be written in their language. Each reason names the text that does not
 * match, for the test that reads every recording of the repository (tests/tutorial/recording.test.ts).
 */
export function recordingProblem(raw: unknown, texts: Catalogue): string | null {
  const parsed = Shape.safeParse(raw);
  if (!parsed.success) return "its shape is not a recording's: version 1, a title, the presses, five turns or more, and a report";
  const { press, turns, report } = raw as Recording;
  if (report.language !== texts.locale) return `its report is written in "${report.language}", not in "${texts.locale}"`;
  const questions = press.questions ?? [];
  const messages = [press.example, press.dataReply, ...questions, press.runReply, press.option, press.reportReply];
  if (turns.length !== messages.length) return `it has ${turns.length} turns for ${messages.length} presses`;
  const unlike = turns.findIndex((turn, index) => turn.userText !== messages[index]);
  if (unlike >= 0) return `turn ${unlike + 1} says "${turns[unlike].userText}" where its press is "${messages[unlike]}"`;
  if (!draftsOf(texts).understand.includes(press.example)) return `the example "${press.example}" is not one the welcome shows`;
  // The data reply, each question's reply and the run reply: each is a chip the page shows after the turns before it.
  // The chips are those the practice page shows above the message box, as TutorialWorkspace computes them.
  const chipsAfter = (shown: DisplayTurn[]) => chipsFor(texts, lastStage(shown), lastSuggestions(shown)).items;
  const runTurn = 2 + questions.length;
  for (let index = 1; index <= runTurn; index++) {
    if (!chipsAfter(turns.slice(0, index)).includes(messages[index])) return `the reply "${messages[index]}" is not among the replies shown after turn ${index}`;
  }
  const early = turns.slice(0, runTurn).findIndex((turn) => lastRun(turn)); // the first run is the run reply's
  if (early >= 0) return `turn ${early + 1} holds a run, before the reply that runs`;
  const firstRun = lastRun(turns[runTurn]);
  if (!firstRun) return `turn ${runTurn + 1}, the reply that runs, holds no run`;
  if (!tryNextLabels(texts, firstRun).some((option) => option.label === press.option)) return `the option "${press.option}" is not among those shown under the first run`;
  if (!chipsAfter(turns.slice(0, runTurn + 2)).includes(press.reportReply)) return `the reply "${press.reportReply}" is not among the replies shown after turn ${runTurn + 2}`;

  const artifacts = deriveArtifacts(turns);
  if (!artifacts.config || artifacts.data.length === 0 || artifacts.runs.length !== 2 || !artifacts.report?.report_id) return "it does not hold a scenario, its data, two runs and a report";
  if (deriveArtifacts(turns.slice(0, 2)).data.length === 0) return "its data is not fetched in the first two turns"; // the Data step comes before the first run
  if (artifacts.runs.some((run) => !run.payload.series || run.payload.run_id)) return "a run has no chart series, or keeps its run id";
  return null;
}

/**
 * The recording, or null when it is not one the tutorial's steps can play from start to finish with the texts `texts`: the
 * texts of the language it is recorded in, with which the practice page draws its conversation (app/tutorial/page.tsx).
 */
export function readRecording(raw: unknown, texts: Catalogue): Recording | null {
  return recordingProblem(raw, texts) === null ? (raw as Recording) : null;
}

/** The English recording kept in the repository. */
export function loadRecording(): Recording | null {
  return readRecording(recordingFile, en);
}
