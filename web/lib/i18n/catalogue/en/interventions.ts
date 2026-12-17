import { fmtValue } from "../../../sim/pyformat";

// The measures of a scenario, one line each (lib/client/format.ts interventionLines), and their names on the shaded stretches
// of a run's charts (lib/client/spans.ts). A line is a list of parts, each a whole entry, joined by quantities.phrases; a share
// (`share`) is already written as a percentage (quantities.units.percentage), a period (`days`) as quantities.units.days.
export const interventions = {
  /** When a measure acts, in days of the run. */
  window: {
    from: (day: number) => `from day ${fmtValue(day)}`,
    on: (day: number) => `on day ${fmtValue(day)}`,
    days: (start: number, end: number) => `days ${fmtValue(start)}–${fmtValue(end)}`,
    fromTo: (start: number, end: number) => `from day ${fmtValue(start)} to day ${fmtValue(end)}`,
  },
  /** A window from a day or on one day, after the head of a vaccination line or a behaviour response; a stretch of days is a part of its own. */
  withWindow: (text: string, window: string) => `${text} ${window}`,
  vaccination: {
    plain: (coverage: string) => `Vaccination: ${coverage}`,
    campaign: (coverage: string) => `Vaccination campaign: ${coverage}`,
    /** `age` is atBirth, atMonths or atYears. */
    routine: (coverage: string, age: string) => `Routine vaccination: ${coverage} ${age}`,
    coverage: (share: string) => `${share} coverage`,
    cohort: (share: string) => `${share} of each birth cohort`,
    coverageNotSet: "coverage not set",
    atBirth: "at birth",
    // English has written "months" for every count, one included: unchanged here.
    atMonths: (months: number) => `at ${fmtValue(months)} months`,
    atYears: (years: number) => `at ${fmtValue(years)} ${years === 1 ? "year" : "years"}`,
    efficacy: (share: string) => `efficacy ${share}`,
    agesBetween: (min: number, max: number) => `ages ${fmtValue(min)}–${fmtValue(max)}`,
    agesOver: (min: number) => `ages ${fmtValue(min)} and over`,
    agesUnder: (max: number) => `ages under ${fmtValue(max)}`,
    protection: (days: string) => `protection ${days}`,
    allOrNothing: "all-or-nothing",
  },
  treatment: {
    all: "Treatment: all cases",
    share: (share: string) => `Treatment: ${share} of cases`,
    noCapacityLimit: "no capacity limit",
    capacity: (people: number) => `capacity ${fmtValue(people)} people a day`,
    efficacy: (share: string) => `efficacy ${share}`,
    halfWhileWaiting: "half transmissibility while waiting",
    whileWaiting: (factor: number) => `×${fmtValue(factor)} transmissibility while waiting`,
  },
  /** When a treatment or an isolation starts. */
  fromInfectious: "from when they become infectious",
  afterInfectious: (days: string) => `from ${days} after becoming infectious`,
  symptomaticOnly: "symptomatic only",
  testing: {
    everyDay: (share: string) => `Testing: ${share} of people every day`,
    every: (share: string, days: string) => `Testing: ${share} of people every ${days}`,
    positivesTreated: "positives treated",
    positivesTreatedWithEfficacy: (share: string) => `positives treated (efficacy ${share})`,
    sensitivity: (share: string) => `sensitivity ${share}`,
    specificity: (share: string) => `specificity ${share}`,
  },
  isolation: {
    share: (share: string) => `Isolation: ${share} of cases`,
    cuts: (share: string) => `cuts what they pass on by ${share}`,
    passNothing: "they pass on nothing while isolated",
  },
  /** The contacts a contact reduction cuts, by layer; a layer not named here is shown in words (otherContacts). */
  contacts: { all: "All contacts", household: "Household contacts", school: "School contacts", work: "Workplace contacts", community: "Community contacts" },
  otherContacts: (layer: string) => `${layer} contacts`,
  /** `contacts` is one of contacts; `span` is window.fromTo or window.from. */
  contactReduction: (contacts: string, share: string, span: string) => `${contacts} reduced by ${share} ${span}`,
  transmissionReduction: (share: string, span: string) => `Transmission reduced by ${share} ${span}`,
  behaviour: (scale: string, half: string, memoryDays: number) =>
    `Behaviour response: transmission falls by up to ${scale} as infections rise (half of that at ${half} infectious, ${fmtValue(memoryDays)}-day memory)`,
  seasonality: (amplitude: number, shift: number) => `Seasonality: amplitude ${fmtValue(amplitude)}, shift ${fmtValue(shift)}`,
  /** The names of the shaded stretches of a run's charts: a measure, then its days, which stay bare. */
  spans: {
    names: {
      vaccine: "vaccination",
      treatment: "treatment",
      testing: "testing",
      isolation: "isolation",
      contact_reduction: "contact reduction",
      transmission_reduction: "transmission reduction",
      behavior_response: "behaviour response",
    },
    routine: "routine vaccination",
    /** A contact reduction in one setting; a setting not named here is shown by its own name (otherLayer). */
    layers: { household: "contact reduction (household)", school: "contact reduction (school)", work: "contact reduction (work)", community: "contact reduction (community)" },
    otherLayer: (layer: string) => `contact reduction (${layer})`,
    days: (name: string, start: number, end: number) => `${name}, days ${start} to ${end}`,
    day: (name: string, day: number) => `${name}, day ${day}`,
    toTheEnd: (span: string) => `${span} (to the end)`,
  },
};
