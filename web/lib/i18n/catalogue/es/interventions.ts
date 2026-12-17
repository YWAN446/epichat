import { plural } from "../../plural";
import { fmtValue } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

const years = (n: number) => plural("es", n, { one: "año", many: "de años", other: "años" });

export const interventions: Catalogue["interventions"] = {
  window: {
    from: (day: number) => `desde el día ${fmtValue(day)}`,
    on: (day: number) => `el día ${fmtValue(day)}`,
    days: (start: number, end: number) => `días ${fmtValue(start)}–${fmtValue(end)}`,
    fromTo: (start: number, end: number) => `del día ${fmtValue(start)} al día ${fmtValue(end)}`,
  },
  withWindow: (text: string, window: string) => `${text}, ${window}`,
  vaccination: {
    plain: (coverage: string) => `Vacunación: ${coverage}`,
    campaign: (coverage: string) => `Campaña de vacunación: ${coverage}`,
    routine: (coverage: string, age: string) => `Vacunación de rutina: ${coverage} ${age}`,
    coverage: (share: string) => `cobertura del ${share}`,
    cohort: (share: string) => `${share} de cada cohorte de nacimientos`,
    coverageNotSet: "cobertura sin definir",
    atBirth: "al nacer",
    atMonths: (months: number) => `a la edad de ${fmtValue(months)} ${plural("es", months, { one: "mes", many: "de meses", other: "meses" })}`,
    atYears: (n: number) => `a la edad de ${fmtValue(n)} ${years(n)}`,
    efficacy: (share: string) => `eficacia del ${share}`,
    agesBetween: (min: number, max: number) => `de ${fmtValue(min)} a ${fmtValue(max)} ${years(max)}`,
    agesOver: (min: number) => `de ${fmtValue(min)} ${years(min)} o más`,
    agesUnder: (max: number) => `menores de ${fmtValue(max)} ${years(max)}`,
    protection: (days: string) => `protección de ${days}`,
    allOrNothing: "todo o nada",
  },
  treatment: {
    all: "Tratamiento: todos los casos",
    share: (share: string) => `Tratamiento: ${share} de los casos`,
    noCapacityLimit: "sin límite de capacidad",
    capacity: (n: number) => `capacidad de ${fmtValue(n)} ${plural("es", n, { one: "persona", many: "de personas", other: "personas" })} al día`,
    efficacy: (share: string) => `eficacia del ${share}`,
    halfWhileWaiting: "transmisibilidad reducida a la mitad mientras esperan el tratamiento",
    whileWaiting: (factor: number) => `transmisibilidad ×${fmtValue(factor)} mientras esperan el tratamiento`,
  },
  fromInfectious: "desde que se vuelven infecciosos",
  afterInfectious: (days: string) => `a partir de ${days} después de volverse infecciosos`,
  symptomaticOnly: "solo sintomáticos",
  testing: {
    everyDay: (share: string) => `Pruebas: ${share} de las personas cada día`,
    every: (share: string, days: string) => `Pruebas: ${share} de las personas cada ${days}`,
    positivesTreated: "los positivos reciben tratamiento",
    positivesTreatedWithEfficacy: (share: string) => `los positivos reciben tratamiento (eficacia del ${share})`,
    sensitivity: (share: string) => `sensibilidad del ${share}`,
    specificity: (share: string) => `especificidad del ${share}`,
  },
  isolation: {
    share: (share: string) => `Aislamiento: ${share} de los casos`,
    cuts: (share: string) => `reduce en un ${share} lo que transmiten`,
    passNothing: "no transmiten nada mientras están aislados",
  },
  contacts: { all: "Todos los contactos", household: "Contactos en el hogar", school: "Contactos en la escuela", work: "Contactos en el trabajo", community: "Contactos en la comunidad" },
  otherContacts: (layer: string) => `Contactos (${layer})`,
  contactReduction: (contacts: string, share: string, span: string) => `${contacts} reducidos en un ${share} ${span}`,
  transmissionReduction: (share: string, span: string) => `Transmisión reducida en un ${share} ${span}`,
  behaviour: (scale: string, half: string, memoryDays: number) =>
    `Respuesta conductual: la transmisión baja hasta un ${scale} a medida que aumentan las infecciones (la mitad de esa reducción con un ${half} de infecciosos, memoria de ${fmtValue(memoryDays)} ${plural("es", memoryDays, { one: "día", many: "de días", other: "días" })})`,
  seasonality: (amplitude: number, shift: number) => `Estacionalidad: amplitud ${fmtValue(amplitude)}, desfase ${fmtValue(shift)}`,
  spans: {
    names: {
      vaccine: "vacunación",
      treatment: "tratamiento",
      testing: "pruebas",
      isolation: "aislamiento",
      contact_reduction: "reducción de contactos",
      transmission_reduction: "reducción de la transmisión",
      behavior_response: "respuesta conductual",
    },
    routine: "vacunación de rutina",
    layers: { household: "reducción de contactos (hogar)", school: "reducción de contactos (escuela)", work: "reducción de contactos (trabajo)", community: "reducción de contactos (comunidad)" },
    otherLayer: (layer: string) => `reducción de contactos (${layer})`,
    days: (name: string, start: number, end: number) => `${name}, días ${start} a ${end}`,
    day: (name: string, day: number) => `${name}, día ${day}`,
    toTheEnd: (span: string) => `${span} (hasta el final)`,
  },
};
