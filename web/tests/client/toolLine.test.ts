import { createElement } from "react";
import { describe, expect, it } from "vitest";

import { ToolLine } from "@/components/ToolLine";
import { toolDetail, toolLine, toolName } from "@/lib/client/toolLine";
import { statusText } from "@/lib/client/turn";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { en, type Catalogue } from "@/lib/i18n/catalogue/en";
import { LOCALES } from "@/lib/i18n/locales";
import type { ConfigPayload } from "@/lib/tools/types";
import { renderIn } from "../helpers/i18n";

const CONFIG: ConfigPayload & { duration_ms: number } = {
  kind: "config", applied: { disease: "measles", r0: 12 }, approx_r0: 12.0,
  config: { disease: "measles", disease_type: "sir", country: "KEN", n_agents: 10000, sim_dur_years: 1, dur_inf: 8, dur_exp: null, interventions: [] },
  warnings: ["r0 high"], new_scenario: false, duration_ms: 12, changed: [{ path: "run.n_agents", from: 10000, to: 20000 }],
};
/** The label as the chat line shows it: the icon, then the name. */
const label = (t: Catalogue, name: string) => {
  const tool = toolName(t, name);
  return `${tool.icon} ${tool.name}`;
};

describe("tool lines", () => {
  it("reads the parameters payload like the other cards", () => {
    expect(toolLine(en, "describe_parameters", { kind: "parameters", model: "seir", disease: "measles", count: 31 }, true)).toEqual({ icon: "📋", name: "Parameter list", detail: "model: seir; disease: measles; count: 31", warn: false });
  });

  it("labels the parameter list", () => {
    expect(label(en, "describe_parameters")).toBe("📋 Parameter list");
    expect(statusText(en, { tool: "describe_parameters" })).toBe("Listing the parameters…");
  });

  it("carries the Python labels", () => {
    expect(label(en, "configure_simulation")).toBe("⚙️ Configured simulation");
    expect(label(en, "run_simulation")).toBe("▶️ Simulation");
    expect(label(en, "web_fetch")).toBe("📄 Read page");
    expect(label(en, "fetch_vaccination_coverage")).toBe("🔧 Vaccination coverage");     // WHO's GHO API is retired
    expect(statusText(en, { tool: "fetch_vaccination_coverage" })).toBe("Fetching vaccination coverage…");
    expect(statusText(en, { tool: "run_simulation" })).toBe("Running the simulation — this usually takes 1–2 minutes…");
    expect(statusText(en, { tool: "lookup_disease" })).toBe("Looking up disease parameters…");
    expect(label(en, "something_new")).toBe("🔧 something_new");
    expect(statusText(en, { tool: "something_new" })).toBe("Running something_new…");
  });

  it("formats the first four payload fields with Python's value formatting, skipping the card's bookkeeping", () => {
    expect(toolLine(en, "configure_simulation", CONFIG, true)).toEqual({
      icon: "⚙️",
      name: "Configured simulation",
      detail: "applied: disease: measles, r0: 12; approx_r0: 12; config: disease: measles, disease_type: sir, country: KEN; warnings: r0 high",
      warn: false,
    });
    const advanced = { ...CONFIG, applied: { "run.n_replicates": 5 } };
    expect(toolLine(en, "configure_simulation", advanced, true).detail).toBe("applied: run.n_replicates: 5; approx_r0: 12; config: disease: measles, disease_type: sir, country: KEN; warnings: r0 high");
    expect(toolLine(en, "configure_simulation", CONFIG, true).detail).not.toContain("[object Object]");
    // review of phase D: a field that is an object (a chosen reference, a fit) or a list (interventions) is written out
    const reference = { ...CONFIG, applied: { use_reference: { parameter: "r0", index: 2, value: 15, title: "A review" } } };
    expect(toolLine(en, "configure_simulation", reference, true).detail).toContain("applied: use_reference: parameter r0, index 2, value 15");
    const nested = { ...CONFIG, applied: { fit: { target: "attack_rate", value: 0.3 }, interventions: [{ type: "seasonality", scale: 0.2 }, { type: "vaccine" }] } };
    const line = toolLine(en, "configure_simulation", nested, true).detail;
    expect(line).toContain("fit: target attack_rate, value 0.3");
    expect(line).toContain("interventions: 2 items");
    for (const payload of [reference, nested]) expect(toolLine(en, "configure_simulation", payload, true).detail).not.toContain("[object Object]");
  });

  it("cuts a long line as Python does (157 characters and an ellipsis) and marks an error", () => {
    const line = toolLine(en, "lookup_disease", { kind: "tool_error", message: "x".repeat(300) }, false);
    expect(line.warn).toBe(true);
    expect(line.detail).toHaveLength(158);
    expect(line.detail.endsWith("…")).toBe(true);
    expect(toolLine(en, "run_simulation", undefined, true)).toEqual({ icon: "▶️", name: "Simulation", detail: "", warn: false });
  });
});

describe("tool lines in every language", () => {
  it.each(LOCALES)("in %s, name a tool from the catalogue, keep its icon apart, and keep the technical detail as it is", (locale) => {
    const t = catalogueFor(locale);
    const line = toolLine(t, "configure_simulation", CONFIG, true);
    expect(line).toEqual({ ...toolLine(en, "configure_simulation", CONFIG, true), name: t.activity.tools.configure_simulation });
    expect(toolName(t, "web_search")).toEqual({ icon: "🔎", name: t.activity.tools.web_search });
    if (locale !== "en") expect(t.activity.tools.configure_simulation).not.toBe(en.activity.tools.configure_simulation);
  });

  it.each(LOCALES)("in %s, show a held run's note whole as a step's detail, within the 160 characters a detail keeps", (locale) => {
    // the held run's failure is its note alone (lib/tools/runSimulation.ts): "message: " and the note must not be cut
    const note = catalogueFor(locale).notes.heldForChoice;
    const detail = toolDetail({ kind: "tool_error", message: note, ...(locale === "en" ? {} : { language: locale }) });
    expect(detail).toBe(`message: ${note}`);
    expect(detail.length).toBeLessThanOrEqual(160);
  });

  it.each(LOCALES)("in %s, name a tool the catalogue has no word for by its own name, in a line and as a status", (locale) => {
    const t = catalogueFor(locale);
    for (const name of ["something_new", "constructor", "toString"]) {
      expect(toolName(t, name)).toEqual({ icon: "🔧", name });
      expect(toolLine(t, name, { kind: "tool_error", message: "x" }, false)).toMatchObject({ icon: "🔧", name, warn: true });
      expect(statusText(t, { tool: name })).toBe(t.activity.status.unknownTool(name));
    }
  });

  it.each(LOCALES)("in %s, show the line with the tool's name, and the detail marked as English outside English", (locale) => {
    const t = catalogueFor(locale);
    const html = renderIn(locale, createElement(ToolLine, { name: "configure_simulation", payload: CONFIG, ok: true }));
    expect(html).toContain(`<strong class="font-semibold">⚙️ ${t.activity.tools.configure_simulation}</strong>`);
    const detail = toolLine(t, "configure_simulation", CONFIG, true).detail;
    expect(html).toContain(locale === "en" ? ` — ${detail}</p>` : ` — <span lang="en">${detail}</span></p>`);
    const unknown = renderIn(locale, createElement(ToolLine, { name: "something_new", payload: { kind: "tool_error", message: "boom" }, ok: false }));
    expect(unknown).toContain('<strong class="font-semibold">🔧 something_new</strong>');
    expect(unknown).toContain("text-warn-ink");
    expect(unknown).not.toContain("undefined");
  });
});
