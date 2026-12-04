/**
 * Place data from Starsim (owner's decision, 2026-12-04): the first-level administrative units of each country (states, counties,
 * provinces) with their populations, and the age shares of the US states. Exported by scripts/export_place_data.py from
 * Starsim's `ss.data` (the starsim_data package); the web app only reads the files.
 */
import UNITS_FILE from "@/data/admin_units.json";
import STATES_FILE from "@/data/us_state_ages.json";

type UnitRow = { name: string; code: string; population: number };
const UNITS = UNITS_FILE as unknown as { year: number; countries: Record<string, UnitRow[]> };
const STATES = STATES_FILE as unknown as { year: number; states: Record<string, { shares: [number, number, number]; population: number }> };

/** Where the unit populations come from, in the words the Dashboard and the report show. */
export const UNITS_TITLE = `WorldPop ${UNITS.year}, UN-adjusted; from Starsim's place data`;
export const US_STATES_TITLE = `US Census Bureau ${STATES.year} estimates; from Starsim's place data`;
/** The citation of a US state's age shares among the data sources; "bundled" marks it for the parameter sources. */
export const US_STATE_AGES = "US Census Bureau, Population Estimates Program (Vintage 2023), by state (bundled table from Starsim's place data)";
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

/** A name without accents, case, punctuation or the words that only say what kind of unit it is. */
export function unitKey(name: string): string {
  const words = name.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const kept = words.filter((word) => !KINDS.has(word));
  return (kept.length > 0 ? kept : words).join(" ");
}

function unitOf(iso3: string, row: UnitRow): AdminUnit {
  const state = iso3 === "USA" ? STATES.states[row.name] : undefined;
  // a US state takes the Census's population with its ages: one source and one year for both
  return state
    ? { name: row.name, code: row.code, iso3, population: state.population, year: STATES.year, title: US_STATES_TITLE, shares: state.shares }
    : { name: row.name, code: row.code, iso3, population: row.population, year: UNITS.year, title: UNITS_TITLE, shares: null };
}

function within(iso3: string, key: string): AdminUnit[] {
  return (UNITS.countries[iso3] ?? []).filter((row) => unitKey(row.name) === key).map((row) => unitOf(iso3, row));
}

export type UnitSearch = { unit: AdminUnit } | { unit: null; reason: "none" | "several"; countries?: string[] };

/**
 * The first-level unit a name stands for: in the country given, or, with no country, in the one country that has a unit of that
 * name. "Nairobi County, Kenya" is tried whole and then as "Nairobi County"; the part after a comma is never matched by itself,
 * so "Atlanta, Georgia" is not Georgia.
 */
export function findUnit(name: string, iso3: string | null): UnitSearch {
  const keys = [...new Set([unitKey(name), unitKey(name.split(",")[0])])].filter(Boolean);
  for (const key of keys) {
    if (iso3) {
      const found = within(iso3.toUpperCase(), key);
      if (found.length === 1) return { unit: found[0] };
      if (found.length > 1) return { unit: null, reason: "several" };
      continue;
    }
    const everywhere = Object.keys(UNITS.countries).flatMap((country) => within(country, key));
    if (everywhere.length === 1) return { unit: everywhere[0] };
    if (everywhere.length > 1) return { unit: null, reason: "several", countries: [...new Set(everywhere.map((u) => u.iso3))].sort() };
  }
  return { unit: null, reason: "none" };
}

/** Whether the bundled table has units for the country at all. */
export const hasUnits = (iso3: string | null): boolean => iso3 !== null && Object.hasOwn(UNITS.countries, iso3.toUpperCase());

/** A US state's age shares by the area's name, for a scenario whose area came from the table. */
export function stateShares(iso3: string | null, name: string): [number, number, number] | null {
  return iso3?.toUpperCase() === "USA" ? (STATES.states[name]?.shares ?? null) : null;
}
