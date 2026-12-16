/**
 * Place data from Starsim (owner's decision, 2026-12-04): the first-level administrative units of each country (states, counties,
 * provinces) with their populations, and the age shares of the US states. Exported by scripts/export_place_data.py from
 * Starsim's data module (`ss.internals.data` since 4.0.0; the starsim_data package); the web app only reads the files.
 */
import UNITS_FILE from "@/data/admin_units.json";
import NAMES from "@/data/country_names.json";
import STATES_FILE from "@/data/us_state_ages.json";

type UnitRow = { name: string; code: string; population: number };
const UNITS = UNITS_FILE as unknown as { year: number; countries: Record<string, UnitRow[]> };
const STATES = STATES_FILE as unknown as { year: number; states: Record<string, { shares: [number, number, number]; population: number }> };

/** Where the unit populations come from, in the words the Dashboard and the report show. */
export const UNITS_TITLE = `WorldPop ${UNITS.year}, UN-adjusted; from Starsim's place data`;
export const US_STATES_TITLE = `US Census Bureau ${STATES.year} estimates; from Starsim's place data`;
/** The citation of a US state's age shares among the data sources; "bundled" marks it for the parameter sources. */
export const US_STATE_AGES = "US Census Bureau, Population Estimates Program (Vintage 2023), by state (bundled table from Starsim's place data)";
// Citations stay English in this version: this match is on the English citation text.
export const isStateAges = (citation: string): boolean => citation === US_STATE_AGES;

export type AdminUnit = {
  name: string;
  code: string;
  iso3: string;
  population: number;
  year: number;
  title: string;
  /** A US state's own age shares (under 18, 18 to 64, 65 and over), in percent; null elsewhere. */
  shares: [number, number, number] | null;
};

/** Words that say what kind of unit a name is, not which one: "Nairobi County" is the unit "Nairobi". "City" is not one of them: New York City is not New York. */
const KINDS = new Set(["county", "state", "province", "region", "district", "governorate", "prefecture", "department", "oblast", "territory", "canton", "of", "the"]);

const words = (name: string): string[] => name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
/** A name without accents, case or punctuation. */
export const fullKey = (name: string): string => words(name).join(" ");
/** The same without the words that only say what kind of unit it is ("Nairobi County" and "State of Georgia" are "nairobi" and "georgia"). */
export function unitKey(name: string): string {
  const all = words(name);
  const kept = all.filter((word) => !KINDS.has(word));
  return (kept.length > 0 ? kept : all).join(" ");
}

function unitOf(iso3: string, row: UnitRow): AdminUnit {
  const state = iso3 === "USA" ? STATES.states[row.name] : undefined;
  // a US state takes the Census's population with its ages: one source and one year for both
  return state
    ? { name: row.name, code: row.code, iso3, population: state.population, year: STATES.year, title: US_STATES_TITLE, shares: state.shares }
    : { name: row.name, code: row.code, iso3, population: row.population, year: UNITS.year, title: UNITS_TITLE, shares: null };
}

/**
 * The units of one country a name stands for, the most exact reading first (review of the place data): the name as the table
 * writes it ("Moscow" is Moscow, "Moscow Oblast" the oblast); the name without its kind words ("Nairobi County", "State of
 * Georgia"); and a table name that is the name asked followed by its kind ("Lagos" for "Lagos State"). A table name that only
 * contains the name asked is not a match: "Columbia" is not the District of Columbia.
 */
function within(iso3: string, name: string): AdminUnit[] {
  const rows = UNITS.countries[iso3] ?? [];
  const asked = fullKey(name);
  const bare = unitKey(name);
  const steps: ((row: UnitRow) => boolean)[] = [
    (row) => fullKey(row.name) === asked,
    (row) => bare !== asked && fullKey(row.name) === bare,
    (row) => unitKey(row.name) === bare && fullKey(row.name).startsWith(`${bare} `),
  ];
  for (const step of steps) {
    const found = rows.filter(step);
    if (found.length > 0) return found.map((row) => unitOf(iso3, row));
  }
  return [];
}

const COUNTRY_NAMES = NAMES as Record<string, string>;
/** How a country may be written after a comma: its name, its code, and the short forms people use. */
const SHORT: Record<string, string[]> = { USA: ["us", "u s", "usa", "u s a", "united states", "america"], GBR: ["uk", "u k", "united kingdom", "britain", "great britain"] };
const isCountry = (text: string, iso3: string): boolean => {
  const key = fullKey(text);
  return key === iso3.toLowerCase() || key === fullKey(COUNTRY_NAMES[iso3] ?? "") || (SHORT[iso3] ?? []).includes(key);
};
const COUNTRY_KEYS = new Set(Object.values(COUNTRY_NAMES).map(fullKey));

export type UnitSearch = { unit: AdminUnit } | { unit: null; reason: "none" | "several"; countries?: string[] };

/**
 * The first-level unit a name stands for: in the country given, or, with no country, in the one country that has a unit of that
 * name. "Nairobi County, Kenya" is read as "Nairobi County" because what follows the comma is the country; "Washington, D.C."
 * and "New York, NY" are cities and are left alone. With no country, a name that is itself a country's (Georgia, Mexico,
 * Luxembourg) is not guessed at.
 */
export function findUnit(name: string, iso3: string | null): UnitSearch {
  const country = iso3 ? iso3.toUpperCase() : null;
  const comma = name.indexOf(",");
  const asked = country && comma > 0 && isCountry(name.slice(comma + 1), country) ? name.slice(0, comma) : name;
  if (!fullKey(asked)) return { unit: null, reason: "none" };
  if (country) {
    const found = within(country, asked);
    return found.length === 1 ? { unit: found[0] } : { unit: null, reason: found.length > 1 ? "several" : "none" };
  }
  if (COUNTRY_KEYS.has(fullKey(asked))) return { unit: null, reason: "none" };
  const everywhere = Object.keys(UNITS.countries).flatMap((c) => within(c, asked));
  if (everywhere.length === 1) return { unit: everywhere[0] };
  return everywhere.length > 1 ? { unit: null, reason: "several", countries: [...new Set(everywhere.map((u) => u.iso3))].sort() } : { unit: null, reason: "none" };
}

/** Whether the bundled table has units for the country at all. */
export const hasUnits = (iso3: string | null): boolean => iso3 !== null && Object.hasOwn(UNITS.countries, iso3.toUpperCase());

/** A US state's age shares by the area's name, for a scenario whose area came from the table. */
export function stateShares(iso3: string | null, name: string): [number, number, number] | null {
  return iso3?.toUpperCase() === "USA" ? (STATES.states[name]?.shares ?? null) : null;
}
