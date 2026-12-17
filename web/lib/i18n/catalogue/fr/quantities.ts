import { plural } from "../../plural";
import { commaInt, fmtValue } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

const days = (n: number) => plural("fr", n, { one: "jour", many: "de jours", other: "jours" });
const months = (n: number) => plural("fr", n, { one: "mois", many: "de mois", other: "mois" });
const years = (n: number) => plural("fr", n, { one: "an", many: "d'années", other: "ans" });
const people = (n: number) => plural("fr", n, { one: "personne", many: "de personnes", other: "personnes" });
const contacts = (n: number) => plural("fr", n, { one: "contact", many: "de contacts", other: "contacts" });

export const quantities: Catalogue["quantities"] = {
  units: {
    days: (n: number) => `${fmtValue(n)} ${days(n)}`,
    months: (n: number) => `${fmtValue(n)} ${months(n)}`,
    years: (n: number) => `${fmtValue(n)} ${years(n)}`,
    percentage: (n: number) => `${fmtValue(n)} %`,
    people: (n: number) => `${fmtValue(n)} ${people(n)}`,
    "contacts/day": (n: number) => `${fmtValue(n)} ${contacts(n)} par jour`,
    "per year": (n: number) => `${fmtValue(n)} par an`,
    "per 1,000 per year": (n: number) => `${fmtValue(n)} pour 1,000 par an`,
  },
  // the noun agrees with the nearer number, the highest: "de 1 à 1,5 jour"
  ranges: {
    days: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} ${days(max)}`,
    months: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} ${months(max)}`,
    years: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} ${years(max)}`,
    percentage: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} %`,
    people: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} ${people(max)}`,
    "contacts/day": (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} ${contacts(max)} par jour`,
    "per year": (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} par an`,
    "per 1,000 per year": (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} pour 1,000 par an`,
  },
  distributions: { gamma: "loi gamma", lognormal: "loi log-normale" },
  distributed: (mean: string, distribution: string, sd: number) => `${mean}, ${distribution} (ET ${fmtValue(sd)})`,
  names: (items: string[]) => items.join(", "),
  phrases: (items: string[]) => items.join(", "),
  seedOnDay: (size: string, day: number) => `${size} au jour ${fmtValue(day)}`,
  imports: {
    none: "aucun",
    perDay: (n: number) => `${fmtValue(n)} par jour, ${plural("fr", n, { one: "venu", other: "venus" })} de l'extérieur`,
    // "tous les" takes the plural, 1.5 included
    oneEvery: (n: number) => `1 tous les ${fmtValue(n)} ${plural("fr", n, { one: "jours", many: "de jours", other: "jours" })}, venu de l'extérieur`,
  },
  population: {
    inBrackets: (value: number, place: string, origin: string) => `${commaInt(value)}, ${place} (${origin})`,
    sourced: (value: number, place: string, origin: string) => `${commaInt(value)}, ${place} ; source : ${origin}`,
    areaIn: (area: string, country: string) => `${area}, ${country}`,
  },
  // the country stays in brackets: French puts an article before a country's name, which depends on the name (au Kenya, aux États-Unis)
  national: {
    agesAndCoverage: (country: string) => `Les âges et la couverture vaccinale sont propres à la zone ; les profils de contact reprennent les chiffres nationaux du pays (${country}).`,
    ages: (country: string) => `Les âges sont propres à la zone ; les profils de contact et la couverture vaccinale reprennent les chiffres nationaux du pays (${country}).`,
    coverage: (country: string) => `La couverture vaccinale est propre à la zone ; les âges et les profils de contact reprennent les chiffres nationaux du pays (${country}).`,
    none: (country: string) => `Les âges, les profils de contact et la couverture vaccinale reprennent les chiffres nationaux du pays (${country}).`,
  },
  networks: { random: "aléatoire", age_structured: "structuré par âge", hybrid: "hybride (ménages, écoles, lieux de travail, communauté)" },
  contactSources: { illustrative: "par défaut, à titre d'illustration (pas celle d'un pays)", user: "définie dans la conversation" },
  fit: {
    attack_rate: (value: string) => `taux d'attaque de ${value}`,
    peak_day: (value: string) => `pic au jour ${value}`,
    peak_infections: (value: string) => `pic d'infectés de ${value}`,
  },
  fitTargets: { attack_rate: "taux d'attaque", peak_day: "jour du pic", peak_infections: "pic d'infectés" },
  ageBand: (band: string, percent: number) => `${band} : ${fmtValue(percent)} %`,
  parameterLabels: {
    past_infection: "Immunisés par une infection passée",
    r0: "R₀",
    incubation_days: "Période d'incubation",
    infectious_days: "Période de contagiosité",
    fatality_rate: "Létalité",
    average_contacts_daily: "Contacts par jour",
    immunity_duration: "Durée de l'immunité",
    asymptomatic_fraction: "Proportion d'asymptomatiques",
  },
};
