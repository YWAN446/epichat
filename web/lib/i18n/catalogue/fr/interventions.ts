import { plural } from "../../plural";
import { fmtValue } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

const years = (n: number) => plural("fr", n, { one: "an", many: "d'années", other: "ans" });

export const interventions: Catalogue["interventions"] = {
  window: {
    from: (day: number) => `à partir du jour ${fmtValue(day)}`,
    on: (day: number) => `le jour ${fmtValue(day)}`,
    days: (start: number, end: number) => `jours ${fmtValue(start)} à ${fmtValue(end)}`,
    fromTo: (start: number, end: number) => `du jour ${fmtValue(start)} au jour ${fmtValue(end)}`,
  },
  withWindow: (text: string, window: string) => `${text}, ${window}`,
  vaccination: {
    plain: (coverage: string) => `Vaccination : ${coverage}`,
    campaign: (coverage: string) => `Campagne de vaccination : ${coverage}`,
    routine: (coverage: string, age: string) => `Vaccination systématique : ${coverage} ${age}`,
    coverage: (share: string) => `couverture de ${share}`,
    cohort: (share: string) => `${share} de chaque cohorte de naissances`,
    coverageNotSet: "couverture non définie",
    atBirth: "à la naissance",
    atMonths: (months: number) => `à ${fmtValue(months)} ${plural("fr", months, { one: "mois", many: "de mois", other: "mois" })}`,
    atYears: (n: number) => `à ${fmtValue(n)} ${years(n)}`,
    efficacy: (share: string) => `efficacité de ${share}`,
    agesBetween: (min: number, max: number) => `de ${fmtValue(min)} à ${fmtValue(max)} ${years(max)}`,
    agesOver: (min: number) => `${fmtValue(min)} ${years(min)} et plus`,
    agesUnder: (max: number) => `moins de ${fmtValue(max)} ${years(max)}`,
    protection: (days: string) => `protection de ${days}`,
    allOrNothing: "tout ou rien",
  },
  treatment: {
    all: "Traitement : tous les cas",
    share: (share: string) => `Traitement : ${share} des cas`,
    noCapacityLimit: "sans limite de capacité",
    capacity: (n: number) => `capacité de ${fmtValue(n)} ${plural("fr", n, { one: "personne", many: "de personnes", other: "personnes" })} par jour`,
    efficacy: (share: string) => `efficacité de ${share}`,
    halfWhileWaiting: "transmissibilité réduite de moitié en attendant le traitement",
    whileWaiting: (factor: number) => `transmissibilité ×${fmtValue(factor)} en attendant le traitement`,
  },
  fromInfectious: "dès qu'ils deviennent infectieux",
  afterInfectious: (days: string) => `à partir de ${days} après être devenus infectieux`,
  symptomaticOnly: "symptomatiques uniquement",
  testing: {
    everyDay: (share: string) => `Dépistage : ${share} des personnes chaque jour`,
    every: (share: string, days: string) => `Dépistage : ${share} des personnes tous les ${days}`,
    positivesTreated: "positifs traités",
    positivesTreatedWithEfficacy: (share: string) => `positifs traités (efficacité de ${share})`,
    sensitivity: (share: string) => `sensibilité de ${share}`,
    specificity: (share: string) => `spécificité de ${share}`,
  },
  isolation: {
    share: (share: string) => `Isolement : ${share} des cas`,
    cuts: (share: string) => `transmission réduite de ${share} pendant l'isolement`,
    passNothing: "aucune transmission pendant l'isolement",
  },
  contacts: { all: "Tous les contacts", household: "Contacts au sein du ménage", school: "Contacts à l'école", work: "Contacts au travail", community: "Contacts dans la communauté" },
  otherContacts: (layer: string) => `Contacts (${layer})`,
  contactReduction: (contacts: string, share: string, span: string) => `${contacts} réduits de ${share} ${span}`,
  transmissionReduction: (share: string, span: string) => `Transmission réduite de ${share} ${span}`,
  behaviour: (scale: string, half: string, memoryDays: number) =>
    `Réponse comportementale : la transmission baisse jusqu'à ${scale} quand les infections augmentent (moitié de cette baisse à ${half} d'infectieux, mémoire de ${fmtValue(memoryDays)} ${plural("fr", memoryDays, { one: "jour", many: "de jours", other: "jours" })})`,
  seasonality: (amplitude: number, shift: number) => `Saisonnalité : amplitude ${fmtValue(amplitude)}, décalage ${fmtValue(shift)}`,
  spans: {
    names: {
      vaccine: "vaccination",
      treatment: "traitement",
      testing: "dépistage",
      isolation: "isolement",
      contact_reduction: "réduction des contacts",
      transmission_reduction: "réduction de la transmission",
      behavior_response: "réponse comportementale",
    },
    routine: "vaccination systématique",
    layers: { household: "réduction des contacts (ménage)", school: "réduction des contacts (école)", work: "réduction des contacts (travail)", community: "réduction des contacts (communauté)" },
    otherLayer: (layer: string) => `réduction des contacts (${layer})`,
    days: (name: string, start: number, end: number) => `${name}, jours ${start} à ${end}`,
    day: (name: string, day: number) => `${name}, jour ${day}`,
    toTheEnd: (span: string) => `${span} (jusqu'à la fin)`,
  },
};
