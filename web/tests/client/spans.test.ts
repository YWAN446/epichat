import { describe, expect, it } from "vitest";
import { interventionSpans } from "@/lib/client/spans";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";
import { validateParams, type SimParams } from "@/lib/sim/params";
import { englishOf, englishShown } from "../helpers/i18n";

/** Visualization round, 2026-12-08. */
const v2 = (interventions: unknown[] = []): SimParams => {
  const r = validateParams({ schema_version: 2, disease: { model: "sir" }, demographics: { use_demographics: true }, network: { network_type: "hybrid" }, interventions, run: { sim_dur_years: 0.5 } });
  if (!r.ok) throw new Error(r.error);
  return r.params;
};
const closure = { type: "contact_reduction", scale: 0.5, start_day: 1, end_day: 3 };
/** Every kind of measure that is shaded, with a layer, a window, a single day, and one that runs to the end. */
const EVERY = v2([
  { ...closure, layer: "school" },
  { type: "transmission_reduction", scale: 0.2, start_day: 100 },
  { type: "vaccine", coverage: 0.5, start_day: 20, end_day: 60 },
  { type: "behavior_response", scale: 0.5, start_day: 30, end_day: 90 },
  { type: "vaccine", coverage: 0.9, at_age_months: 9, start_day: 30, end_day: 90 },
  { type: "treatment", coverage: 0.8, start_day: 5, end_day: 5 },
  { type: "testing", coverage: 0.2, start_day: 10, end_day: 40 },
  { type: "isolation", coverage: 0.4, start_day: 50, end_day: 182 },
]);
/** A layer the catalogue has no word for, as stored parameters of another version could hold. */
const UNKNOWN_LAYER = { interventions: [{ ...EVERY.interventions[0], layer: "market" }] } as unknown as SimParams;
/** Words a language writes as English does, where they are a part of an entry of the area: each with why. */
const SAME_WORDS: Partial<Record<"es" | "fr" | "zh", string[]>> = {
  fr: ["contacts"], // "réduction des contacts": the French word, which English writes in "School contacts reduced by…"
};

describe("the measures of a run as spans", () => {
  it("gives a span to each measure with a window, and none to those that act all along", () => {
    const spans = interventionSpans(en, v2([closure, { type: "transmission_reduction", scale: 0.2, start_day: 100 }, { type: "seasonality", scale: 0.3 }, { type: "behavior_response", scale: 0.5 },
      { type: "vaccine", coverage: 0.5, start_day: 20, end_day: 60 }, { type: "contact_reduction", layer: "all", scale: 0.2, start_day: 400 }]), 182);
    expect(spans).toEqual([
      { start: 1, end: 3, label: "contact reduction, days 1 to 3" },
      { start: 100, end: 182, label: "transmission reduction, days 100 to 182 (to the end)" },
      { start: 20, end: 60, label: "vaccination, days 20 to 60" },
    ]);
    expect(interventionSpans(en, null, 100)).toEqual([]);
    expect(interventionSpans(en, { disease: {} } as never, 100)).toEqual([]);                    // stored parameters of an older shape
    // review: a behaviour response or routine vaccination is shaded only when it was given a window
    expect(interventionSpans(en, v2([{ type: "behavior_response", scale: 0.5, start_day: 30, end_day: 90 }, { type: "vaccine", kind: "routine", coverage: 0.9 }]), 182).map((s) => s.label)).toEqual(["behaviour response, days 30 to 90"]);
  });

  it("names in English a layer, a routine vaccination, a single day and a measure that ends on the last day, as before", () => {
    expect(interventionSpans(en, EVERY, 182).map((span) => span.label)).toEqual([
      "contact reduction (school), days 1 to 3",
      "transmission reduction, days 100 to 182 (to the end)",
      "vaccination, days 20 to 60",
      "behaviour response, days 30 to 90",
      "routine vaccination, days 30 to 90",
      "treatment, day 5",
      "testing, days 10 to 40",
      "isolation, days 50 to 182 (to the end)",
    ]);
    expect(interventionSpans(en, UNKNOWN_LAYER, 182).map((span) => span.label)).toEqual(["contact reduction (market), days 1 to 3"]);
  });

  it.each<["es" | "fr" | "zh", string[], string]>([
    ["es", [
      "reducción de contactos (escuela), días 1 a 3",
      "reducción de la transmisión, días 100 a 182 (hasta el final)",
      "vacunación, días 20 a 60",
      "respuesta conductual, días 30 a 90",
      "vacunación de rutina, días 30 a 90",
      "tratamiento, día 5",
      "pruebas, días 10 a 40",
      "aislamiento, días 50 a 182 (hasta el final)",
    ], "reducción de contactos (market), días 1 a 3"],
    ["fr", [
      "réduction des contacts (école), jours 1 à 3",
      "réduction de la transmission, jours 100 à 182 (jusqu'à la fin)",
      "vaccination, jours 20 à 60",
      "réponse comportementale, jours 30 à 90",
      "vaccination systématique, jours 30 à 90",
      "traitement, jour 5",
      "dépistage, jours 10 à 40",
      "isolement, jours 50 à 182 (jusqu'à la fin)",
    ], "réduction des contacts (market), jours 1 à 3"],
    ["zh", [
      "减少接触（学校），第 1 天至第 3 天",
      "减少传播，第 100 天至第 182 天（直至结束）",
      "疫苗接种，第 20 天至第 60 天",
      "行为反应，第 30 天至第 90 天",
      "常规接种，第 30 天至第 90 天",
      "治疗，第 5 天",
      "检测，第 10 天至第 40 天",
      "隔离，第 50 天至第 182 天（直至结束）",
    ], "减少接触（market），第 1 天至第 3 天"],
  ])("are named in %s, the days bare as in English, a layer it has no word for by its own name", (locale, labels, unknown) => {
    const t = catalogueFor(locale);
    const spans = interventionSpans(t, EVERY, 182);
    expect(spans.map((span) => span.label)).toEqual(labels);
    expect(spans.map(({ start, end }) => [start, end])).toEqual(interventionSpans(en, EVERY, 182).map(({ start, end }) => [start, end]));
    expect(interventionSpans(t, UNKNOWN_LAYER, 182).map((span) => span.label)).toEqual([unknown]);
    const english = englishOf(locale, { interventions: en.interventions }).filter((words) => !SAME_WORDS[locale]?.includes(words));
    for (const span of spans) {
      expect(englishShown(span.label, english), span.label).toEqual([]);
      expect(span.label).not.toMatch(/undefined|NaN|null|None|\[object/);
    }
  });
});
