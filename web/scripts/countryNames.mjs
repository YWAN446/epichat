// Writes lib/i18n/catalogue/{es,fr,zh}/countries.ts: the name of each code of data/country_names.json in Spanish, French and
// Chinese. A country or area takes the Unicode list's name for its ISO 3166 code, as this Node holds it (Intl.DisplayNames),
// written as it is, from the list of UNICODE_LISTS; the United Nations' groups of countries, which have no such code, take the
// names of GROUPS below, translated by hand. Each file lists them in its language's order, which the suggestion lists keep. The
// files are kept in the repository, so that the server and every browser show the same names in the same order; a test holds
// them to what this script writes with the Node they were written with.
//
// Run from web/: node scripts/countryNames.mjs. It also prints the countries whose English Unicode name means something
// other than the United Nations' English name, for the pull request: the English list stays the UN's.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const LANGUAGES = ["es", "fr", "zh"];

/**
 * The Unicode list each language's names come from. Spanish takes Latin America's (es-419: "Arabia Saudita", "Rumania", "Costa
 * de Marfil"), the neutral Spanish of the UN's and PAHO's texts, not Spain's (es: "Arabia Saudí", "Rumanía").
 */
export const UNICODE_LISTS = { es: "es-419", fr: "fr", zh: "zh" };

/**
 * Places whose name is the owner's to decide (those of MEANING_DIFFERS, Hong Kong, Macao and the two Congos): until then they
 * keep the name of the language's own Unicode list, as first written, which a change of UNICODE_LISTS does not move. es-419
 * would name COG "República del Congo".
 */
export const OWNER_DECIDES = ["TWN", "PSE", "XKX", "FLK", "VAT", "MAF", "HKG", "MAC", "COD", "COG"];

/** ISO3 (as data/country_names.json has it) to ISO 3166 alpha-2. NRO is the UN's code for Nauru (NR); XKX is Kosovo, XK in Unicode's list. */
export const ALPHA2 = {
  ABW: "AW", AFG: "AF", AGO: "AO", AIA: "AI", ALB: "AL", AND: "AD", ARE: "AE", ARG: "AR", ARM: "AM", ASM: "AS", ATG: "AG", AUS: "AU", AUT: "AT", AZE: "AZ",
  BDI: "BI", BEL: "BE", BEN: "BJ", BES: "BQ", BFA: "BF", BGD: "BD", BGR: "BG", BHR: "BH", BHS: "BS", BIH: "BA", BLM: "BL", BLR: "BY", BLZ: "BZ", BMU: "BM",
  BOL: "BO", BRA: "BR", BRB: "BB", BRN: "BN", BTN: "BT", BWA: "BW", CAF: "CF", CAN: "CA", CHE: "CH", CHL: "CL", CHN: "CN", CIV: "CI", CMR: "CM", COD: "CD",
  COG: "CG", COK: "CK", COL: "CO", COM: "KM", CPV: "CV", CRI: "CR", CUB: "CU", CUW: "CW", CYM: "KY", CYP: "CY", CZE: "CZ", DEU: "DE", DJI: "DJ", DMA: "DM",
  DNK: "DK", DOM: "DO", DZA: "DZ", ECU: "EC", EGY: "EG", ERI: "ER", ESH: "EH", ESP: "ES", EST: "EE", ETH: "ET", FIN: "FI", FJI: "FJ", FLK: "FK", FRA: "FR",
  FRO: "FO", FSM: "FM", GAB: "GA", GBR: "GB", GEO: "GE", GGY: "GG", GHA: "GH", GIB: "GI", GIN: "GN", GLP: "GP", GMB: "GM", GNB: "GW", GNQ: "GQ", GRC: "GR",
  GRD: "GD", GRL: "GL", GTM: "GT", GUF: "GF", GUM: "GU", GUY: "GY", HKG: "HK", HND: "HN", HRV: "HR", HTI: "HT", HUN: "HU", IDN: "ID", IMN: "IM", IND: "IN",
  IRL: "IE", IRN: "IR", IRQ: "IQ", ISL: "IS", ISR: "IL", ITA: "IT", JAM: "JM", JEY: "JE", JOR: "JO", JPN: "JP", KAZ: "KZ", KEN: "KE", KGZ: "KG", KHM: "KH",
  KIR: "KI", KNA: "KN", KOR: "KR", KWT: "KW", LAO: "LA", LBN: "LB", LBR: "LR", LBY: "LY", LCA: "LC", LIE: "LI", LKA: "LK", LSO: "LS", LTU: "LT", LUX: "LU",
  LVA: "LV", MAC: "MO", MAF: "MF", MAR: "MA", MCO: "MC", MDA: "MD", MDG: "MG", MDV: "MV", MEX: "MX", MHL: "MH", MKD: "MK", MLI: "ML", MLT: "MT", MMR: "MM",
  MNE: "ME", MNG: "MN", MNP: "MP", MOZ: "MZ", MRT: "MR", MSR: "MS", MTQ: "MQ", MUS: "MU", MWI: "MW", MYS: "MY", MYT: "YT", NAM: "NA", NCL: "NC", NER: "NE",
  NGA: "NG", NIC: "NI", NIU: "NU", NLD: "NL", NOR: "NO", NPL: "NP", NRO: "NR", NZL: "NZ", OMN: "OM", PAK: "PK", PAN: "PA", PER: "PE", PHL: "PH", PLW: "PW",
  PNG: "PG", POL: "PL", PRI: "PR", PRK: "KP", PRT: "PT", PRY: "PY", PSE: "PS", PYF: "PF", QAT: "QA", REU: "RE", ROU: "RO", RUS: "RU", RWA: "RW", SAU: "SA",
  SDN: "SD", SEN: "SN", SGP: "SG", SHN: "SH", SLB: "SB", SLE: "SL", SLV: "SV", SMR: "SM", SOM: "SO", SPM: "PM", SRB: "RS", SSD: "SS", STP: "ST", SUR: "SR",
  SVK: "SK", SVN: "SI", SWE: "SE", SWZ: "SZ", SXM: "SX", SYC: "SC", SYR: "SY", TCA: "TC", TCD: "TD", TGO: "TG", THA: "TH", TJK: "TJ", TKL: "TK", TKM: "TM",
  TLS: "TL", TON: "TO", TTO: "TT", TUN: "TN", TUR: "TR", TUV: "TV", TWN: "TW", TZA: "TZ", UGA: "UG", UKR: "UA", URY: "UY", USA: "US", UZB: "UZ", VAT: "VA",
  VCT: "VC", VEN: "VE", VGB: "VG", VIR: "VI", VNM: "VN", VUT: "VU", WLF: "WF", WSM: "WS", XKX: "XK", YEM: "YE", ZAF: "ZA", ZMB: "ZM", ZWE: "ZW",
};

/**
 * The United Nations' groups of countries, by hand: regions after the UN's M49 standard in each language, the SDG regions, the
 * development groups and the World Bank's income groups. Micronesia the region is named apart from the country (FSM), whose
 * Unicode name is "Micronesia" in Spanish and Chinese and "Micronésie" in French. ALC and LCN are one group under two UN codes,
 * with one English name, so one name in each language too.
 */
export const GROUPS = {
  WLD: { es: "Mundo", fr: "Monde", zh: "世界" },
  AFR: { es: "África", fr: "Afrique", zh: "非洲" },
  AMR: { es: "Américas", fr: "Amériques", zh: "美洲" },
  ASI: { es: "Asia", fr: "Asie", zh: "亚洲" },
  EUR: { es: "Europa", fr: "Europe", zh: "欧洲" },
  OCE: { es: "Oceanía", fr: "Océanie", zh: "大洋洲" },
  EAF: { es: "África oriental", fr: "Afrique de l'Est", zh: "东非" },
  MIA: { es: "África central", fr: "Afrique centrale", zh: "中部非洲" }, // 中非 is the Central African Republic for short
  NAF: { es: "África septentrional", fr: "Afrique du Nord", zh: "北非" },
  SAF: { es: "África meridional", fr: "Afrique australe", zh: "南部非洲" },
  WAF: { es: "África occidental", fr: "Afrique de l'Ouest", zh: "西非" },
  ASS: { es: "África subsahariana", fr: "Afrique subsaharienne", zh: "撒哈拉以南非洲" },
  CAR: { es: "Caribe", fr: "Caraïbes", zh: "加勒比" },
  MCA: { es: "Centroamérica", fr: "Amérique centrale", zh: "中美洲" },
  SAM: { es: "América del Sur", fr: "Amérique du Sud", zh: "南美洲" },
  NAC: { es: "América del Norte", fr: "Amérique du Nord", zh: "北美洲" },
  ALC: { es: "América Latina y el Caribe", fr: "Amérique latine et Caraïbes", zh: "拉丁美洲和加勒比" },
  LCN: { es: "América Latina y el Caribe", fr: "Amérique latine et Caraïbes", zh: "拉丁美洲和加勒比" },
  CAS: { es: "Asia central", fr: "Asie centrale", zh: "中亚" },
  EAA: { es: "Asia oriental", fr: "Asie de l'Est", zh: "东亚" },
  SEA: { es: "Asia sudoriental", fr: "Asie du Sud-Est", zh: "东南亚" },
  SAS: { es: "Asia meridional", fr: "Asie du Sud", zh: "南亚" },
  WAS: { es: "Asia occidental", fr: "Asie de l'Ouest", zh: "西亚" },
  EEU: { es: "Europa oriental", fr: "Europe de l'Est", zh: "东欧" },
  NEU: { es: "Europa septentrional", fr: "Europe du Nord", zh: "北欧" },
  SEU: { es: "Europa meridional", fr: "Europe du Sud", zh: "南欧" },
  WEU: { es: "Europa occidental", fr: "Europe de l'Ouest", zh: "西欧" },
  ANZ: { es: "Australia y Nueva Zelanda", fr: "Australie et Nouvelle-Zélande", zh: "澳大利亚和新西兰" },
  MEL: { es: "Melanesia", fr: "Mélanésie", zh: "美拉尼西亚" },
  MCN: { es: "Micronesia (región)", fr: "Micronésie (région)", zh: "密克罗尼西亚（区域）" },
  PLY: { es: "Polinesia", fr: "Polynésie", zh: "波利尼西亚" },
  ACS: { es: "Asia central y meridional", fr: "Asie centrale et Asie du Sud", zh: "中亚和南亚" },
  ESA: { es: "Asia oriental y sudoriental", fr: "Asie de l'Est et du Sud-Est", zh: "东亚和东南亚" },
  NAW: { es: "África septentrional y Asia occidental", fr: "Afrique du Nord et Asie de l'Ouest", zh: "北非和西亚" },
  ENA: { es: "Europa y América del Norte", fr: "Europe et Amérique du Nord", zh: "欧洲和北美洲" },
  OCA: { es: "Oceanía (excluidas Australia y Nueva Zelanda)", fr: "Océanie (hors Australie et Nouvelle-Zélande)", zh: "大洋洲（不包括澳大利亚和新西兰）" },
  SDG: { es: "Europa, América del Norte, Australia y Nueva Zelanda", fr: "Europe, Amérique du Nord, Australie et Nouvelle-Zélande", zh: "欧洲、北美洲、澳大利亚和新西兰" },
  SP1: {
    es: "Asia oriental y sudoriental, y Oceanía (excluidas Australia y Nueva Zelanda)",
    fr: "Asie de l'Est et du Sud-Est, et Océanie (hors Australie et Nouvelle-Zélande)",
    zh: "东亚和东南亚及大洋洲（不包括澳大利亚和新西兰）",
  },
  RDD: { es: "Regiones desarrolladas", fr: "Régions développées", zh: "发达区域" },
  DGR: { es: "Regiones en desarrollo", fr: "Régions en développement", zh: "发展中区域" },
  DGC: { es: "Regiones en desarrollo, excluida China", fr: "Régions en développement, hors Chine", zh: "发展中区域（不包括中国）" },
  ODR: { es: "Regiones menos desarrolladas, excluidos los países menos adelantados", fr: "Régions moins développées, hors pays les moins avancés", zh: "欠发达区域（不包括最不发达国家）" },
  LDC: { es: "Países menos adelantados", fr: "Pays les moins avancés", zh: "最不发达国家" },
  ODG: { es: "Otros grupos de desarrollo", fr: "Autres groupes de développement", zh: "其他发展组别" },
  LLD: { es: "Países en desarrollo sin litoral: América Latina", fr: "Pays en développement sans littoral : Amérique latine", zh: "内陆发展中国家：拉丁美洲" },
  SID: {
    es: "Pequeños Estados insulares en desarrollo: Atlántico, océano Índico y mar de China Meridional (AIS)",
    fr: "Petits États insulaires en développement : Atlantique, océan Indien et mer de Chine méridionale (AIS)",
    zh: "小岛屿发展中国家：大西洋、印度洋和南海（AIS）",
  },
  HIC: { es: "Países de ingreso alto", fr: "Pays à revenu élevé", zh: "高收入国家" },
  HUM: { es: "Países de ingreso alto y mediano alto", fr: "Pays à revenu élevé et intermédiaire supérieur", zh: "高收入和中高收入国家" },
  UMC: { es: "Países de ingreso mediano alto", fr: "Pays à revenu intermédiaire supérieur", zh: "中高收入国家" },
  MIC: { es: "Países de ingreso mediano", fr: "Pays à revenu intermédiaire", zh: "中等收入国家" },
  LMC: { es: "Países de ingreso bajo y mediano", fr: "Pays à revenu faible et intermédiaire", zh: "低收入和中等收入国家" },
  LLM: { es: "Países de ingreso bajo y mediano bajo", fr: "Pays à revenu faible et intermédiaire inférieur", zh: "低收入和中等偏下收入国家" },
  LIC: { es: "Países de ingreso bajo", fr: "Pays à faible revenu", zh: "低收入国家" },
  NIG: { es: "Sin grupo de ingreso disponible", fr: "Aucun groupe de revenu disponible", zh: "无收入组别数据" },
};

/**
 * The countries whose English Unicode name means something other than the UN's English name, not only says it another way
 * ("Laos" for "Lao People's Democratic Republic" says it another way): printed for the pull request, with why.
 */
export const MEANING_DIFFERS = {
  TWN: "the UN names it a province of China; Unicode names Taiwan alone",
  PSE: "the UN names a state; Unicode names territories",
  XKX: "the UN adds that it is under UN Security Council resolution 1244; Unicode does not",
  FLK: "the UN gives both names of the disputed islands; Unicode's English gives one (Spanish gives the other, \"Islas Malvinas\")",
  VAT: "the UN names the Holy See, the sovereign; Unicode names Vatican City, its territory",
  MAF: "the UN names the French part of the island; Unicode's English and Spanish name the island (\"St. Martin\", \"San Martín\")",
};

const here = (path) => new URL(path, import.meta.url);

/** The UN's English names by ISO3, in the file's order. */
export function unNames() {
  return JSON.parse(readFileSync(here("../data/country_names.json"), "utf8"));
}

/** Each code's name in a language: the Unicode name of its alpha-2 code, else the group's by hand. */
export function namesIn(language, codes) {
  const unicode = new Intl.DisplayNames(UNICODE_LISTS[language] ?? language, { type: "region", fallback: "none" });
  const own = new Intl.DisplayNames(language, { type: "region", fallback: "none" });
  return Object.fromEntries(
    codes.map((iso3) => {
      const name = ALPHA2[iso3] ? (OWNER_DECIDES.includes(iso3) ? own : unicode).of(ALPHA2[iso3]) : GROUPS[iso3]?.[language];
      if (!name) throw new Error(`no ${language} name for ${iso3}`);
      return [iso3, name];
    }),
  );
}

const VERSIONS = `Unicode CLDR ${process.versions.cldr}, ICU ${process.versions.icu}`;

/** What the script writes, by path from web/. */
export function countryFiles(un = unNames()) {
  return Object.fromEntries(
    LANGUAGES.map((language) => {
      const order = new Intl.Collator(language);
      const lines = Object.entries(namesIn(language, Object.keys(un)))
        .sort(([, a], [, b]) => order.compare(a, b))
        .map(([iso3, name]) => `  ${iso3}: ${JSON.stringify(name)},`);
      const text = [
        `// Written by scripts/countryNames.mjs (${VERSIONS}): run it again rather than edit this file.`,
        `// The countries and areas as the Unicode list names them (${UNICODE_LISTS[language]}), the United Nations' groups of countries by hand; in the language's order.`,
        "export const countries: Record<string, string> = {",
        ...lines,
        "};",
        "",
      ].join("\n");
      return [`lib/i18n/catalogue/${language}/countries.ts`, text];
    }),
  );
}

/** The countries whose English names differ in meaning, each as a line for the pull request. */
export function meaningLines(un = unNames()) {
  const english = new Intl.DisplayNames("en", { type: "region", fallback: "none" });
  return Object.entries(MEANING_DIFFERS).map(([iso3, why]) => `${iso3}: UN "${un[iso3]}", Unicode "${english.of(ALPHA2[iso3])}": ${why}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const [path, text] of Object.entries(countryFiles())) writeFileSync(here(`../${path}`), text);
  console.log(`Wrote the country names of ${LANGUAGES.join(", ")} (${VERSIONS}).`);
  console.log("Where the English Unicode name differs from the UN's in meaning:");
  for (const line of meaningLines()) console.log(`  ${line}`);
}
