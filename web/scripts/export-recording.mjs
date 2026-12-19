// Remake the tutorial's recording in one language from one conversation (tutorial spec, "Making the recording").
//
//   node scripts/export-recording.mjs <conversation id> <owner email> [language] [folder holding .env.local]
//
// `language` is the page's language the conversation was made in, a code of the app's languages, English when none is
// given: English's recording is data/tutorial/recording.json, another language's recording.<code>.json (recordingLib.mjs,
// recordingFileName). Read-only: three selects with the secret key from .env.local. Prints row counts only, never a key or a row.
// The chip texts the tutorial presses are the conversation's own messages, in order: the example, the reply that
// fetches data, a reply to each question the assistant asked before the run (none in the English conversation), the
// reply that runs, the Try next option, and the reply that asks for the report (recordingLib.mjs, pressOf). Nothing is
// written when the conversation's report has no document, when it is not written in `language` (recordingLib.mjs,
// checkReportLanguage: a language left out can never put another language's conversation in recording.json), or when the
// assistant used the remember tool in it (recordingLib.mjs, MEMORY_TOOL). The file is public: read it before committing it
// (data/tutorial/NOTES.md).
import { writeFileSync } from "node:fs";
import path from "node:path";
import nextEnv from "@next/env";
import { createClient } from "@supabase/supabase-js";
import { recordingFileName, toRecording } from "./recordingLib.mjs";

const USAGE = "usage: node scripts/export-recording.mjs <conversation id> <owner email> [language] [folder holding .env.local]";
const [conversationId, email, language = "en", envDir = process.cwd()] = process.argv.slice(2);
if (!conversationId || !email) {
  console.error(USAGE);
  process.exit(1);
}
let file;
try {
  file = recordingFileName(language);
} catch (error) {
  console.error(`${error.message}\n${USAGE}`);
  process.exit(1);
}
nextEnv.loadEnvConfig(envDir, false, { info: () => {}, error: () => {} });
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) {
  console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY were not found in .env.local");
  process.exit(1);
}
const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

async function rows(query, what) {
  const { data, error } = await query;
  if (error) throw new Error(`${what} read failed: ${error.message}`);
  return data ?? [];
}

const turnRows = await rows(
  admin.from("turns").select("id, seq, user_text, stop, turn_events(seq, kind, payload)").eq("conversation_id", conversationId).in("stop", ["end_turn", "max_tokens"]).order("seq", { ascending: true }),
  "turns",
);
const turns = turnRows.map((row) => ({
  userText: row.user_text,
  blocks: [...(row.turn_events ?? [])]
    .sort((a, b) => a.seq - b.seq)
    .filter((event) => event.kind !== "thinking")
    .map((event) => ({ kind: event.kind, ...event.payload })),
}));
const runIds = turns.flatMap((turn) => turn.blocks.filter((b) => b.kind === "tool_result" && b.payload?.kind === "run" && b.payload.run_id).map((b) => b.payload.run_id));
const runRows = runIds.length > 0 ? await rows(admin.from("runs").select("id, series").in("id", runIds), "runs") : [];
const reportRows = await rows(admin.from("reports").select("title, document, version").eq("conversation_id", conversationId).order("version", { ascending: false }).limit(1), "reports");
console.log(`turns: ${turns.length}, runs: ${runRows.length}, reports: ${reportRows.length}`);
if (turns.length < 5 || reportRows.length !== 1) {
  console.error("expected five turns or more (example, fetch data, a reply to each question, run, Try next option, report) and one report");
  process.exit(1);
}

const recording = toRecording({
  title: reportRows[0].title,
  turns,
  series: Object.fromEntries(runRows.map((row) => [row.id, row.series])),
  report: reportRows[0].document,
  language,
  forbidden: [email, email.split("@")[0]],
});
const out = path.join(process.cwd(), "data", "tutorial", file);
writeFileSync(out, `${JSON.stringify(recording, null, 1)}\n`);
console.log(`wrote data/tutorial/${file}`);
