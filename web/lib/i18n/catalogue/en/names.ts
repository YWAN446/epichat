import countries from "../../../../data/country_names.json";

// The names of the diseases and of the countries and areas. The English of a disease is the database's display_name
// (data/disease_db.json, which a test holds these to: the catalogue never imports the database, which would put it into every
// page). A country's English is the United Nations' name, as the data files and the assistant have it; the other languages
// take theirs from the Unicode list (scripts/countryNames.mjs), and the United Nations' groups of countries by hand.
const diseases = {
  measles: "Measles",
  covid19: "COVID-19",
  mumps: "Mumps",
  rubella: "Rubella",
  varicella: "Varicella",
  pertussis: "Pertussis",
  influenza: "Influenza",
  meningococcal: "Meningococcal disease",
  hepatitis_a: "Hepatitis A",
  ebola: "Ebola",
  dengue: "Dengue",
  rsv: "RSV",
  cholera: "Cholera",
  polio: "Polio",
  tuberculosis: "Tuberculosis",
  mpox: "Mpox",
};

/** A disease of the database, by its key. */
export type DiseaseKey = keyof typeof diseases;

export const names = {
  /** A disease's name as a label: in a list, a row of the Scenario section, a heading. */
  diseases,
  /** A disease's name inside a sentence, where a language writes it in lower case ("un brote de sarampión"); English writes the label. */
  diseasesInText: { ...diseases } satisfies Record<DiseaseKey, string>,
  /** By ISO3 code, for every code of data/country_names.json: its 237 countries and areas and 54 groups of them. */
  countries: countries as Record<string, string>,
};
