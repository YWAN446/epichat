import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { TextsContext } from "@/components/i18n/TextsContext";
import { ParametersSection } from "@/components/panel/ParametersSection";
import { parameterGroups } from "@/lib/client/parameters";
import { UNITS_TITLE, US_STATES_TITLE } from "@/lib/data/adminUnits";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";
import type { Locale } from "@/lib/i18n/locales";
import { duplicateKeys, treeOf } from "../helpers/elements";
import { elementById, englishOf, englishShown, renderIn, sameAsEnglish, withoutKeptText } from "../helpers/i18n";
import { screens } from "../helpers/screens";
import { params } from "../tools/helpers";

const render = (props: Parameters<typeof ParametersSection>[0]) => renderToStaticMarkup(createElement(ParametersSection, props));

describe("the Parameters section as it renders (follow-up spec 8)", () => {
  it("groups the rows, tags them and keeps the rest behind Show all", () => {
    const p = params({ schema_version: 2, disease: { rel_sus_cv: 1 }, network: { network_type: "hybrid" }, interventions: [{ type: "seasonality", scale: 0.3 }] });
    const html = render({ params: p, sources: { "disease.rel_sus_cv": "illustrative", "run.n_agents": "default", "network.network_type": "user" }, configured: true });
    for (const heading of ["Disease", "Contact network", "Demographics", "Interventions", "Run"]) expect(html).toContain(`>${heading}</h4>`);
    expect(html.indexOf(">Disease</h4>")).toBeLessThan(html.indexOf(">Contact network</h4>"));
    expect(html.indexOf(">Interventions</h4>")).toBeLessThan(html.indexOf(">Run</h4>"));
    expect(html).toContain("Variation in susceptibility");
    for (const tag of ["assumption", "default", "set in chat"]) expect(html).toContain(`<span class="sr-only">source: </span>${tag}</span>`);
    expect(render({ params: p, sources: { "disease.rel_sus_cv": "run" }, configured: true })).toContain(`<span class="sr-only">source: </span>set by the run</span>`);
    expect(html).toMatch(/Show all \(\d+\)/);
    expect(html).toContain("Seasonality: amplitude 0.3, shift 0");
    expect(html).toContain("<table");                                                      // the layers, a table inside Show all
    expect(html).toMatch(/<div class="col-span-2[^"]*"><table/);                           // on a line of its own: the value column is too narrow for it
    expect(html).toContain("Workplace");
    expect(html).not.toContain("Contacts per day</dt>");                                   // not a parameter of the hybrid network
  });

  it("keeps a row at its default behind Show all and shows it when it changes", () => {
    const hidden = render({ params: params({}), sources: null, configured: true });
    const shown = render({ params: params({ schema_version: 2, disease: { initial_immune_frac: 0.4 } }), sources: null, configured: true });
    const before = (html: string, label: string) => html.indexOf(`${label}</dt>`) < html.indexOf(' hidden=""');
    expect(hidden).toContain("Initially immune</dt>");
    expect(before(hidden, "Initially immune")).toBe(false);
    expect(before(shown, "Initially immune")).toBe(true);
  });

  it("renders without tags for a payload stored before them, and says so when nothing is set up", () => {
    const html = render({ params: params({}), sources: null, configured: true });
    expect(html).not.toContain("source: ");
    expect(html).toContain("R₀ (approx.)");
    expect(html).toContain("No interventions.");
    expect(render({ params: null, sources: null, configured: false })).toContain("The exact values a run will use appear here once a scenario is set up.");
    expect(render({ params: null, sources: null, configured: true })).toContain("were not recorded");
  });
});

describe("the Show all control (manual testing, 2026-12-09)", () => {
  it("sits under the whole list, the rest hidden above it, and says what it opens", () => {
    const html = render({ params: params({}), sources: null, configured: true });
    const disease = html.slice(html.indexOf(">Disease</h4>"), html.indexOf(">Contact network</h4>"));
    const rest = disease.indexOf(' hidden=""');
    const control = disease.indexOf("<button");
    expect(rest).toBeGreaterThan(0);
    expect(disease.indexOf("R₀ (approx.)</dt>")).toBeLessThan(rest);                       // the rows always shown come first
    expect(disease.indexOf("Initially immune</dt>")).toBeGreaterThan(rest);                // then the rest, in the page but hidden
    expect(disease.indexOf("Initially immune</dt>")).toBeLessThan(control);                // and the control after every row
    expect(disease).toMatch(/<button type="button" aria-expanded="false" aria-controls="[^"]+"[^>]*>Show all \(\d+\)<span class="sr-only"> disease parameters<\/span><\/button>/);
    const id = /aria-controls="([^"]+)"/.exec(disease)![1];
    expect(disease).toContain(`<div id="${id}" hidden="" tabindex="-1"`);                   // focus goes to the rows the control reveals
    expect(html).not.toContain("<details");
    expect(html).not.toContain("Show fewer");                                              // the label once opened
  });
});

describe("a value with two sources shows both (review of phase C)", () => {
  it("renders one tag per source", () => {
    const p = params({ schema_version: 2, disease: { dur_inf: { mean_days: 8, dist: "gamma", sd_days: 2.4 } } });
    const html = render({ params: p, sources: { "disease.dur_inf.mean_days": "database", "disease.dur_inf.dist": "illustrative", "disease.dur_inf.sd_days": "illustrative" }, configured: true });
    const row = html.slice(html.indexOf("Infectious period</dt>"), html.indexOf("</dd>", html.indexOf("Infectious period</dt>")));
    expect(row).toContain("</span>database</span>");
    expect(row).toContain("</span>assumption</span>");
  });
});

describe("a chosen reference as it renders (follow-up spec 9.4)", () => {
  it("shows the tag and the reference's title under the value", () => {
    const p = params({ schema_version: 2, disease: { dur_inf: { mean_days: 8 } } });
    const html = render({ params: p, sources: { "disease.dur_inf.mean_days": "reference" }, references: { "disease.dur_inf.mean_days": "Clinical Overview of Measles (2026)" }, configured: true });
    const row = html.slice(html.indexOf("Infectious period</dt>"), html.indexOf("</dd>", html.indexOf("Infectious period</dt>")));
    expect(row).toContain("</span>reference</span>");
    expect(row).toContain("Clinical Overview of Measles (2026)");
    expect(render({ params: p, sources: { "disease.dur_inf.mean_days": "reference" }, configured: true })).not.toContain("Clinical Overview");
  });
});

const OTHERS = ["es", "fr", "zh"] as const;
const AREAS = { parameters: en.parameters, quantities: en.quantities, interventions: en.interventions };
/** The test's own data, the same on every page: each with why. */
const SAMPLES: Record<string, string> = {
  Measles: "the disease's name, from the database (stage 3 translates the names)",
  "COVID-19": "the disease's name, from the database",
  Kenya: "the country's name, English for now (stage 3)",
  SIR: "the model's name, its compartments' letters",
  SEIRS: "the model's name, its compartments' letters",
  SEIAR: "the model's name, its compartments' letters",
  "Clinical Overview of Measles (2026)": "a reference's title, as published",
  "UN WPP": "a data source's name, as it calls itself",
  "Prem 2021, Kenya": "a published contact matrix, named as cited",
  "Prem 2021, United States of America": "a published contact matrix, named as cited",
  Italy: "the country's name, English for now (stage 3)",
  "United States of America": "the country's name, English for now (stage 3)",
  [`5,143,866, Nairobi, Kenya (${UNITS_TITLE})`]: "a number, a place and its source's title in brackets, written as English writes them (quantities.population.inBrackets)",
  [`11,029,227, Georgia, United States of America (${US_STATES_TITLE})`]: "the same, for a state",
  "10,000,000, Lombardy, Italy (ISTAT, 2024)": "the same, for a region whose number the person gave with its source",
  Covid19: "the disease's name as the screens' data gives it, for a disease the database does not name",
  "A serosurvey of measles in Nairobi (2022) (2022)": "a chosen reference's title, as the screens' data gives it, and its year",
};
/** Words a language writes as English does, where they are a part of an entry of the areas: each with why. */
const SAME_WORDS: Partial<Record<(typeof OTHERS)[number], string[]>> = {
  es: ["gamma"], // "distribución gamma": the distribution's name, which English writes alone (quantities.distributions.gamma)
  fr: [
    "contacts", // "Contacts par jour": the French word, which English writes in "Market contacts" (interventions.otherContacts)
    "gamma", // "loi gamma": the distribution's name, which English writes alone (quantities.distributions.gamma)
  ],
};
/** The English of the areas a page in `locale` must not show. */
const englishOfAreas = (locale: (typeof OTHERS)[number]) => englishOf(locale, AREAS).filter((words) => !SAME_WORDS[locale]?.includes(words));
/**
 * A source's own title, which stays as it is (the controller's ruling, 2026-12-16): the population's source in the
 * Scenario section, as the place data names itself and the report cites it.
 */
const withoutSourceTitles = (html: string) => [UNITS_TITLE, US_STATES_TITLE].reduce((text, title) => text.replaceAll(title.replaceAll("'", "&#x27;"), ""), html);
const grids = (html: string) => [...html.matchAll(/<table[\s\S]*?<\/table>/g)].map((match) => match[0]);

describe("the Parameters section in every language (multi-language stage 2)", () => {
  const p = params({
    schema_version: 2, disease: { model: "seir", dur_exp: { mean_days: 5 }, dur_inf: { mean_days: 8, dist: "gamma", sd_days: 2.4 }, rel_sus_cv: 1 },
    network: { network_type: "hybrid", school_contacts: 30 }, demographics: { use_demographics: true, birth_rate: 28.1, death_rate: 7.9, country: "KEN" },
    interventions: [{ type: "seasonality", scale: 0.3 }], run: { fit: { target: "attack_rate", value: 0.3 } },
  });
  const aged = params({ schema_version: 2, network: { network_type: "age_structured", contacts_source: "prem_2021:KEN" } });
  const sources = { "disease.rel_sus_cv": "illustrative", "run.n_agents": "default", "network.network_type": "user", "disease.beta": "run", "disease.dur_inf.mean_days": "reference", "demographics.birth_rate": "fetch", "demographics.death_rate": "fetch", "demographics.use_demographics": "fetch", "disease.dur_inf.sd_days": "database" };
  const references = { "disease.dur_inf.mean_days": "Clinical Overview of Measles (2026)" };
  const props = (over: Partial<Parameters<typeof ParametersSection>[0]> = {}) => ({ params: p, sources, references, configured: true, ...over });
  const renders = (locale: (typeof OTHERS)[number] | "en") => [
    renderIn(locale, createElement(ParametersSection, props())),
    renderIn(locale, createElement(ParametersSection, props({ params: aged, sources: null, references: null }))),
    renderIn(locale, createElement(ParametersSection, props({ params: null, configured: false }))),
    renderIn(locale, createElement(ParametersSection, props({ params: null, configured: true }))),
  ];

  it.each(OTHERS)("in %s, shows no English of its areas and no text in the very words of the English page", (locale) => {
    const english = englishOfAreas(locale);
    const ours = renders(locale);
    renders("en").forEach((page, index) => {
      expect(englishShown(withoutKeptText(ours[index]), english), ours[index]).toEqual([]);
      expect(sameAsEnglish(locale, page, ours[index], SAMPLES), ours[index]).toEqual([]);
    });
    const t = catalogueFor(locale);
    const read = (html: string) => html.replaceAll("&#x27;", "'");
    expect(read(ours[2])).toContain(t.parameters.empty);
    expect(read(ours[3])).toContain(t.parameters.notRecorded);
    expect(read(ours[0])).toContain(t.parameters.introWithTags);
    expect(read(ours[1])).toContain(t.parameters.intro);
  });

  it.each(OTHERS)("in %s, heads both grids in the language and keys their rows by id", (locale) => {
    const t = catalogueFor(locale);
    const [layers] = grids(renders(locale)[0]);
    for (const column of Object.values(t.parameters.layerColumns)) expect(layers).toContain(`>${column}</th>`);
    for (const layer of Object.values(t.parameters.layers)) expect(layers).toContain(`>${layer}</th>`);
    expect(layers).toContain(t.parameters.values.wholeHousehold);
    const [matrix] = grids(renders(locale)[1]);
    expect(matrix).toContain(`>${t.parameters.values.matrixCorner}</th>`);
    for (const group of Object.values(t.parameters.ageGroups)) expect(matrix.split(`>${group}</th>`)).toHaveLength(3);   // a column and a row each
  });

  it.each(OTHERS)("in %s, tags each value's source in the language, for the eye and for a screen reader", (locale) => {
    const t = catalogueFor(locale);
    const html = renders(locale)[0];
    for (const tag of ["assumption", "default", "chat", "run", "reference", "fetched", "database"] as const) expect(html).toContain(`<span class="sr-only">${t.parameters.sourceOfTag}</span>${t.parameters.sourceTags[tag]}</span>`);
    const disease = html.slice(html.indexOf(`>${t.parameters.groups.disease.title}</h4>`), html.indexOf(`>${t.parameters.groups.network.title}</h4>`));
    const rows = parameterGroups(t, p)[0].rows.length;
    expect(disease).toContain(`>${t.parameters.showAll(rows)}<span class="sr-only"> ${t.parameters.groups.disease.about}</span></button>`);
    expect(renderIn(locale, createElement(ParametersSection, props({ params: params({}) })))).toContain(t.parameters.noInterventions);
  });

  it.each(["en", ...OTHERS] as const)("in %s, marks a chosen reference's title under its value as English, the title as it was published", (locale) => {
    const html = renders(locale)[0];
    expect(html).toContain(`<span${locale === "en" ? "" : ' lang="en"'} class="block text-xs font-normal text-ink-faint">Clinical Overview of Measles (2026)</span>`);
  });

  it("shows two rows that have the same label in a language, each once and each under a key of its own", () => {
    const stub = { ...en, parameters: { ...en.parameters, rows: { ...en.parameters.rows, model: "Same", agents: "Same", infectious_period: "Twice", exposed_period: "Twice" }, layers: { ...en.parameters.layers, school: "Same layer", work: "Same layer" } } };
    const inStub = (node: ReactNode) => createElement(TextsContext.Provider, { value: { locale: "en", texts: stub } }, node);
    const html = renderToStaticMarkup(inStub(createElement(ParametersSection, props())));
    expect(html.split(">Same</dt>")).toHaveLength(3);
    expect(html.split(">Twice</dt>")).toHaveLength(3);
    expect(html.split(">Same layer</th>")).toHaveLength(3);
    // a static render shows two elements under one key all the same (React only warns): the keys are read from the elements
    expect(duplicateKeys(treeOf(createElement(ParametersSection, props()), inStub))).toEqual([]);
    expect(duplicateKeys(treeOf([createElement("dt", { key: "Same" }), createElement("dt", { key: "Same" }), createElement("dt", { key: "Other" })]))).toEqual(["Same"]);
  });
});

describe("a run's parameters in every language (multi-language stage 2)", () => {
  it.each(OTHERS)("in %s, lists a run's parameters in the language, and says so of parameters stored in a form that no longer reads", async (locale) => {
    const t = catalogueFor(locale);
    const all = await screens();
    const effective = (name: string, lang: Locale) => {
      const html = renderIn(lang, all[name]);
      const at = html.indexOf(`>${catalogueFor(lang).parameters.effective}</summary>`);
      expect(at, name).toBeGreaterThan(0);
      return html.slice(at, html.indexOf("</details>", at));
    };
    const stale = effective("run-stored-2", locale);
    expect(stale).toContain(t.parameters.stale);
    expect(stale).not.toContain(en.parameters.stale);
    const listed = effective("run-1", locale);
    const english = englishOfAreas(locale);
    const ours = listed;
    expect(englishShown(ours, english), ours).toEqual([]);
    expect(ours).toContain(`>${t.parameters.runPopulation}</dt>`);
    for (const name of ["run-1", "run-2", "run-3", "run-library-1"].filter((key) => key in all)) {
      const ownHtml = effective(name, locale);
      expect(sameAsEnglish(locale, effective(name, "en"), ownHtml, SAMPLES), `${name}\n\n${ownHtml}`).toEqual([]);
    }
  });
});

describe("the Scenario and Parameters sections of the whole Dashboard in every language (multi-language stage 2)", () => {
  it.each(OTHERS)("in %s, show no English of their areas, and no text in the very words of the English page", async (locale) => {
    const all = await screens();
    const english = englishOfAreas(locale);
    for (const name of ["details-panel", "details-panel-stored", "details-panel-state", "details-panel-library", "details-panel-library-model"]) {
      for (const id of ["panel-scenario", "panel-parameters"]) {
        const ours = elementById(renderIn(locale, all[name]), id);
        const theirs = elementById(renderIn("en", all[name]), id);
        expect(ours, `${name}: ${id}`).not.toBe("");
        expect(englishShown(withoutSourceTitles(withoutKeptText(ours)), english), `${name}: ${id}\n\n${ours}`).toEqual([]);
        expect(sameAsEnglish(locale, theirs, ours, SAMPLES), `${name}: ${id}\n\n${ours}`).toEqual([]);
      }
    }
  });
});
