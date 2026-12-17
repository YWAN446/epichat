import { plural } from "../../plural";
import { commaInt, fmtValue } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

const days = (n: number) => plural("es", n, { one: "día", many: "de días", other: "días" });
const years = (n: number) => plural("es", n, { one: "año", many: "de años", other: "años" });
const people = (n: number) => plural("es", n, { one: "persona", many: "de personas", other: "personas" });

export const quantities: Catalogue["quantities"] = {
  units: {
    days: (n: number) => `${fmtValue(n)} ${days(n)}`,
    weeks: (n: number) => `${fmtValue(n)} ${plural("es", n, { one: "semana", many: "de semanas", other: "semanas" })}`,
    months: (n: number) => `${fmtValue(n)} ${plural("es", n, { one: "mes", many: "de meses", other: "meses" })}`,
    years: (n: number) => `${fmtValue(n)} ${years(n)}`,
    percentage: (n: number) => `${fmtValue(n)} %`,
    percent: (n: number) => `${fmtValue(n)} por ciento`,
    year: (n: number) => `${fmtValue(n)} ${years(n)}`,
    people: (n: number) => `${fmtValue(n)} ${people(n)}`,
    "people per day": (n: number) => `${fmtValue(n)} ${people(n)} al día`,
    "contacts/day": (n: number) => `${fmtValue(n)} ${plural("es", n, { one: "contacto", many: "de contactos", other: "contactos" })} al día`,
    "per day": (n: number) => `${fmtValue(n)} al día`,
    "per year": (n: number) => `${fmtValue(n)} al año`,
    "per 1,000 per year": (n: number) => `${fmtValue(n)} por 1,000 al año`,
    multiplier: (n: number) => `multiplicador de ${fmtValue(n)}`,
    "coefficient of variation": (n: number) => `coeficiente de variación de ${fmtValue(n)}`,
  },
  // the noun agrees with the nearer number, the highest: "de 0.5 a 1 día"
  ranges: {
    days: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} ${days(max)}`,
    weeks: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} ${plural("es", max, { one: "semana", many: "de semanas", other: "semanas" })}`,
    months: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} ${plural("es", max, { one: "mes", many: "de meses", other: "meses" })}`,
    years: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} ${years(max)}`,
    percentage: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} %`,
    percent: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} por ciento`,
    year: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} ${years(max)}`,
    people: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} ${people(max)}`,
    "people per day": (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} ${people(max)} al día`,
    "contacts/day": (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} ${plural("es", max, { one: "contacto", many: "de contactos", other: "contactos" })} al día`,
    "per day": (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} al día`,
    "per year": (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} al año`,
    "per 1,000 per year": (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} por 1,000 al año`,
    multiplier: (min: number, max: number) => `multiplicador de ${fmtValue(min)}–${fmtValue(max)}`,
    "coefficient of variation": (min: number, max: number) => `coeficiente de variación de ${fmtValue(min)}–${fmtValue(max)}`,
  },
  distributions: { gamma: "distribución gamma", lognormal: "distribución log-normal" },
  distributed: (mean: string, distribution: string, sd: number) => `${mean}, ${distribution} (DE ${fmtValue(sd)})`,
  list: (items: string[]) => items.join(", "),
  seedOnDay: (size: string, day: number) => `${size} el día ${fmtValue(day)}`,
  imports: {
    none: "ninguno",
    perDay: (n: number) => `${fmtValue(n)} al día, del exterior`,
    oneEvery: (n: number) => `1 cada ${fmtValue(n)} ${days(n)}, del exterior`,
  },
  population: {
    inBrackets: (value: number, place: string, origin: string) => `${commaInt(value)}, ${place} (${origin})`,
    sourced: (value: number, place: string, origin: string) => `${commaInt(value)}, ${place}; fuente: ${origin}`,
  },
  national: {
    agesAndCoverage: (country: string) => `Las edades y la cobertura de vacunación son las de la zona; los patrones de contacto son las cifras nacionales de ${country}.`,
    ages: (country: string) => `Las edades son las de la zona; los patrones de contacto y la cobertura de vacunación son las cifras nacionales de ${country}.`,
    coverage: (country: string) => `La cobertura de vacunación es la de la zona; las edades y los patrones de contacto son las cifras nacionales de ${country}.`,
    none: (country: string) => `Las edades, los patrones de contacto y la cobertura de vacunación son las cifras nacionales de ${country}.`,
  },
  networks: { random: "aleatoria", age_structured: "estructurada por edad", hybrid: "híbrida (hogares, escuelas, lugares de trabajo, comunidad)" },
  contactSources: { illustrative: "ilustrativa por defecto (no la de un país)", user: "definida por el usuario" },
  fit: {
    attack_rate: (value: string) => `tasa de ataque del ${value}`,
    peak_day: (value: string) => `día del pico ${value}`,
    peak_infections: (value: string) => `pico de infectados de ${value}`,
  },
  ageBand: (band: string, percent: number) => `${band}: ${fmtValue(percent)} %`,
  parameterLabels: {
    past_infection: "Inmunes por infección previa",
    r0: "R₀",
    incubation_days: "Período de incubación",
    infectious_days: "Período infeccioso",
    fatality_rate: "Letalidad",
    average_contacts_daily: "Contactos al día",
    immunity_duration: "Duración de la inmunidad",
    asymptomatic_fraction: "Proporción de asintomáticos",
  },
};
