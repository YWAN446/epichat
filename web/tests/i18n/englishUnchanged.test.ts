import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FULL_PROFILE, MEMORIES, TOOL_STEPS, conversation, markup, recorded, screens } from "../helpers/screens";
import { FIXTURE } from "../report/fixture";
import { systemBlocks } from "@/lib/chat/prompt";
import { statusText } from "@/lib/client/turn";
import { en } from "@/lib/i18n/catalogue/en";
import { aboutBlock } from "@/lib/profile/about";
import { composeReport } from "@/lib/report/compose";
import { renderHtml } from "@/lib/report/html";
import { renderMarkdown } from "@/lib/report/markdown";
import type { SimSuccess } from "@/lib/sim/client";
import { validateParams, withR0 } from "@/lib/sim/params";
import { scriptSources } from "@/lib/sim/scriptSources";
import type { ToolOutcome } from "@/lib/tools/types";

// Each tool, at each place it uses a builder the catalogue will take over, in a conversation made once (tests/helpers/screens.ts).
const TOOL_CALLS: [string, () => Promise<ToolOutcome>][] = TOOL_STEPS.map((label) => [label, async () => (await conversation()).steps.find((step) => step.label === label)!.outcome]);

const SCREENS = await screens("en");
/** The recordings besides the tools' and the screens'. */
const OTHERS = ["system.txt", "about.txt", "status.txt", "report.md.txt", "report.html.txt", "report-conversation.md.txt", "report-conversation.html.txt", "report-library.md.txt", "report-library.html.txt", "script.txt"];

describe("what English says today, word for word", () => {
  it.each(TOOL_CALLS)("the assistant reads the same result of %s", async (name, call) => recorded(`tool-${name}.txt`, (await call()).content));

  it("the assistant's instructions and the About block", () => {
    recorded("system.txt", systemBlocks("en").map((block) => block.text).join("\n\n"));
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

  it.each(Object.keys(SCREENS))("the page reads the same: %s", (name) => recorded(`screen-${name}.html`, markup(SCREENS[name])));

  it("keeps a recording of each of these and nothing else", () => {
    const expected = [...TOOL_STEPS.map((label) => `tool-${label}.txt`), ...OTHERS, ...Object.keys(SCREENS).map((name) => `screen-${name}.html`)].sort();
    expect(readdirSync(new URL("../fixtures/english/", import.meta.url)).sort()).toEqual(expected);
  });
});
