/**
 * The diseases' names in Spanish, French and Chinese, for matching only: what a person may write, read by detectDisease and
 * resolveDisease (lib/disease/db.ts). Server only, like the database; the screens' names are the catalogue's (t.names).
 * Each disease has its names and common spellings in each language. A name in Latin letters is found as a word of its own,
 * with its accents as written or without any; a Chinese name anywhere; on a page in another language than English, the
 * longest name first: a common name that holds another disease's name is listed so that it wins, as "German measles" does in
 * English (rubella's "sarampión alemán", "rougeole allemande", 德国麻疹).
 * - `only`: a word that means something else in another language, looked for only on a page in this one, as written, where
 *   it takes the place of the English name it is written as: "gripe" is a complaint in English, "rubeola" English measles.
 * - `not`: words that take the name's characters for themselves where they overlap it: 荨麻疹 (hives) holds 麻疹 (measles), and
 *   in 发麻疹子 ("numb, with a rash") 麻疹 is the end of one word and the start of the next, as 流感 is in 交流感想 and 交流感情
 *   ("exchange thoughts", "feelings"). The others are other diseases or germs: 风疹块 (hives), 副流感 (parainfluenza), 流感嗜血杆菌
 *   (Haemophilus influenzae), 血流感染 (a bloodstream infection), 副百日咳 (parapertussis), 类百日咳 (a cough like whooping
 *   cough's), 化脓性腮腺炎 and the like (a parotitis not mumps), 非结核 (non-tuberculous mycobacteria), none of which the English
 *   names are found in either ("parainfluenza", "parapertussis").
 * Hepatitis A's A, a word of its own in Spanish and French, is read on their pages by a rule of lib/disease/db.ts.
 */
import type { DiseaseKey } from "@/lib/i18n/catalogue/en/names";
import type { Locale } from "@/lib/i18n/locales";

export type OtherName = { name: string; only?: Locale; not?: string[] };

export const OTHER_NAMES: Record<Exclude<Locale, "en">, Record<DiseaseKey, (string | OtherName)[]>> = {
  es: {
    measles: ["sarampión"],
    covid19: ["covid-19", "enfermedad por coronavirus"],
    mumps: ["paperas", "parotiditis"],
    rubella: ["rubéola", { name: "rubeola", only: "es" }, "sarampión alemán"],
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
    rubella: ["rubéole", "rougeole allemande"],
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
    mumps: [{ name: "腮腺炎", not: ["化脓性腮腺炎", "细菌性腮腺炎", "慢性腮腺炎", "复发性腮腺炎"] }, "流行性腮腺炎"],
    rubella: [{ name: "风疹", not: ["风疹块", "风疹团"] }, "德国麻疹"],
    varicella: ["水痘"],
    pertussis: [{ name: "百日咳", not: ["副百日咳", "类百日咳"] }],
    influenza: [{ name: "流感", not: ["副流感", "流感嗜血杆菌", "血流感染", "交流感"] }, "流行性感冒"],
    meningococcal: ["脑膜炎球菌病", "流脑", "流行性脑脊髓膜炎", "脑膜炎"],
    hepatitis_a: ["甲肝", "甲型肝炎", "甲型病毒性肝炎"],
    ebola: ["埃博拉", "埃博拉病毒病", "埃博拉出血热"],
    dengue: ["登革热"],
    rsv: ["呼吸道合胞病毒", "合胞病毒"],
    cholera: ["霍乱"],
    polio: ["脊髓灰质炎", "小儿麻痹"],
    tuberculosis: [{ name: "结核", not: ["非结核"] }, "结核病", "肺结核"],
    mpox: ["猴痘"],
  },
};

/** Words that may stand beside a disease's name in these languages without making it another disease ("brote de sarampión", "麻疹疫情"). */
export const OTHER_QUALIFIERS: readonly string[] = [
  // Spanish
  "brote", "brotes", "epidemia", "pandemia", "infección", "infecciones", "enfermedad", "estacional", "humana", "variante", "cepa", "el", "la", "los", "las", "de", "del", "por",
  // French
  "épidémie", "pandémie", "flambée", "infection", "infections", "maladie", "saisonnière", "humaine", "variant", "souche", "le", "les", "du", "des",
  // Chinese
  "疫情", "病毒", "感染", "暴发", "爆发", "流行", "季节性", "病例",
];
