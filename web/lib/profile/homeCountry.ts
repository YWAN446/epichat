/**
 * The countries a person can be based in (the questionnaire's optional question). country_names.json also holds the United
 * Nations' groups of countries (the world, regions, income groups), which a simulation can be about but nobody lives in: the
 * UN gives those location ids from 900 up. What is left are its 237 countries and areas, each with a three-letter code, which
 * is what the column accepts (migration 0013).
 */
import names from "@/data/country_names.json";
import unIds from "@/data/un_locations.json";
import type { Catalogue } from "@/lib/i18n/catalogue/en";

const GROUPS_FROM = 900;
const UN_IDS = unIds as Record<string, number>;

/** ISO3 → the UN's name, for every country or area a person can be based in. */
export const HOME_COUNTRIES: Record<string, string> = Object.fromEntries(
  Object.entries(names as Record<string, string>).filter(([iso3]) => /^[A-Z]{3}$/.test(iso3) && UN_IDS[iso3] !== undefined && UN_IDS[iso3] < GROUPS_FROM),
);

/** For the suggestion list: each by its name in `t`'s language, in that language's order. */
export function homeCountryOptions(t: Catalogue): { iso3: string; name: string }[] {
  return countryOptionsOf(t, Object.keys(HOME_COUNTRIES));
}

/**
 * These codes by their names in `t`'s language, in that language's order. The other languages' files are written in it
 * (scripts/countryNames.mjs), so their order is the file's, the same on the server and in every browser; English sorts its
 * names as it always has.
 */
export function countryOptionsOf(t: Catalogue, codes: string[]): { iso3: string; name: string }[] {
  if (t.locale === "en") return codes.map((iso3) => ({ iso3, name: t.names.countries[iso3] ?? iso3 })).sort((a, b) => a.name.localeCompare(b.name));
  const wanted = new Set(codes);
  return Object.keys(t.names.countries).filter((iso3) => wanted.has(iso3)).map((iso3) => ({ iso3, name: t.names.countries[iso3] }));
}

/** True for the ISO3 code of a country or area (upper case only), and not for a group of countries. */
export function isHomeCountry(iso3: string): boolean {
  return Object.hasOwn(HOME_COUNTRIES, iso3);
}

/** What people call a country when the UN's name is another: typed in the box, these are understood too. */
const ALSO: Record<string, string[]> = {
  USA: ["United States", "US", "USA", "America"],
  GBR: ["UK", "Britain", "Great Britain"],
  RUS: ["Russia"],
  KOR: ["South Korea", "Korea"],
  PRK: ["North Korea"],
  VNM: ["Vietnam"],
  TUR: ["Turkey"],
  TWN: ["Taiwan"],
  HKG: ["Hong Kong"],
  MAC: ["Macao", "Macau"],
  IRN: ["Iran"],
  SYR: ["Syria"],
  TZA: ["Tanzania"],
  BOL: ["Bolivia"],
  VEN: ["Venezuela"],
  LAO: ["Laos"],
  MDA: ["Moldova"],
  CZE: ["Czech Republic"],
  CIV: ["Ivory Coast"],
  COD: ["DR Congo", "DRC", "Congo-Kinshasa"],
  COG: ["Republic of the Congo", "Congo-Brazzaville"],
  XKX: ["Kosovo"],
  PSE: ["Palestine"],
  FSM: ["Micronesia"],
  BRN: ["Brunei"],
  NLD: ["The Netherlands", "Holland"],
  CPV: ["Cape Verde"],
  SWZ: ["Swaziland"],
  MKD: ["Macedonia"],
};

/** Capitals, accents, full stops and extra spaces do not matter: "cote d'ivoire" is Côte d'Ivoire. */
export const foldName = (text: string): string => text.normalize("NFD").replace(/\p{M}/gu, "").replace(/[.\u2019]/g, (c) => (c === "." ? "" : "'")).replace(/\s+/g, " ").trim().toLowerCase();

const BY_NAME = new Map<string, string>();
for (const [iso3, name] of Object.entries(HOME_COUNTRIES)) BY_NAME.set(foldName(name), iso3);
for (const [iso3, others] of Object.entries(ALSO)) for (const other of others) if (!BY_NAME.has(foldName(other))) BY_NAME.set(foldName(other), iso3);

/** The ISO3 for a typed three-letter code, name in `t`'s language, UN name or everyday English name, or null. */
export function homeCountryIso3For(t: Catalogue, text: string): string | null {
  const typed = text.trim();
  if (typed.length === 0) return null;
  if (isHomeCountry(typed.toUpperCase())) return typed.toUpperCase();
  const wanted = foldName(typed);
  return Object.keys(HOME_COUNTRIES).find((iso3) => foldName(t.names.countries[iso3] ?? "") === wanted) ?? BY_NAME.get(wanted) ?? null;
}
