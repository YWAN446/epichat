import { createElement } from "react";
import { describe, expect, it } from "vitest";

import { DataSection } from "@/components/panel/DataSection";
import { describeField } from "@/lib/client/format";
import { referenceButtonLabel } from "@/lib/client/references";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";
import type { Locale } from "@/lib/i18n/locales";
import { lookupDisease } from "@/lib/tools/lookupDisease";
import type { ChosenSource, DataPayload, DiseasePayload } from "@/lib/tools/types";
import { elementById, englishOf, englishShown, renderIn, sameAsEnglish, withoutKeptText } from "../helpers/i18n";
import { screens } from "../helpers/screens";
import { makeDeps } from "../tools/helpers";

const OTHERS = ["es", "fr", "zh"] as const;
type Other = (typeof OTHERS)[number];
const AREAS = { data: en.data, quantities: en.quantities, parameters: en.parameters, interventions: en.interventions };
/** Words a language writes as English does, where they are a part of an entry of the areas: each with why. */
const SAME_WORDS: Partial<Record<Other, string[]>> = {
  // "contacts par jour": the French word, which English writes in "Market contacts" (interventions.otherContacts); "11 sources":
  // the French word, the glossary's, which English writes after the count (data.references.count)
  fr: ["contacts", "sources"],
};
const englishOfAreas = (locale: Other) => englishOf(locale, AREAS).filter((words) => !SAME_WORDS[locale]?.includes(words));
/** The test's own data, the same on every page: each with why. */
const SAMPLES: Record<string, string> = {
  Kenya: "the country's name, English for now (stage 3)",
  "· Kenya": "the country's name after its source, English for now (stage 3)",
  "· United States of America": "the same, for another country",
  "Prem 2021, Kenya": "a published contact matrix, named as cited",
  "Prem 2021, United States of America": "the same, for another country",
  "pubmed.ncbi.nlm.nih.gov": "the address of a source, a link",
};
/** A note fetch_demographics stores in English (lib/tools/fetchDemographics.ts): every page shows it so. */
const NOTE = "No contact matrix exists for this place, so the contacts by age are back to the illustrative default (they were KEN's), with the place's own ages.";

/** Every kind of field a fetch can apply, in the three fetches of a scenario, with a warning and citations. */
const DATA: DataPayload[] = [
  {
    kind: "data", source: "un_wpp", iso3: "KEN",
    applied: {
      birth_rate: 28.1, death_rate: 7.9, total_population: 55_100_586, age_structure_pct: { "0-17": 42.13, "18-64": 53.4, "65+": 4.47 }, network_type: "age_structured",
      beta_recalibrated_to_hold_r0: 14.9, household_size: 3.9, contact_matrix: "prem_2021:KEN", age_source: "un_wpp", hiv_prevalence: 4.2,
    },
    citations: ["UN WPP 2024 https://population.un.org/wpp/", "Prem et al. 2021"],
    warnings: ["The contact matrix is Kenya's."],
  },
  {
    kind: "data", source: "wb_data360", iso3: "KEN",
    applied: { treatment_capacity: 1.4, applied_treatment_capacity: 14, uhc_coverage: 56, tb_incidence: 233, malaria_incidence: 80.2, diabetes_prevalence: 4.5, hepb_prevalence: 6.1 },
    citations: ["https://data360.worldbank.org/"],
  },
  {
    kind: "data", source: "unicef", iso3: "KEN",
    applied: { mcv1_coverage: 89, mcv2_coverage: 52, applied_vaccine_coverage: 0.89, applied_vaccine_efficacy: 0.97, applied_to_ages_under: 5, behavior_response_min_factor: 0.53 },
    citations: ["WHO/UNICEF estimates of national immunization coverage, KEN, 2024"],
  },
  {
    kind: "data", source: "un_wpp", iso3: "USA",
    applied: {
      age_structure_pct: { "0-17": 22.1, "18-64": 60.2, "65+": 17.7 }, age_source: "us_census_state", household_size_kept: 2.5, contact_matrix_note: NOTE,
      r0_unreachable_on_new_network: 14.9, area_cleared: true, vaccine_efficacy_not_applied: 0.97, pab_coverage: 85,
    },
    citations: ["https://www.census.gov/"],
  },
];
const CHOSEN: ChosenSource[] = [
  { field: "ref:infectious_days", value: 8, citation: "Clinical Overview of Measles (2026). https://www.cdc.gov/measles/hcp/clinical-overview/" },
  { field: "web:r0", value: 15, citation: "A review of r0 (2021). https://example.org/r0" },
];

const measles = async () => (await lookupDisease({ disease_name: "measles" }, makeDeps())).payload as DiseasePayload;
const renders = async (locale: Locale) => {
  const disease = await measles();
  return [
    renderIn(locale, createElement(DataSection, { data: DATA, disease, chosen: CHOSEN, onUseReference: () => {} })),
    renderIn(locale, createElement(DataSection, { data: [], disease: null })),
    renderIn(locale, createElement(DataSection, { data: [], disease: null, chosen: CHOSEN })),
    renderIn(locale, createElement(DataSection, { data: DATA, disease, references: false })),
  ];
};

describe("the Data section in every language (multi-language stage 2)", () => {
  it.each(OTHERS)("in %s, shows no English of its areas and no text in the very words of the English page", async (locale) => {
    const english = englishOfAreas(locale);
    const ours = await renders(locale);
    (await renders("en")).forEach((page, index) => {
      expect(englishShown(withoutKeptText(ours[index]), english), ours[index]).toEqual([]);
      expect(sameAsEnglish(locale, page, ours[index], SAMPLES), ours[index]).toEqual([]);
    });
  });

  it.each(OTHERS)("in %s, says what is empty, names each source and field, and heads the literature in the language", async (locale) => {
    const t = catalogueFor(locale);
    const [full, empty, onlyChosen] = (await renders(locale)).map((html) => html.replaceAll("&#x27;", "'"));
    expect(empty).toContain(t.data.empty);
    expect(onlyChosen).toContain(t.data.nothingFetched);
    expect(onlyChosen).toContain(`>${t.data.chosen}</p>`);
    for (const source of ["un_wpp", "wb_data360", "unicef"] as const) expect(full).toContain(`${t.data.sources[source]} <span`);
    for (const entry of DATA) {
      for (const [key, value] of Object.entries(entry.applied)) {
        const field = describeField(t, key, value);
        expect(full).toContain(`<dt class="text-ink-faint">${field.label}</dt><dd${field.english ? ' lang="en"' : ""} class="font-mono">${field.value}</dd>`);
      }
    }
    const disease = await measles();
    expect(full).toContain(`>${t.data.literature.heading(disease.display_name)}</h4>`);
    for (const column of Object.values(t.data.literature.columns)) expect(full).toContain(`>${column}</th>`);
    const [name, p] = Object.entries(disease.parameters).find(([, summary]) => summary.n_estimates > 1)!;
    expect(full).toContain(`aria-controls="refs-${name}"`);
    expect(full).toContain(`>${referenceButtonLabel(t, p)}</button>`);
    const statuses = new Set(Object.values(disease.parameters).map((summary) => summary.status).filter((status) => status !== "ok"));
    for (const status of statuses) expect(full).toContain(t.data.literature.status[status as keyof typeof t.data.literature.status]);
  });

  it.each(OTHERS)("in %s, keeps the citations and a tool's warnings in English, and says so", async (locale) => {
    const [full] = await renders(locale);
    expect(full).toContain('<p lang="en" class="mt-1 text-xs text-warn-ink">The contact matrix is Kenya&#x27;s.</p>');
    expect(full.match(/<ul lang="en" class="mt-1 text-xs text-ink-soft">/g)).toHaveLength(DATA.length);
    expect(full.match(/<p lang="en" class="text-ink-soft">/g)).toHaveLength(CHOSEN.length);
  });

  it.each(OTHERS)("in %s, keeps a tool's note in English and says so; names the fields the tools added, and the US census ages, in the language", async (locale) => {
    const t = catalogueFor(locale);
    const [full] = (await renders(locale)).map((html) => html.replaceAll("&#x27;", "'"));
    expect(full).toContain(`<dt class="text-ink-faint">${t.data.fields.contact_matrix_note}</dt><dd lang="en" class="font-mono">${NOTE}</dd>`);
    expect(full.match(/<dd lang="en"/g)).toHaveLength(1);
    expect(full).toContain(`<dt class="text-ink-faint">${t.data.fields.area_cleared}</dt><dd class="font-mono">${t.data.flags.true}</dd>`);
    expect(full).toContain(`<dt class="text-ink-faint">${t.data.fields.age_source}</dt><dd class="font-mono">${t.parameters.ageSources.us_census_state}</dd>`);
    expect(full).not.toContain("us_census_state");
    for (const key of ["household_size_kept", "r0_unreachable_on_new_network", "vaccine_efficacy_not_applied", "pab_coverage"] as const) expect(full).toContain(`<dt class="text-ink-faint">${t.data.fields[key]}</dt>`);
  });

  it("marks nothing on an English page, so English markup does not change", async () => {
    for (const html of await renders("en")) expect(html).not.toContain("lang=");
    const [full] = (await renders("en")).map((html) => html.replaceAll("&#x27;", "'"));
    // the fields the tools added, word for word as English showed them before they were named
    for (const [label, value] of [
      ["Age source", "us_census_state"], ["Household size kept", "2.5"], ["Contact matrix note", NOTE], ["R0 unreachable on new network", "14.9"], ["Area cleared", "True"],
      ["Vaccine efficacy not applied", "0.97"], ["Tetanus, protected at birth (PAB) coverage", "85%"],
    ]) expect(full).toContain(`<dt class="text-ink-faint">${label}</dt><dd class="font-mono">${value}</dd>`);
  });
});

describe("the Data section of the whole Dashboard in every language (multi-language stage 2)", () => {
  it.each(OTHERS)("in %s, shows no English of its areas, and no text in the very words of the English page", async (locale) => {
    const all = await screens();
    const english = englishOfAreas(locale);
    for (const name of ["details-panel", "details-panel-stored", "details-panel-state", "details-panel-library", "details-panel-library-model"]) {
      const ours = elementById(renderIn(locale, all[name]), "panel-data");
      const theirs = elementById(renderIn("en", all[name]), "panel-data");
      expect(ours, name).not.toBe("");
      expect(englishShown(withoutKeptText(ours), english), `${name}\n\n${ours}`).toEqual([]);
      expect(sameAsEnglish(locale, theirs, ours, SAMPLES), `${name}\n\n${ours}`).toEqual([]);
    }
  });
});
