import type { Catalogue } from "../en";
import { countries } from "./countries";

const diseases = {
  measles: "Sarampión",
  covid19: "COVID-19",
  mumps: "Paperas",
  rubella: "Rubéola",
  varicella: "Varicela",
  pertussis: "Tos ferina",
  influenza: "Gripe",
  meningococcal: "Enfermedad meningocócica",
  hepatitis_a: "Hepatitis A",
  ebola: "Ébola",
  dengue: "Dengue",
  rsv: "Virus respiratorio sincitial",
  cholera: "Cólera",
  polio: "Poliomielitis",
  tuberculosis: "Tuberculosis",
  mpox: "Mpox",
};

export const names: Catalogue["names"] = {
  diseases,
  diseasesInText: {
    measles: "sarampión",
    covid19: "COVID-19",
    mumps: "paperas",
    rubella: "rubéola",
    varicella: "varicela",
    pertussis: "tos ferina",
    influenza: "gripe",
    meningococcal: "enfermedad meningocócica",
    hepatitis_a: "hepatitis A",
    ebola: "ébola",
    dengue: "dengue",
    rsv: "virus respiratorio sincitial",
    cholera: "cólera",
    polio: "poliomielitis",
    tuberculosis: "tuberculosis",
    mpox: "mpox",
  },
  countries,
};
