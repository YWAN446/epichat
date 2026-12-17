import { commaInt, fmtValue } from "../../../sim/pyformat";

// English has written a period's noun in the singular for exactly 1 ("1 day", "0.9999 days"), as here; the platform's plural
// rules round to three decimals first.
const period = (n: number, one: string, other: string) => `${fmtValue(n)} ${n === 1 ? one : other}`;

/**
 * A value in each unit EpiChat's data names (data/disease_db.json, data/param_registry.json, and the periods the code
 * passes), by the unit's name. A share (0.15) is shown as a percentage (15%); a dimensionless value is a number alone; a
 * unit not named here is shown as it is, after the number.
 */
const units = {
  days: (n: number) => period(n, "day", "days"),
  weeks: (n: number) => period(n, "week", "weeks"),
  months: (n: number) => period(n, "month", "months"),
  years: (n: number) => period(n, "year", "years"),
  percentage: (n: number) => `${fmtValue(n)}%`,
  // English has written the units below as the data names them, whatever the count ("1 people"): unchanged here.
  percent: (n: number) => `${fmtValue(n)} percent`,
  year: (n: number) => `${fmtValue(n)} year`,
  people: (n: number) => `${fmtValue(n)} people`,
  "people per day": (n: number) => `${fmtValue(n)} people per day`,
  "contacts/day": (n: number) => `${fmtValue(n)} contacts/day`,
  "per day": (n: number) => `${fmtValue(n)} per day`,
  "per year": (n: number) => `${fmtValue(n)} per year`,
  "per 1,000 per year": (n: number) => `${fmtValue(n)} per 1,000 per year`,
  multiplier: (n: number) => `${fmtValue(n)} multiplier`,
  "coefficient of variation": (n: number) => `${fmtValue(n)} coefficient of variation`,
};

/** From the lowest to the highest value, the unit once at the end: English writes the unit as the data names it. */
const ranges = {
  days: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} days`,
  weeks: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} weeks`,
  months: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} months`,
  years: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} years`,
  percentage: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)}%`,
  percent: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} percent`,
  year: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} year`,
  people: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} people`,
  "people per day": (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} people per day`,
  "contacts/day": (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} contacts/day`,
  "per day": (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} per day`,
  "per year": (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} per year`,
  "per 1,000 per year": (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} per 1,000 per year`,
  multiplier: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} multiplier`,
  "coefficient of variation": (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} coefficient of variation`,
} satisfies Record<keyof typeof units, (min: number, max: number) => string>;

// Values with their units, and the words around them, as the Dashboard and the report show them (lib/client/format.ts).
export const quantities = {
  units,
  ranges,
  /** A period's distribution by Starsim's name; one not named here is shown by its own name. */
  distributions: { gamma: "gamma", lognormal: "lognormal" },
  /** `mean` is units.days; `distribution` is one of distributions; `sd` is in days. */
  distributed: (mean: string, distribution: string, sd: number) => `${mean}, ${distribution} (sd ${fmtValue(sd)})`,
  /** The parts of a list, each whole: an age structure's bands, the parts of an intervention's line. */
  list: (items: string[]) => items.join(", "),
  /** The initial infections when they start on a later day; `size` is people (units.people) or a share (units.percentage). */
  seedOnDay: (size: string, day: number) => `${size} on day ${fmtValue(day)}`,
  /** Infections brought in from outside: a number a day, or one every so many days below one a day. */
  imports: {
    none: "none",
    perDay: (n: number) => `${fmtValue(n)} a day, from outside`,
    oneEvery: (days: number) => `1 every ${fmtValue(days)} days, from outside`,
  },
  /** The population, its place and where it came from; `sourced` when the source's title has brackets of its own. */
  population: {
    inBrackets: (value: number, place: string, origin: string) => `${commaInt(value)}, ${place} (${origin})`,
    sourced: (value: number, place: string, origin: string) => `${commaInt(value)}, ${place}; source: ${origin}`,
  },
  /** What stays national in an area smaller than a country, by what is the area's own. */
  national: {
    agesAndCoverage: (country: string) => `The ages and vaccination coverage are the area's own; contact patterns are ${country}'s national figures.`,
    ages: (country: string) => `The ages are the area's own; contact patterns and vaccination coverage are ${country}'s national figures.`,
    coverage: (country: string) => `The vaccination coverage is the area's own; ages and contact patterns are ${country}'s national figures.`,
    none: (country: string) => `Ages, contact patterns and vaccination coverage are ${country}'s national figures.`,
  },
  /** The contact network by its type; one not named here is shown by its own name. */
  networks: { random: "random", age_structured: "age-structured", hybrid: "hybrid (households, schools, workplaces, community)" },
  /** A contact matrix that is not a published one (Prem 2021 or 2017, and the country, are named as they are). */
  contactSources: { illustrative: "illustrative default (not a country's)", user: "user-set" },
  /** A fit's target and the value asked for, already written in its unit. */
  fit: {
    attack_rate: (value: string) => `attack rate ${value}`,
    peak_day: (value: string) => `peak day ${value}`,
    peak_infections: (value: string) => `peak infected ${value}`,
  },
  /** One band of an age structure ("0–17") and its share of the population in percent. */
  ageBand: (band: string, percent: number) => `${band}: ${fmtValue(percent)}%`,
  /** The parameters of the disease database, by their key; one not named here is shown as its key in words. */
  parameterLabels: {
    past_infection: "Immune from past infection",
    r0: "R₀",
    incubation_days: "Incubation period",
    infectious_days: "Infectious period",
    fatality_rate: "Case fatality",
    average_contacts_daily: "Contacts per day",
    immunity_duration: "Immunity duration",
    asymptomatic_fraction: "Asymptomatic share",
  },
};
