import type { Catalogue } from "../en";
import { countries } from "./countries";

// In the language's order (Intl.Collator), which the lists keep as written: a test holds it.
const diseases = {
  cholera: "Cólera",
  covid19: "COVID-19",
  dengue: "Dengue",
  ebola: "Ébola",
  meningococcal: "Enfermedad meningocócica",
  influenza: "Gripe",
  hepatitis_a: "Hepatitis A",
  mpox: "Mpox",
  mumps: "Paperas",
  polio: "Poliomielitis",
  rubella: "Rubéola",
  measles: "Sarampión",
  pertussis: "Tos ferina",
  tuberculosis: "Tuberculosis",
  varicella: "Varicela",
  rsv: "Virus respiratorio sincitial",
};

export const names: Catalogue["names"] = {
  diseases,
  diseasesInText: {
    cholera: "cólera",
    covid19: "COVID-19",
    dengue: "dengue",
    ebola: "ébola",
    meningococcal: "enfermedad meningocócica",
    influenza: "gripe",
    hepatitis_a: "hepatitis A",
    mpox: "mpox",
    mumps: "paperas",
    polio: "poliomielitis",
    rubella: "rubéola",
    measles: "sarampión",
    pertussis: "tos ferina",
    tuberculosis: "tuberculosis",
    varicella: "varicela",
    rsv: "virus respiratorio sincitial",
  },
  countries,
};
