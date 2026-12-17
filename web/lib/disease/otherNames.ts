/**
 * The diseases' names in Spanish, French and Chinese, for matching only: what a person may write, read by detectDisease and
 * resolveDisease (lib/disease/db.ts). Server only, like the database; the screens' names are the catalogue's (t.names).
 * Each disease has its names and common spellings in each language. A name in Latin letters is found as a word of its own,
 * with its accents as written or without any; a Chinese name anywhere, longest first.
 * - `only`: a word that means something else in another language, read as this language's only on a page in it, as written:
 *   "gripe" is a complaint in English, "rubeola" English measles.
 * - `not`: words that take the name's characters for themselves where they overlap it: 荨麻疹 (hives) holds 麻疹 (measles), and
 *   in 发麻疹子 ("numb, with a rash") 麻疹 is the end of one word and the start of the next.
 */
import type { DiseaseKey } from "@/lib/i18n/catalogue/en/names";
import type { Locale } from "@/lib/i18n/locales";

export type OtherName = { name: string; only?: Locale; not?: string[] };

export const OTHER_NAMES: Record<Exclude<Locale, "en">, Record<DiseaseKey, (string | OtherName)[]>> = {
  es: {
    measles: ["sarampión"],
    covid19: ["covid-19", "enfermedad por coronavirus"],
    mumps: ["paperas", "parotiditis"],
    rubella: ["rubéola", { name: "rubeola", only: "es" }],
    varicella: ["varicela"],
    pertussis: ["tos ferina", "tosferina", "tos convulsa"],
    influenza: [{ name: "gripe", only: "es" }],
    meningococcal: ["enfermedad meningocócica", "meningococo"],
    hepatitis_a: ["hepatitis A"],
    ebola: ["ébola", "enfermedad por el virus del ébola"],
    dengue: ["dengue"],
    rsv: ["virus respiratorio sincitial", "VRS"],
    cholera: ["cólera"],
    polio: ["poliomielitis", "polio"],
    tuberculosis: ["tuberculosis"],
    mpox: ["mpox", "viruela del mono", "viruela símica"],
  },
  fr: {
    measles: ["rougeole"],
    covid19: ["covid-19", "maladie à coronavirus"],
    mumps: ["oreillons"],
    rubella: ["rubéole"],
    varicella: ["varicelle"],
    pertussis: ["coqueluche"],
    influenza: ["grippe"],
    meningococcal: ["infection à méningocoque", "infections à méningocoques", "méningococcie", "méningite"],
    hepatitis_a: ["hépatite A"],
    ebola: ["maladie à virus Ebola", "Ebola"],
    dengue: ["dengue"],
    rsv: ["virus respiratoire syncytial", "VRS"],
    cholera: ["choléra"],
    polio: ["poliomyélite", "polio"],
    tuberculosis: ["tuberculose"],
    mpox: ["mpox", "variole du singe", "variole simienne"],
  },
  zh: {
    measles: [{ name: "麻疹", not: ["荨麻疹", "疹子"] }],
    covid19: ["新冠", "新冠病毒感染", "新型冠状病毒", "新型冠状病毒感染", "新冠肺炎", "新型冠状病毒肺炎"],
    mumps: ["腮腺炎", "流行性腮腺炎"],
    rubella: ["风疹", "德国麻疹"],
    varicella: ["水痘"],
    pertussis: ["百日咳"],
    influenza: ["流感", "流行性感冒"],
    meningococcal: ["脑膜炎球菌病", "流脑", "流行性脑脊髓膜炎", "脑膜炎"],
    hepatitis_a: ["甲肝", "甲型肝炎", "甲型病毒性肝炎"],
    ebola: ["埃博拉", "埃博拉病毒病", "埃博拉出血热"],
    dengue: ["登革热"],
    rsv: ["呼吸道合胞病毒", "合胞病毒"],
    cholera: ["霍乱"],
    polio: ["脊髓灰质炎", "小儿麻痹"],
    tuberculosis: ["结核", "结核病", "肺结核"],
    mpox: ["猴痘"],
  },
};

/** Words that may stand beside a disease's name in these languages without making it another disease ("brote de sarampión", "麻疹疫情"). */
export const OTHER_QUALIFIERS: readonly string[] = [
  // Spanish
  "brote", "brotes", "epidemia", "pandemia", "infección", "infecciones", "enfermedad", "estacional", "humana", "variante", "cepa", "el", "la", "los", "las", "de", "del", "por",
  // French
  "épidémie", "pandémie", "flambée", "infection", "infections", "maladie", "saisonnière", "humaine", "variant", "souche", "le", "les", "l", "du", "des", "d",
  // Chinese
  "疫情", "病毒", "感染", "暴发", "爆发", "流行", "季节性", "病例",
];
