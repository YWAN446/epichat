// Turns database rows into the tutorial's recording (tutorial spec, "Making the recording"). Plain JavaScript so the
// export script can run it with Node alone; tests/tutorial/recording.test.ts covers it.

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** The app's languages, as lib/i18n/locales.ts lists them (LOCALES; a test holds the two equal). */
export const LANGUAGES = ["en", "es", "fr", "zh"];

/**
 * The file in data/tutorial that holds the recording of a conversation made on a page in `language`: recording.json for
 * English, recording.<code>.json for another language. Throws for anything that is not a code of LANGUAGES.
 *
 * @param {string} language
 */
export function recordingFileName(language) {
  if (!LANGUAGES.includes(language)) throw new Error(`"${language}" is not a language of the app: give one of ${LANGUAGES.join(", ")}`);
  return language === "en" ? "recording.json" : `recording.${language}.json`;
}

/**
 * Refuses a report written in another language than `language`, the one the export was given: a conversation made on a
 * page in one language must never be written to another language's file (above all recording.json, by a forgotten
 * language). A document that names no language counts as English, as one stored before stage 4 of the languages does.
 * The message names the two codes and nothing else of the conversation.
 *
 * @param {Record<string, unknown> | null | undefined} report
 * @param {string} language
 */
export function checkReportLanguage(report, language) {
  const written = report?.language ?? "en";
  if (written !== language) {
    const code = typeof written === "string" && written.length <= 16 ? written : "(not a language code)";
    throw new Error(`the report is written in "${code}", not in "${language}": give the language of the page the conversation was made on`);
  }
}

/** Every string in a JSON value, rewritten. */
function mapStrings(value, fn) {
  if (typeof value === "string") return fn(value);
  if (Array.isArray(value)) return value.map((item) => mapStrings(item, fn));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mapStrings(item, fn)]));
  return value;
}

/**
 * The chip texts the tutorial presses, read from the conversation's own messages by position: the first is the example,
 * the second the reply that fetches the data, the last three the reply that runs, the Try next option and the reply
 * that asks for the report, and every one in between a reply to a question the assistant asked before the run. The
 * questions are left out when there is none, so the English conversation gives the five texts it always had.
 *
 * @param {{ userText: string }[]} turns
 */
export function pressOf(turns) {
  if (turns.length < 5) throw new Error(`expected at least five turns (example, fetch data, run, Try next option, report), found ${turns.length}`);
  const messages = turns.map((turn) => turn.userText);
  const questions = messages.slice(2, -3);
  const [runReply, option, reportReply] = messages.slice(-3);
  return { example: messages[0], dataReply: messages[1], ...(questions.length > 0 ? { questions } : {}), runReply, option, reportReply };
}

/**
 * From rows to a recording: the chip texts are read from the turns (pressOf), refused when the first run is not in the
 * turn read as the reply that runs (a confirmation after the Try next run, say), turn ids become "practice-N", each run
 * carries its chart series and no run id (so nothing is fetched), every other database id becomes "practice", and the
 * report document is attached. Throws, before anything else, when the report is not written in `language`, the language
 * the export was given (checkReportLanguage), and when one of the forbidden strings (the owner's email, its local part) is
 * left anywhere in the text.
 *
 * @param {{ title: string, turns: { userText: string, blocks: any[] }[], series: Record<string, unknown>,
 *           report: Record<string, unknown> | null, language: string, forbidden: string[] }} input
 */
export function toRecording({ title, turns, series, report, language, forbidden }) {
  checkReportLanguage(report, language);
  const press = pressOf(turns);
  // Read by position, the third turn from the last is the reply that runs: the first run must be there, and in no turn before it.
  const holdsRun = (turn) => turn.blocks.some((block) => block.kind === "tool_result" && block.payload?.kind === "run");
  const runTurn = turns.length - 3;
  if (!holdsRun(turns[runTurn]) || turns.slice(0, runTurn).some(holdsRun)) {
    throw new Error("the first run is not in the third turn from the last: the turns are not the example, the data, a reply to each question, the run, the Try next option and the report");
  }
  const cleanTurns = turns.map((turn, index) => ({
    id: `practice-${index + 1}`,
    userText: turn.userText,
    notice: null,
    blocks: turn.blocks.map((block) => {
      if (block.kind !== "tool_result" || !block.payload || block.payload.kind !== "run") return block;
      const payload = { ...block.payload };
      if (!payload.series && payload.run_id && series[payload.run_id]) payload.series = series[payload.run_id];
      if (!payload.series) throw new Error(`run ${payload.run_id ?? "(no id)"} has no chart series`);
      payload.run_id = null;
      return { ...block, payload };
    }),
  }));
  const recording = mapStrings({ version: 1, title, press, turns: cleanTurns, report }, (text) => text.replace(UUID, "practice"));
  const text = JSON.stringify(recording).toLowerCase();
  for (const word of forbidden) {
    if (word && text.includes(word.toLowerCase())) throw new Error(`the recording still contains "${word}"`);
  }
  return recording;
}
