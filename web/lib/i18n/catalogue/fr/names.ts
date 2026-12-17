import type { Catalogue } from "../en";
import { countries } from "./countries";

const diseases = {
  measles: "Rougeole",
  covid19: "COVID-19",
  mumps: "Oreillons",
  rubella: "Rubéole",
  varicella: "Varicelle",
  pertussis: "Coqueluche",
  influenza: "Grippe",
  meningococcal: "Infection à méningocoque",
  hepatitis_a: "Hépatite A",
  ebola: "Maladie à virus Ebola",
  dengue: "Dengue",
  rsv: "Virus respiratoire syncytial",
  cholera: "Choléra",
  polio: "Poliomyélite",
  tuberculosis: "Tuberculose",
  mpox: "Mpox",
};

export const names: Catalogue["names"] = {
  diseases,
  diseasesInText: {
    measles: "rougeole",
    covid19: "COVID-19",
    mumps: "oreillons",
    rubella: "rubéole",
    varicella: "varicelle",
    pertussis: "coqueluche",
    influenza: "grippe",
    meningococcal: "infection à méningocoque",
    hepatitis_a: "hépatite A",
    ebola: "maladie à virus Ebola",
    dengue: "dengue",
    rsv: "virus respiratoire syncytial",
    cholera: "choléra",
    polio: "poliomyélite",
    tuberculosis: "tuberculose",
    mpox: "mpox",
  },
  countries,
};
