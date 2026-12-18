import { describe, expect, it } from "vitest";

import { chipsFor, draftsOf, type ChipSource } from "@/lib/client/drafts";
import { detectDisease } from "@/lib/disease/db";
import { STAGES } from "@/lib/enums";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";

const OTHERS = ["es", "fr", "zh"] as const;

describe("stage drafts", () => {
  it("labels and hints every stage, with three drafts everywhere except while running", () => {
    const { stages: STAGE_LABELS, stageHints: STAGE_HINTS } = en.chat;
    expect(STAGES.map((s) => STAGE_LABELS[s])).toEqual(["Understand", "Configure", "Ground in data", "Run", "Interpret", "Report"]);
    for (const stage of STAGES) expect(STAGE_HINTS[stage].length).toBeGreaterThan(20);
    for (const locale of ["en", ...OTHERS] as const) {
      const drafts = draftsOf(catalogueFor(locale));
      expect(Object.keys(drafts)).toEqual([...STAGES]);
      expect(drafts.run).toEqual([]);
      for (const stage of STAGES.filter((s) => s !== "run")) {
        expect(drafts[stage]).toHaveLength(3);
        for (const draft of drafts[stage]) expect(draft.length, draft).toBeLessThanOrEqual(80);
      }
    }
    expect(draftsOf(en).understand[0]).toBe("Model a measles outbreak in Kenya");
    expect(draftsOf(en).interpret).toContain("Create a report");
    expect(draftsOf(en).report).toContain("Start a new scenario");
    expect(STAGE_HINTS.report).toBe("The report is ready. Download it from the Dashboard's Report section, or ask for changes.");
    expect(STAGE_HINTS.run).toBe("The simulation is running. This usually takes one to two minutes.");
  });

  it("prefers the model's suggestions and falls back to the stage's drafts in the page's language", () => {
    expect(chipsFor(en, "configure", ["Fetch the data"])).toEqual({ items: ["Fetch the data"], source: "model" });
    expect(chipsFor(en, "configure", [])).toEqual({ items: draftsOf(en).configure, source: "draft" });
    expect(chipsFor(en, "run", [])).toEqual({ items: [], source: "draft" });
    for (const locale of OTHERS) {
      const t = catalogueFor(locale);
      expect(chipsFor(t, "configure", [])).toEqual({ items: draftsOf(t).configure, source: "draft" });
      // the assistant's words are its own, in whatever language it wrote them
      expect(chipsFor(t, "configure", ["Fetch the data"])).toEqual({ items: ["Fetch the data"], source: "model" });
      for (const stage of STAGES.filter((s) => s !== "run")) for (const [index, draft] of draftsOf(t)[stage].entries()) expect(draft).not.toBe(draftsOf(en)[stage][index]);
    }
    const intro: ChipSource = "intro";
    expect(intro).toBe("intro");
  });

  it.each(OTHERS)("in %s, names the examples' diseases and countries as the page does, and the assistant finds the disease in each", (locale) => {
    const t = catalogueFor(locale);
    const [measles, influenza, dengue] = draftsOf(t).understand;
    const n = t.names;
    expect(measles).toContain(n.diseasesInText.measles);
    expect(measles).toContain(n.countries.KEN);
    expect(influenza).toContain(n.diseasesInText.influenza);
    expect(influenza).toContain(n.countries.BRA);
    expect(dengue).toContain(n.diseasesInText.dengue);
    expect([measles, influenza, dengue].map((draft) => detectDisease(draft, locale))).toEqual(["measles", "influenza", "dengue"]);
  });
});
