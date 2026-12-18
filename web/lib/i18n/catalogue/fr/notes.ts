import { plural } from "../../plural";
import { commaInt, fmtValue } from "../../../sim/pyformat";
import type { Catalogue } from "../en";
import { quantities } from "./quantities";

// The parameters by the names the screen gives them; a value with its unit beside the name, so that no noun agrees with a
// number written by the caller.
const label = quantities.parameterLabels;
const personnes = (n: number) => plural("fr", n, { one: "personne", many: "de personnes", other: "personnes" });
const infections = (n: number) => plural("fr", n, { one: "infection", many: "d'infections", other: "infections" });
const jours = (n: number) => plural("fr", n, { one: "jour", many: "de jours", other: "jours" });
// the source in the brackets, so that the sentence closes after its address
const outside = (named: string, disease: string, range: string, source: string) => `${named}, hors de la fourchette de la littérature (${disease} : ${range} ; source : ${source}).`;
const seedMakes = (made: number, inFirst: string) => `Ces infections initiales causent environ ${commaInt(made)} ${infections(made)} ${inFirst}, avant même que la flambée ne progresse`;
const startsAbove = "le modèle commence donc au-dessus des décomptes, et l'ajustement peut alors maintenir le début au jour 0 ou donner un R₀ trop bas";
const rise = "Les décomptes montent jusqu'à un pic puis redescendent, et jusqu'au pic ils totalisent";
const poor = "l'ajustement peut suivre la montée ou la descente, mais pas les deux, et il sera médiocre";
const notDown = "Le taux de déclaration est ajusté, mais les décomptes ne se terminent pas nettement en dessous de leur pic";
const sameCounts =
  "Les décomptes ne renseignent sur la part déclarée que là où la flambée recule faute de personnes susceptibles : avant cela, une grande flambée déclarée à un taux bas et une petite flambée déclarée à un taux élevé donnent les mêmes décomptes";
const noMatrix = "Il n'existe pas de matrice de contacts pour ce lieu";

export const notes: Catalogue["notes"] = {
  sentences: (items: string[]) => items.join(" "),
  literature: {
    r0: (value: string, disease: string, range: string, source: string) => outside(`${label.r0} ≈ ${value}`, disease, range, source),
    infectiousPeriod: (value: string, disease: string, range: string, source: string) => outside(`${label.infectious_days} (jours) : ${value}`, disease, range, source),
    incubationPeriod: (value: string, disease: string, range: string, source: string) => outside(`${label.incubation_days} (jours) : ${value}`, disease, range, source),
    fatalityPercent: (value: string, disease: string, range: string, source: string) => outside(`${label.fatality_rate} : ${value} %`, disease, `${range} %`, source),
    fatalityShare: (value: string, disease: string, range: string, source: string) => outside(`${label.fatality_rate} : ${value}`, disease, range, source),
    contacts: (value: string, disease: string, range: string, source: string) => outside(`${label.average_contacts_daily} : ${value}`, disease, range, source),
    immunityDuration: (value: string, disease: string, range: string, source: string) => outside(`${label.immunity_duration} (jours) : ${value}`, disease, range, source),
    asymptomaticPercent: (value: string, disease: string, range: string, source: string) => outside(`${label.asymptomatic_fraction} : ${value}`, disease, `${range} %`, source),
    asymptomaticFraction: (value: string, disease: string, range: string, source: string) => outside(`${label.asymptomatic_fraction} : ${value}`, disease, range, source),
    asymptomaticInUnit: (value: string, disease: string, range: string, unit: string, source: string) => outside(`${label.asymptomatic_fraction} : ${value}`, disease, `${range} ${unit}`, source),
  },
  seedAbove: {
    fitted: (people: number) =>
      `Le jour où commencent les décomptes est ajusté : la simulation commence donc avec ses infections initiales (${commaInt(people)} ${personnes(people)}) et l'ajustement place les décomptes à un jour ultérieur.`,
    inFirst: { day: "au cours du premier jour", week: "au cours de la première semaine", days: (days: number) => `au cours des ${commaInt(days)} premiers jours` },
    makes: {
      atRate: {
        first: (made: number, inFirst: string, count: number, infected: number) =>
          `${seedMakes(made, inFirst)}, et le premier décompte est de ${fmtValue(count)}, soit environ ${commaInt(infected)} ${infections(infected)} au taux de déclaration indiqué : ${startsAbove}.`,
        aboveZero: (made: number, inFirst: string, count: number, infected: number) =>
          `${seedMakes(made, inFirst)}, et le premier décompte supérieur à zéro est de ${fmtValue(count)}, soit environ ${commaInt(infected)} ${infections(infected)} au taux de déclaration indiqué : ${startsAbove}.`,
      },
      allReported: {
        first: (made: number, inFirst: string, count: number) => `${seedMakes(made, inFirst)}, et le premier décompte est de ${fmtValue(count)} : ${startsAbove}.`,
        aboveZero: (made: number, inFirst: string, count: number) => `${seedMakes(made, inFirst)}, et le premier décompte supérieur à zéro est de ${fmtValue(count)} : ${startsAbove}.`,
      },
      rateFitted: {
        first: (made: number, inFirst: string, count: number) => `${seedMakes(made, inFirst)}, et le premier décompte est de ${fmtValue(count)} : ${startsAbove} ou un taux de déclaration trop bas.`,
        aboveZero: (made: number, inFirst: string, count: number) =>
          `${seedMakes(made, inFirst)}, et le premier décompte supérieur à zéro est de ${fmtValue(count)} : ${startsAbove} ou un taux de déclaration trop bas.`,
      },
    },
    setSeed: "Fixez les infections initiales aux premiers cas de la flambée (1 si vous ne les connaissez pas).",
  },
  turn: {
    rise: {
      atRate: {
        someImmune: (infected: number, share: string, people: number) =>
          `${rise} ${commaInt(infected)} ${infections(infected)} au taux de déclaration indiqué : ${share} des ${commaInt(people)} ${personnes(people)} susceptibles au départ.`,
        noneImmune: (infected: number, share: string, people: number) =>
          `${rise} ${commaInt(infected)} ${infections(infected)} au taux de déclaration indiqué : ${share} des ${commaInt(people)} ${personnes(people)}, toutes susceptibles au départ.`,
      },
      allReported: {
        someImmune: (infected: number, share: string, people: number) =>
          `${rise} ${commaInt(infected)} ${infections(infected)} en comptant chaque infection comme déclarée : ${share} des ${commaInt(people)} ${personnes(people)} susceptibles au départ.`,
        noneImmune: (infected: number, share: string, people: number) =>
          `${rise} ${commaInt(infected)} ${infections(infected)} en comptant chaque infection comme déclarée : ${share} des ${commaInt(people)} ${personnes(people)}, toutes susceptibles au départ.`,
      },
    },
    turnsDown: (share: string, r: string, days: number) =>
      `Rien dans ce scénario ne change pendant la période des décomptes : la flambée du modèle ne recule donc que lorsque les personnes susceptibles viennent à manquer, et une flambée qui recule avec ${share} d'entre elles infectées a au départ un nombre de reproduction d'environ ${r}, qui met ${commaInt(days)} ${jours(days)} ou plus à doubler.`,
    climb: {
      week: (from: number, peak: number, days: number) => `Les décomptes sont passés de ${fmtValue(from)} à ${fmtValue(peak)} par semaine en ${days} ${jours(days)} : ${poor}.`,
      perDays: (from: number, peak: number, step: number, days: number) =>
        `Les décomptes sont passés de ${fmtValue(from)} à ${fmtValue(peak)} par période de ${commaInt(step)} jours en ${days} ${jours(days)} : ${poor}.`,
      addedUp: (from: number, peak: number, step: number, counts: number, days: number) =>
        `Les décomptes sont passés de ${fmtValue(from)} à ${fmtValue(peak)} par période de ${commaInt(step)} jours (${commaInt(counts)} décomptes additionnés) en ${days} ${jours(days)} : ${poor}.`,
    },
    missing: {
      atRate: "Ce qui peut manquer : des personnes immunisées au départ (par une infection passée ou par la vaccination), un taux de déclaration plus bas que celui indiqué, ou la mesure qui a fait reculer la flambée (une intervention avec son jour de début).",
      allReported: "Ce qui peut manquer : des personnes immunisées au départ (par une infection passée ou par la vaccination), un taux de déclaration inférieur à 1, ou la mesure qui a fait reculer la flambée (une intervention avec son jour de début).",
    },
    riseAlone: "Pour le R₀ de la seule montée, n'utilisez que les décomptes jusqu'au pic.",
  },
  rate: {
    end: {
      underTwoWeeks: `${notDown} (ils couvrent moins de deux semaines).`,
      underTwoSpans: (days: number) => `${notDown} (ils couvrent moins de deux périodes de ${commaInt(days)} jours).`,
      underTwo: `${notDown} (il y a moins de deux décomptes).`,
      lastTwoWeeks: (share: string) => `${notDown} (la moyenne des deux dernières semaines est de ${share} du pic).`,
      lastTwoSpans: (days: number, share: string) => `${notDown} (la moyenne des deux dernières périodes de ${commaInt(days)} jours est de ${share} du pic).`,
      lastTwo: (share: string) => `${notDown} (la moyenne des deux derniers décomptes est de ${share} du pic).`,
    },
    matched: {
      seed: `${sameCounts}, les infections initiales étant ajustées pour y correspondre.`,
      start: `${sameCounts}, le jour où commencent les décomptes étant ajusté pour y correspondre.`,
    },
    anywhere: "Le taux ajusté peut alors aboutir à n'importe quelle valeur, y compris à la plus basse que permet la recherche, avec la majeure partie de la population infectée.",
    giveRate: "Indiquez un taux de déclaration (1 compte chaque infection comme déclarée) sans l'ajuster, et n'ajustez le taux que sur des décomptes qui couvrent la descente.",
  },
  diseaseDeathsOnly: "Les décès de cette simulation ne sont que les décès dus à la maladie ; ceux de toutes causes, maladie comprise, ne figurent dans aucun graphique.",
  late: {
    treatment: (delay: number, infectious: number) =>
      `Le traitement commence ${delay} ${jours(delay)} après qu'une personne est devenue infectieuse, mais la période de contagiosité dure en moyenne ${infectious} ${jours(infectious)} : la plupart des personnes guérissent avant, il change donc peu de chose. Un délai plus court lui permettrait d'agir.`,
    isolation: (delay: number, infectious: number) =>
      `L'isolement commence ${delay} ${jours(delay)} après qu'une personne est devenue infectieuse, mais la période de contagiosité dure en moyenne ${infectious} ${jours(infectious)} : la plupart des personnes guérissent avant, il change donc peu de chose. Un délai plus court lui permettrait d'agir.`,
  },
  keptBeta: {
    reference: (from: number, to: number) => `L'application de cette référence a conservé le taux de transmission (β) : le R₀ est donc passé de ${from} à ${to}.`,
    web: (from: number, to: number) => `L'application de ces valeurs trouvées sur le web a conservé le taux de transmission (β) : le R₀ est donc passé de ${from} à ${to}.`,
    referenceLost: (r0: string) => `La référence de R₀ choisie plus tôt (${r0}) ne s'applique plus.`,
    webLost: (r0: string) => `Le R₀ de la source web confirmé plus tôt (${r0}) ne s'applique plus.`,
    setByReference: "Pour le fixer, demandez un R₀ ou choisissez de nouveau une référence de R₀.",
    setByWeb: "Pour le fixer, demandez un R₀ ou redonnez le R₀ des valeurs trouvées sur le web.",
  },
  fitEnded: {
    fit: (fit: string, lever: string, value: number) =>
      `Ce changement des interventions a mis fin à l'ajustement (${fit}) et a conservé la valeur ajustée (${lever} : ${fmtValue(value)}) : la prochaine simulation montre donc le changement par rapport à la simulation de référence ajustée.`,
    fitAgain: "Pour ajuster de nouveau avec le changement en place, redemandez l'ajustement.",
    calibration: (found: string) =>
      `Ce changement des interventions a mis fin à la calibration et a conservé ce qu'elle a trouvé (${found}) : la prochaine simulation montre donc le changement par rapport à la simulation de référence calibrée.`,
    calibrationAgain: "Pour ajuster de nouveau avec le changement en place, redemandez la calibration (ce qui convient si la mesure était en place pendant que les cas étaient comptés).",
    levers: { beta: "taux de transmission", network_beta: "multiplicateur du réseau", rel_sus_cv: "variation de la susceptibilité", behavior_response: "réponse comportementale" },
  },
  areaLarger: (area: string, population: number, country: string, countryPopulation: number) =>
    `La population de la zone (${area} : ${commaInt(population)}) est supérieure à celle du pays (${country} : ${commaInt(countryPopulation)}) ; vérifiez ce chiffre.`,
  noMatrix: {
    backToDefault: (country: string) =>
      `${noMatrix} : les contacts par âge reviennent donc à la matrice d'illustration par défaut (auparavant ceux d'un autre pays : ${country}), avec les âges propres au lieu.`,
    keptByHand: `${noMatrix} : les contacts par âge restent ceux définis dans la conversation, avec les âges propres au lieu.`,
    keptDefault: `${noMatrix} : les contacts par âge restent ceux de la matrice d'illustration par défaut, avec les âges propres au lieu.`,
  },
  heldForChoice: "Pas encore simulé : les cas initiaux sont moins nombreux que les personnes représentées par un agent, EpiChat vous demande donc comment les simuler.",
};
