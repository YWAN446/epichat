import type { Catalogue } from "../en";
import { countries } from "./countries";

// In the language's order (Intl.Collator), which the lists keep as written: a test holds it.
const diseases = {
  cholera: "Choléra",
  pertussis: "Coqueluche",
  covid19: "COVID-19",
  dengue: "Dengue",
  influenza: "Grippe",
  hepatitis_a: "Hépatite A",
  meningococcal: "Infection à méningocoque",
  ebola: "Maladie à virus Ebola",
  mpox: "Mpox",
  mumps: "Oreillons",
  polio: "Poliomyélite",
  measles: "Rougeole",
  rubella: "Rubéole",
  tuberculosis: "Tuberculose",
  varicella: "Varicelle",
  rsv: "Virus respiratoire syncytial",
};

export const names: Catalogue["names"] = {
  diseases,
  diseasesInText: {
    cholera: "choléra",
    pertussis: "coqueluche",
    covid19: "COVID-19",
    dengue: "dengue",
    influenza: "grippe",
    hepatitis_a: "hépatite A",
    meningococcal: "infection à méningocoque",
    ebola: "maladie à virus Ebola",
    mpox: "mpox",
    mumps: "oreillons",
    polio: "poliomyélite",
    measles: "rougeole",
    rubella: "rubéole",
    tuberculosis: "tuberculose",
    varicella: "varicelle",
    rsv: "virus respiratoire syncytial",
  },
  countries,
};
