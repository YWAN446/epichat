/** The tutorial's recorded practice conversation (tutorial spec, "Decided how"): its shape, and the check that today's steps can play it. */
import { z } from "zod";
import type { DisplayTurn } from "@/components/Turn";
import recordingFile from "@/data/tutorial/recording.json";
import type { Block } from "@/lib/chat/events";
import { deriveArtifacts } from "@/lib/client/artifacts";
import { chipsFor, draftsOf } from "@/lib/client/drafts";
import { tryNextLabels } from "@/lib/client/tryNext";
import { lastStage, lastSuggestions } from "@/lib/client/turn";
import { en } from "@/lib/i18n/catalogue/en";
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

/** The chips the practice page shows above the message box once `turns` are on show, as TutorialWorkspace computes them. */
function chipsAfter(turns: DisplayTurn[]): string[] {
  return chipsFor(en, lastStage(turns), lastSuggestions(turns)).items;
}

/**
 * The recording, or null when it is not one the tutorial's steps can play from start to finish. The tutorial is English on a
 * page in any language (app/tutorial/page.tsx gives it the English texts), so its buttons are compared with the English ones.
 */
export function readRecording(raw: unknown): Recording | null {
  const parsed = Shape.safeParse(raw);
  if (!parsed.success) return null;
  const recording = raw as Recording;
  const { press, turns } = recording;
  const questions = press.questions ?? [];
  const messages = [press.example, press.dataReply, ...questions, press.runReply, press.option, press.reportReply];
  if (turns.length !== messages.length || turns.some((turn, index) => turn.userText !== messages[index])) return null;
  if (!draftsOf(en).understand.includes(press.example)) return null;
  // The data reply, each question's reply and the run reply: each is a chip the page shows after the turns before it.
  const runTurn = 2 + questions.length;
  for (let index = 1; index <= runTurn; index++) if (!chipsAfter(turns.slice(0, index)).includes(messages[index])) return null;
  if (turns.slice(0, runTurn).some((turn) => lastRun(turn))) return null; // the first run is the run reply's
  const firstRun = lastRun(turns[runTurn]);
  if (!firstRun || !tryNextLabels(en, firstRun).some((option) => option.label === press.option)) return null;
  if (!chipsAfter(turns.slice(0, runTurn + 2)).includes(press.reportReply)) return null;

  const artifacts = deriveArtifacts(turns);
  if (!artifacts.config || artifacts.data.length === 0 || artifacts.runs.length !== 2 || !artifacts.report?.report_id) return null;
  if (deriveArtifacts(turns.slice(0, 2)).data.length === 0) return null; // the Data step comes before the first run
  if (artifacts.runs.some((run) => !run.payload.series || run.payload.run_id)) return null;
  return recording;
}

/** The recording kept in the repository. */
export function loadRecording(): Recording | null {
  return readRecording(recordingFile);
}
