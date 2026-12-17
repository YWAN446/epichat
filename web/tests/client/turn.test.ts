import { describe, expect, it } from "vitest";

import type { ChatStreamEvent } from "@/lib/chat/events";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";
import { LOCALES } from "@/lib/i18n/locales";
import { applyEvent, lastRecap, lastStage, lastSuggestions, startTurn, statusText, type TurnProgress } from "@/lib/client/turn";

function play(events: ChatStreamEvent[]): TurnProgress {
  return events.reduce((progress, event) => applyEvent(progress, event), startTurn());
}

const CONFIG = { kind: "config" as const, applied: {}, approx_r0: 12, config: { disease: "measles", disease_type: "sir", country: null, n_agents: 10000, sim_dur_years: 1, dur_inf: 8, dur_exp: null, interventions: [] }, warnings: [], new_scenario: false };

describe("applyEvent", () => {
  it("starts thinking, with no result", () => {
    expect(startTurn()).toEqual({ blocks: [], status: "thinking", stage: null, suggestions: [], recap: [], result: null });
    expect(statusText(en, "thinking")).toBe("Thinking…");
    expect(en.chat.reply.interrupted).toBe("The reply was interrupted. Please try again.");
  });

  it("extends the open text block and starts a new one after any other block", () => {
    const progress = play([
      { type: "text", delta: "Let me " }, { type: "text", delta: "configure it." },
      { type: "tool_use", id: "tu_1", name: "configure_simulation", input: {} },
      { type: "tool_result", id: "tu_1", name: "configure_simulation", ok: true, payload: CONFIG },
      { type: "text", delta: "Done." },
    ]);
    expect(progress.blocks).toEqual([
      { kind: "text", text: "Let me configure it." },
      { kind: "tool_use", id: "tu_1", name: "configure_simulation", input: {} },
      { kind: "tool_result", id: "tu_1", name: "configure_simulation", ok: true, payload: CONFIG },
      { kind: "text", text: "Done." },
    ]);
    expect(progress.status).toBeNull();
  });

  it("shows what is happening: the tool's status, thinking after a result, the web statuses", () => {
    expect(play([{ type: "text", delta: "x" }]).status).toBeNull();
    expect(play([{ type: "tool_use", id: "tu_1", name: "run_simulation", input: {} }]).status).toEqual({ tool: "run_simulation" });
    expect(play([{ type: "tool_use", id: "tu_1", name: "run_simulation", input: {} }, { type: "tool_result", id: "tu_1", name: "run_simulation", ok: false, payload: { kind: "tool_error", message: "x" } }]).status).toBe("thinking");
    expect(play([{ type: "web_search", query: "measles Kenya" }]).status).toEqual({ tool: "web_search" });
    expect(play([{ type: "web_fetch", url: "https://www.who.int", title: "WHO" }]).status).toEqual({ tool: "web_fetch" });
    expect(play([{ type: "tool_use", id: "tu_1", name: "something_new", input: {} }]).status).toEqual({ tool: "something_new" });
    // the page words it, in English as before
    expect(statusText(en, { tool: "run_simulation" })).toBe("Running the simulation — this usually takes 1–2 minutes…");
    expect(statusText(en, { tool: "web_search" })).toBe("Searching the web…");
    expect(statusText(en, { tool: "web_fetch" })).toBe("Reading the page…");
    expect(statusText(en, { tool: "something_new" })).toBe("Running something_new…");
  });

  it.each(LOCALES)("in %s, words the status from the catalogue: thinking, each tool, and a tool it has no word for by its own name", (locale) => {
    const t = catalogueFor(locale);
    expect(statusText(t, "thinking")).toBe(t.activity.status.thinking);
    for (const tool of Object.keys(en.activity.status.tools) as (keyof typeof en.activity.status.tools)[]) {
      expect(statusText(t, { tool })).toBe(t.activity.status.tools[tool]);
      if (locale !== "en") expect(statusText(t, { tool })).not.toBe(statusText(en, { tool }));
    }
    expect(statusText(t, { tool: "something_new" })).toBe(t.activity.status.unknownTool("something_new"));
    expect(statusText(t, { tool: "something_new" })).toContain("something_new");
  });

  it("keeps the stage, the suggestions, and notices as blocks too", () => {
    const progress = play([
      { type: "stage", stage: "configure" }, { type: "notice", message: "WEB ERROR: unavailable" }, { type: "suggestions", items: ["Run it", "Fetch data"] },
    ]);
    expect(progress.stage).toBe("configure");
    expect(progress.suggestions).toEqual(["Run it", "Fetch data"]);
    expect(progress.blocks.map((b) => b.kind)).toEqual(["stage", "notice", "suggestions"]);
  });

  it("ends with the ids on done, or the message on discard and error", () => {
    const done = play([{ type: "text", delta: "Hi" }, { type: "done", turnId: "t1", conversationId: "c1", notice: "cut" }]);
    expect(done.result).toEqual({ ok: true, turnId: "t1", conversationId: "c1", notice: "cut" });
    expect(done.status).toBeNull();
    expect(play([{ type: "discard", message: "Dropped." }]).result).toEqual({ ok: false, message: "Dropped." });
    expect(play([{ type: "error", code: "daily_turns", message: "Limit." }]).result).toEqual({ ok: false, message: "Limit." });
  });

  it("carries the discard's code to the result, and no code when there is none", () => {
    expect(play([{ type: "discard", message: "Any sentence at all.", code: "stopped_nothing" }]).result).toEqual({ ok: false, message: "Any sentence at all.", code: "stopped_nothing" });
    expect(play([{ type: "discard", message: "Dropped." }]).result).not.toHaveProperty("code");
    expect(play([{ type: "error", code: "daily_turns", message: "Limit." }]).result).not.toHaveProperty("code");
  });

  it("keeps the recap items and lastRecap finds the newest turn that has one", () => {
    const progress = play([{ type: "text", delta: "Done." }, { type: "recap", items: ["A", "B"] }]);
    expect(progress.recap).toEqual(["A", "B"]);
    expect(progress.blocks.at(-1)).toEqual({ kind: "recap", items: ["A", "B"] });
    const turns = [
      { blocks: [{ kind: "recap" as const, items: ["old"] }] },
      { blocks: [{ kind: "text" as const, text: "no recap this time" }] },
    ];
    expect(lastRecap(turns)).toEqual(["old"]);
    expect(lastRecap([])).toEqual([]);
  });
});

describe("conversation state from blocks", () => {
  const turns = [
    { blocks: [{ kind: "stage" as const, stage: "configure" as const }, { kind: "suggestions" as const, items: ["Fetch data"] }] },
    { blocks: [{ kind: "text" as const, text: "Hi" }, { kind: "suggestions" as const, items: ["Run it"] }] },
  ];

  it("takes the last stage anywhere and the last turn's suggestions", () => {
    expect(lastStage(turns)).toBe("configure");
    expect(lastStage([])).toBe("understand");
    expect(lastSuggestions(turns)).toEqual(["Run it"]);
    expect(lastSuggestions([turns[0], { blocks: [{ kind: "text", text: "no chips" }] }])).toEqual([]);
    expect(lastSuggestions([])).toEqual([]);
  });
});
