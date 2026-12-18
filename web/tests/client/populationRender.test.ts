import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { DataSection } from "@/components/panel/DataSection";
import { ScenarioSection } from "@/components/panel/ScenarioSection";
import { populationText } from "@/lib/client/format";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";
import type { ConfigPayload } from "@/lib/tools/types";
import { englishOf, englishShown, renderIn, withoutKeptText } from "../helpers/i18n";

const CONFIG: ConfigPayload = {
  kind: "config", applied: {}, approx_r0: 12, warnings: [], new_scenario: false,
  config: { disease: "measles", disease_type: "sir", country: "KEN", n_agents: 10000, sim_dur_years: 1, dur_inf: 8, dur_exp: null, interventions: [] },
};
const AREA = { value: 2_000_000, place: "Example County, Kenya", origin: "you set it", url: null, national: false };

describe("the panel shows the population (round-1 spec 1)", () => {
  it("Scenario section has a Population row after Country", () => {
    const html = renderToStaticMarkup(createElement(ScenarioSection, { config: CONFIG, disease: null, population: AREA }));
    expect(html).toContain("2,000,000, Example County, Kenya (you set it)");
    expect(html.indexOf("Country")).toBeLessThan(html.indexOf("Population"));
    expect(renderToStaticMarkup(createElement(ScenarioSection, { config: CONFIG, disease: null, population: null }))).not.toContain("Population");
  });

  it("Data section says what stays national for an area", () => {
    const html = renderToStaticMarkup(createElement(DataSection, { data: [], disease: null, population: AREA, countryIso3: "KEN" }));
    expect(html).toContain("Ages, contact patterns and vaccination coverage are Kenya&#x27;s national figures.");
  });
});

const OTHERS = ["es", "fr", "zh"] as const;

describe("the Scenario section in every language (multi-language stage 2)", () => {
  const WARNED: ConfigPayload = { ...CONFIG, warnings: ["The infectious period is long for measles."], config: { ...CONFIG.config, interventions: ["vaccine", "contact_reduction", "something_new"], compartmental: true } };
  const COUNTRY = { value: 55_100_000, place: "the country", origin: "the country's total", url: null, national: true };

  it.each(OTHERS)("in %s, writes its rows and EpiChat's own words of the population in the language, EpiChat's names of its sources among them", (locale) => {
    const t = catalogueFor(locale);
    const english = englishOf(locale, { parameters: en.parameters, quantities: en.quantities });
    const area = renderIn(locale, createElement(ScenarioSection, { config: WARNED, disease: null, population: AREA }));
    for (const id of ["disease", "model", "country", "population", "duration", "interventions"] as const) expect(area).toContain(`>${t.parameters.scenario[id]}</dt>`);
    // the area as the tools wrote it, in its country named in the language
    expect(area).toContain(t.quantities.population.inBrackets(2_000_000, t.quantities.population.areaIn("Example County", t.names.countries.KEN), t.parameters.populationView.user));
    expect(area).toContain(t.quantities.names([t.parameters.interventionTypes.vaccine, t.parameters.interventionTypes.contact_reduction, "something_new"]));
    expect(englishShown(withoutKeptText(area), english), area).toEqual([]);
    const country = renderIn(locale, createElement(ScenarioSection, { config: CONFIG, disease: null, population: COUNTRY }));
    expect(country).toContain(t.quantities.population.inBrackets(55_100_000, t.parameters.populationView.country, t.parameters.populationView.countryTotal));
    expect(country).toContain(`>${t.parameters.values.none}</dd>`);
    // a source EpiChat names (lib/client/format.ts sourceOfCitation) is named as the Data section names it, in the language
    // (populationText: a name with brackets of its own follows "; source:")
    const sourced = renderIn(locale, createElement(ScenarioSection, { config: CONFIG, disease: null, population: { ...COUNTRY, place: "Kenya", origin: "UN World Population Prospects" } }));
    expect(sourced).toContain(populationText(t, 55_100_000, t.names.countries.KEN, t.data.sources.un_wpp));
    expect(sourced).not.toContain("UN World Population Prospects");
    for (const source of ["wb_data360", "cdc_nis"] as const) {
      const named = renderIn(locale, createElement(ScenarioSection, { config: CONFIG, disease: null, population: { ...COUNTRY, place: "Kenya", origin: en.data.sources[source] } }));
      expect(named).toContain(populationText(t, 55_100_000, t.names.countries.KEN, t.data.sources[source]));
      expect(named).not.toContain(en.data.sources[source]);
    }
    // a source's own title stays as stored
    const titled = renderIn(locale, createElement(ScenarioSection, { config: CONFIG, disease: null, population: { ...AREA, origin: "Kenya National Bureau of Statistics" } }));
    expect(titled).toContain(t.quantities.population.inBrackets(2_000_000, t.quantities.population.areaIn("Example County", t.names.countries.KEN), "Kenya National Bureau of Statistics"));
    expect(renderIn(locale, createElement(ScenarioSection, { config: CONFIG, disease: null, population: { ...COUNTRY, place: "Kenya", origin: "Source" } }))).toContain(t.quantities.population.inBrackets(55_100_000, t.names.countries.KEN, t.parameters.populationView.source));
    expect(renderIn(locale, createElement(ScenarioSection, { config: null, disease: null }))).toContain(t.parameters.scenarioEmpty);
  });

  it.each(OTHERS)("in %s, keeps a configuration's warnings stored in English (before stage 3, with no language) in English and says so; tests/tools/notesInLanguages.test.ts has those stored in the page's language", (locale) => {
    const html = renderIn(locale, createElement(ScenarioSection, { config: WARNED, disease: null, population: null }));
    expect(html).toMatch(/<ul lang="en"[^>]*><li>The infectious period is long for measles\.<\/li><\/ul>/);
  });

  it("writes the English page as before", () => {
    const html = renderIn("en", createElement(ScenarioSection, { config: WARNED, disease: null, population: AREA }));
    expect(html).toContain("<dd class=\"font-medium\">vaccine, contact_reduction, something_new</dd>");
    expect(html).toContain("<ul class=");
    expect(html).not.toContain("lang=");
  });
});
