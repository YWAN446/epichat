import { plural } from "../../plural";
import { commaInt, fmtValue } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

const days = (n: number) => plural("fr", n, { one: "jour", many: "de jours", other: "jours" });
const years = (n: number) => plural("fr", n, { one: "an", many: "d'années", other: "ans" });
const people = (n: number) => plural("fr", n, { one: "personne", many: "de personnes", other: "personnes" });

export const quantities: Catalogue["quantities"] = {
  units: {
    days: (n: number) => `${fmtValue(n)} ${days(n)}`,
    weeks: (n: number) => `${fmtValue(n)} ${plural("fr", n, { one: "semaine", many: "de semaines", other: "semaines" })}`,
    months: (n: number) => `${fmtValue(n)} ${plural("fr", n, { one: "mois", many: "de mois", other: "mois" })}`,
    years: (n: number) => `${fmtValue(n)} ${years(n)}`,
    percentage: (n: number) => `${fmtValue(n)} %`,
    percent: (n: number) => `${fmtValue(n)} pour cent`,
    year: (n: number) => `${fmtValue(n)} ${years(n)}`,
    people: (n: number) => `${fmtValue(n)} ${people(n)}`,
    "people per day": (n: number) => `${fmtValue(n)} ${people(n)} par jour`,
    "contacts/day": (n: number) => `${fmtValue(n)} ${plural("fr", n, { one: "contact", many: "de contacts", other: "contacts" })} par jour`,
    "per day": (n: number) => `${fmtValue(n)} par jour`,
    "per year": (n: number) => `${fmtValue(n)} par an`,
    "per 1,000 per year": (n: number) => `${fmtValue(n)} pour 1,000 par an`,
    multiplier: (n: number) => `multiplicateur de ${fmtValue(n)}`,
    "coefficient of variation": (n: number) => `coefficient de variation de ${fmtValue(n)}`,
  },
  // the noun agrees with the nearer number, the highest: "de 1 à 1,5 jour"
  ranges: {
    days: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} ${days(max)}`,
    weeks: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} ${plural("fr", max, { one: "semaine", many: "de semaines", other: "semaines" })}`,
    months: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} ${plural("fr", max, { one: "mois", many: "de mois", other: "mois" })}`,
    years: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} ${years(max)}`,
    percentage: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} %`,
    percent: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} pour cent`,
    year: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} ${years(max)}`,
    people: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} ${people(max)}`,
    "people per day": (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} ${people(max)} par jour`,
    "contacts/day": (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} ${plural("fr", max, { one: "contact", many: "de contacts", other: "contacts" })} par jour`,
    "per day": (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} par jour`,
    "per year": (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} par an`,
    "per 1,000 per year": (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} pour 1,000 par an`,
    multiplier: (min: number, max: number) => `multiplicateur de ${fmtValue(min)}–${fmtValue(max)}`,
    "coefficient of variation": (min: number, max: number) => `coefficient de variation de ${fmtValue(min)}–${fmtValue(max)}`,
  },
  distributions: { gamma: "loi gamma", lognormal: "loi log-normale" },
  distributed: (mean: string, distribution: string, sd: number) => `${mean}, ${distribution} (ET ${fmtValue(sd)})`,
  list: (items: string[]) => items.join(", "),
  seedOnDay: (size: string, day: number) => `${size} au jour ${fmtValue(day)}`,
  imports: {
    none: "aucun",
    perDay: (n: number) => `${fmtValue(n)} par jour, venus de l'extérieur`,
    // "tous les" takes the plural, 1.5 included
    oneEvery: (n: number) => `1 tous les ${fmtValue(n)} ${plural("fr", n, { one: "jours", many: "de jours", other: "jours" })}, venu de l'extérieur`,
  },
  population: {
    inBrackets: (value: number, place: string, origin: string) => `${commaInt(value)}, ${place} (${origin})`,
    sourced: (value: number, place: string, origin: string) => `${commaInt(value)}, ${place} ; source : ${origin}`,
  },
  // the country stays in brackets: its name is English for now, and French would put an article before it
  national: {
    agesAndCoverage: (country: string) => `Les âges et la couverture vaccinale sont propres à la zone ; les profils de contact reprennent les chiffres nationaux du pays (${country}).`,
    ages: (country: string) => `Les âges sont propres à la zone ; les profils de contact et la couverture vaccinale reprennent les chiffres nationaux du pays (${country}).`,
    coverage: (country: string) => `La couverture vaccinale est propre à la zone ; les âges et les profils de contact reprennent les chiffres nationaux du pays (${country}).`,
    none: (country: string) => `Les âges, les profils de contact et la couverture vaccinale reprennent les chiffres nationaux du pays (${country}).`,
  },
  networks: { random: "aléatoire", age_structured: "structuré par âge", hybrid: "hybride (ménages, écoles, lieux de travail, communauté)" },
  contactSources: { illustrative: "illustrative par défaut (pas celle d'un pays)", user: "définie par l'utilisateur" },
  fit: {
    attack_rate: (value: string) => `taux d'attaque de ${value}`,
    peak_day: (value: string) => `jour du pic ${value}`,
    peak_infections: (value: string) => `pic d'infectés de ${value}`,
  },
  ageBand: (band: string, percent: number) => `${band} : ${fmtValue(percent)} %`,
  parameterLabels: {
    past_infection: "Immunisés par une infection passée",
    r0: "R₀",
    incubation_days: "Période d'incubation",
    infectious_days: "Période de contagiosité",
    fatality_rate: "Létalité",
    average_contacts_daily: "Contacts par jour",
    immunity_duration: "Durée de l'immunité",
    asymptomatic_fraction: "Part d'asymptomatiques",
  },
};
