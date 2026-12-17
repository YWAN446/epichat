import { describe, expect, it } from "vitest";
import { en } from "@/lib/i18n/catalogue/en";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { GLOSSARIES } from "@/lib/i18n/glossary";
import { NOTES } from "@/lib/i18n/notes";
import { reviewRows } from "@/lib/i18n/review";
import { leaves } from "../helpers/i18n";

const LANGUAGES = ["es", "fr", "zh"] as const;

/** The terms of the plan, in its order: every glossary begins with them. A term added later goes after them, in all three. */
const TERMS = [
  "run", "scenario", "simulation", "outbreak", "epidemic", "attack rate", "peak", "peak day", "infected", "infectious", "exposed", "susceptible", "recovered",
  "incidence", "cumulative", "disease death", "case fatality", "R₀", "reproduction number (Rt)", "infectious period", "incubation period", "exposed period",
  "immunity", "waning", "asymptomatic", "presymptomatic", "case", "count", "reporting rate", "reporting delay", "fit", "calibration", "interval", "median",
  "range", "replicate", "agent", "agent-based model", "compartmental model", "population", "age group", "age structure", "contact matrix", "contact network",
  "household", "transmission rate", "susceptibility", "seeding", "imported case", "vaccination coverage", "efficacy", "vaccination campaign",
  "routine vaccination", "treatment", "testing", "isolation", "contact reduction", "behaviour response", "baseline", "infections averted", "intervention",
  "warning", "source", "citation", "estimate",
  // the parts of the screen, as the Dashboard, its tabs and its sections name them
  "Dashboard", "This conversation", "Profile", "Scenario", "Data", "Parameters", "Runs", "Report", "Activity",
  // the six stages under the message box
  "Understand", "Configure", "Ground in data", "Run", "Interpret", "Report",
];

/** A text as the check reads it: lower case, a typographic apostrophe and a narrow or non-breaking space as their plain forms. */
const plain = (text: string, locale: string) => text.toLocaleLowerCase(locale).replaceAll("\u2019", "'").replace(/[\u00a0\u202f]/g, " ");

describe.each(LANGUAGES)("the %s glossary", (locale) => {
  const terms = GLOSSARIES[locale];

  it("has the plan's terms first, in its order, and the same English terms as the other languages", () => {
    const english = terms.map((term) => term.en);
    expect(english.slice(0, TERMS.length)).toEqual(TERMS);
    for (const other of LANGUAGES) expect(GLOSSARIES[other].map((term) => term.en), other).toEqual(english);
  });

  it("gives every term a text, and no empty word to avoid or empty note", () => {
    for (const term of terms) {
      expect(term.text.trim(), term.en).not.toBe("");
      for (const word of term.avoid ?? []) expect(word.trim(), `${term.en}: a word to avoid`).not.toBe("");
      if (term.note !== undefined) expect(term.note.trim(), `${term.en}: its note`).not.toBe("");
    }
  });

  it("is kept by every text of the catalogue, its examples filled in: none uses a word that a term avoids", () => {
    const rows = reviewRows(locale);
    const problems = terms.flatMap((term) =>
      (term.avoid ?? []).flatMap((word) => rows.filter((row) => plain(row.text, locale).includes(plain(word, locale))).map((row) => `${row.key} has "${word}": the glossary writes "${term.text}" for ${term.en}`)),
    );
    expect(problems).toEqual([]);
  });

  it("is the catalogue's word for a run and for the Dashboard", () => {
    const word = (en: string) => terms.find((term) => term.en === en)!.text;
    expect(plain(catalogueFor(locale).common.run(3), locale)).toContain(plain(word("run"), locale));
    expect(catalogueFor(locale).header.dashboard).toBe(word("Dashboard"));
  });

  it("does not avoid a word that one of its own terms is written with", () => {
    const avoided = terms.flatMap((term) => (term.avoid ?? []).map((word) => ({ term: term.en, word })));
    const clashes = terms.flatMap((term) => avoided.filter(({ word }) => plain(term.text, locale).includes(plain(word, locale))).map(({ term: other, word }) => `${term.en} ("${term.text}") has "${word}", avoided for ${other}`));
    expect(clashes).toEqual([]);
  });
});

describe("where each text appears", () => {
  it("is said for every area of the catalogue", () => {
    const areas = Object.keys(en).filter((key) => key !== "locale");
    expect(areas.filter((area) => !NOTES[area]?.trim())).toEqual([]);
  });

  it("is said only of areas, groups and entries the catalogue has", () => {
    const paths = new Set(leaves(en).flatMap(([key]) => key.split(".").map((_, index, parts) => parts.slice(0, index + 1).join("."))));
    expect(Object.keys(NOTES).filter((key) => !paths.has(key))).toEqual([]);
  });
});
