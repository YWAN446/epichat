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
const outside = (named: string, disease: string, range: string, source: string) => `${named}, hors de la fourchette de la littérature (${disease} : ${range} ; source : ${source}).`;
const seedMakes = (made: number, inFirst: string) => `Ces infections initiales causent environ ${commaInt(made)} ${infections(made)} ${inFirst}, avant même que la flambée ne progresse`;
const startsAbove = "le modèle commence donc au-dessus des décomptes, et l'ajustement peut alors laisser les décomptes commencer au jour 0 ou donner un R₀ trop bas";
const rise = "Les décomptes montent jusqu'à un pic puis redescendent, et jusqu'au pic ils totalisent";
const poor = "l'ajustement peut suivre la montée ou la descente, mais pas les deux, et il sera médiocre";
const notDown = "Le taux de déclaration est ajusté, mais les décomptes ne se terminent pas nettement en dessous de leur pic";
const sameCounts =
  "Les décomptes ne renseignent sur la part déclarée que là où la flambée recule faute de personnes susceptibles : avant cela, une grande flambée déclarée à un taux bas et une petite flambée déclarée à un taux élevé donnent les mêmes décomptes";
const noMatrix = "Il n'existe pas de matrice de contacts pour ce lieu";

// A fit's notes (notes.fit): the options to consider, one or two whole items, the second after "ou bien" since the first may
// hold an "ou" of its own; a list of names joined by "et"; and the sentences that differ only by the counts or series they name.
const either = (options: string[]) => options.join(", ou bien ");
const and = (items: string[]) => new Intl.ListFormat("fr", { type: "conjunction" }).format(items);
const decomptes = (n: number) => plural("fr", n, { one: "décompte", many: "de décomptes", other: "décomptes" });
const essais = (n: number) => plural("fr", n, { one: "essai", many: "d'essais", other: "essais" });
const loin = (counts: string) => (share: string, options: string[]) =>
  `La courbe ajustée est loin ${counts} (elle s'en écarte en moyenne de ${share} du décompte moyen), donc ce R₀ ne les décrit pas bien${options.length > 0 ? ` : vous pourriez ${either(options)}` : ""}.`;
const ecart = (counts: string) => (share: string) =>
  `La courbe ajustée s'écarte en moyenne ${counts} de ${share} du décompte moyen : plus que leur propre moyenne, ce qui n'arrive pas à une courbe qui les suit. Considérez le R₀ comme non ajusté.`;
const dispersion = (counts: string) =>
  `L'ajustement a donné ${counts} la plus grande dispersion autour de sa courbe que permette la recherche, ce que fait un ajustement quand sa courbe ne suit pas les décomptes : considérez le R₀ comme non ajusté.`;
const exclu = (series: string, one: string) => {
  const un = (first: string) =>
    `Le décompte de ${series} ${first} a été exclu de l'ajustement : avec le délai, ${one} à ce moment-là provient d'une infection antérieure au début de la simulation, que le modèle ne contient pas. Pour l'utiliser, ajustez le jour où commencent les décomptes.`;
  const plusieurs = (first: string) =>
    `Les décomptes de ${series} ${first} ont été exclus de l'ajustement : avec le délai, ${one} à ce moment-là provient d'une infection antérieure au début de la simulation, que le modèle ne contient pas. Pour les utiliser, ajustez le jour où commencent les décomptes.`;
  return {
    day: un("du premier jour"),
    week: un("de la première semaine"),
    ofDays: (days: number) => un(`de la première période de ${fmtValue(days)} ${jours(days)}`),
    days: (n: number) => plusieurs(`des ${commaInt(n)} premiers jours`),
    weeks: (n: number) => plusieurs(`des ${commaInt(n)} premières semaines`),
    ofDaysPlural: (n: number, days: number) => plusieurs(`des ${commaInt(n)} premières périodes de ${fmtValue(days)} ${jours(days)}`),
  };
};
const immunises = (r0: number, rStart: number, interval: string) =>
  `Avec la proportion d'immunisés au départ telle qu'elle est réglée, le R₀ ajusté de ${fmtValue(r0)} correspond à un nombre de reproduction au départ de ${fmtValue(rStart)}${interval} : le R₀ multiplié par la part encore susceptible. Les décomptes fixent ce nombre de reproduction bien plus solidement que le R₀ lui-même, puisque les mêmes décomptes avec une autre proportion d'immunisés donnent un autre R₀ ; le R₀ ne vaut donc que ce que vaut la proportion d'immunisés.`;
const proches = (counts: string) =>
  `${counts} se trouvent presque sur la courbe ajustée, donc l'intervalle est étroit. Sa seule incertitude est la distance des décomptes à la courbe : le hasard propre à l'épidémie (qui se trouve infecter qui) n'y est pas, et pour des décomptes aussi réguliers c'est la plus grande part. Lors de tests sur des décomptes de flambées simulées, un tel intervalle a contenu le vrai R₀ environ la moitié du temps : considérez donc le R₀ comme moins certain que ne le dit l'intervalle.`;

export const notes: Catalogue["notes"] = {
  sentences: (items: string[]) => items.join(" "),
  literature: {
    r0: (value: string, disease: string, range: string, source: string) => outside(`${label.r0} ≈ ${value}`, disease, range, source),
    infectiousPeriod: (value: string, disease: string, range: string, source: string) => outside(`${label.infectious_days} (jours) : ${value}`, disease, range, source),
    incubationPeriod: (value: string, disease: string, range: string, source: string) => outside(`${label.incubation_days} (jours) : ${value}`, disease, range, source),
    fatalityPercent: (value: string, disease: string, range: string, source: string) => outside(`${label.fatality_rate} : ${value} %`, disease, `${range} %`, source),
    fatalityShare: (value: string, disease: string, range: string, source: string) => outside(`${label.fatality_rate} : ${value}`, disease, range, source),
    contacts: (value: string, disease: string, range: string, source: string) => outside(`${label.average_contacts_daily} : ${value}`, disease, range, source),
    immunityDuration: (value: string, disease: string, range: string, source: string) => outside(`${label.immunity_duration} (jours) : ${value}`, disease, range, source),
    asymptomaticPercent: (value: string, disease: string, range: string, source: string) => outside(`${label.asymptomatic_fraction} : ${value}`, disease, `${range} %`, source),
    asymptomaticFraction: (value: string, disease: string, range: string, source: string) => outside(`${label.asymptomatic_fraction} : ${value}`, disease, range, source),
    asymptomaticInUnit: (value: string, disease: string, range: string, unit: string, source: string) => outside(`${label.asymptomatic_fraction} : ${value}`, disease, `${range} ${unit}`, source),
  },
  seedAbove: {
    fitted: (people: number) =>
      `Le jour où commencent les décomptes est ajusté : la simulation commence donc avec ses infections initiales (${commaInt(people)} ${personnes(people)}) et l'ajustement place les décomptes à un jour ultérieur.`,
    inFirst: { day: "au cours du premier jour", week: "au cours de la première semaine", days: (days: number) => `au cours des ${commaInt(days)} premiers jours` },
    makes: {
      atRate: {
        first: (made: number, inFirst: string, count: number, infected: number) =>
          `${seedMakes(made, inFirst)}, et le premier décompte est de ${fmtValue(count)}, soit environ ${commaInt(infected)} ${infections(infected)} au taux de déclaration indiqué : ${startsAbove}.`,
        aboveZero: (made: number, inFirst: string, count: number, infected: number) =>
          `${seedMakes(made, inFirst)}, et le premier décompte supérieur à zéro est de ${fmtValue(count)}, soit environ ${commaInt(infected)} ${infections(infected)} au taux de déclaration indiqué : ${startsAbove}.`,
      },
      allReported: {
        first: (made: number, inFirst: string, count: number) => `${seedMakes(made, inFirst)}, et le premier décompte est de ${fmtValue(count)} : ${startsAbove}.`,
        aboveZero: (made: number, inFirst: string, count: number) => `${seedMakes(made, inFirst)}, et le premier décompte supérieur à zéro est de ${fmtValue(count)} : ${startsAbove}.`,
      },
      rateFitted: {
        first: (made: number, inFirst: string, count: number) => `${seedMakes(made, inFirst)}, et le premier décompte est de ${fmtValue(count)} : ${startsAbove} ou un taux de déclaration trop bas.`,
        aboveZero: (made: number, inFirst: string, count: number) =>
          `${seedMakes(made, inFirst)}, et le premier décompte supérieur à zéro est de ${fmtValue(count)} : ${startsAbove} ou un taux de déclaration trop bas.`,
      },
    },
    setSeed: "Réglez les infections initiales sur les premiers cas de la flambée (1 si vous ne les connaissez pas).",
  },
  turn: {
    rise: {
      atRate: {
        someImmune: (infected: number, share: string, people: number) =>
          `${rise} ${commaInt(infected)} ${infections(infected)} au taux de déclaration indiqué : ${share} des ${commaInt(people)} ${personnes(people)} susceptibles au départ.`,
        noneImmune: (infected: number, share: string, people: number) =>
          `${rise} ${commaInt(infected)} ${infections(infected)} au taux de déclaration indiqué : ${share} des ${commaInt(people)} ${personnes(people)}, toutes susceptibles au départ.`,
      },
      allReported: {
        someImmune: (infected: number, share: string, people: number) =>
          `${rise} ${commaInt(infected)} ${infections(infected)} en comptant chaque infection comme déclarée : ${share} des ${commaInt(people)} ${personnes(people)} susceptibles au départ.`,
        noneImmune: (infected: number, share: string, people: number) =>
          `${rise} ${commaInt(infected)} ${infections(infected)} en comptant chaque infection comme déclarée : ${share} des ${commaInt(people)} ${personnes(people)}, toutes susceptibles au départ.`,
      },
    },
    turnsDown: (share: string, r: string, days: number) =>
      `Rien dans ce scénario ne change pendant la période des décomptes : la flambée du modèle ne recule donc que lorsque les personnes susceptibles viennent à manquer, et une flambée qui recule avec ${share} d'entre elles infectées a au départ un nombre de reproduction d'environ ${r} et met ${commaInt(days)} ${jours(days)} ou plus à doubler.`,
    climb: {
      week: (from: number, peak: number, days: number) => `Les décomptes sont passés de ${fmtValue(from)} à ${fmtValue(peak)} par semaine en ${days} ${jours(days)} : ${poor}.`,
      perDays: (from: number, peak: number, step: number, days: number) =>
        `Les décomptes sont passés de ${fmtValue(from)} à ${fmtValue(peak)} par période de ${commaInt(step)} jours en ${days} ${jours(days)} : ${poor}.`,
      addedUp: (from: number, peak: number, step: number, counts: number, days: number) =>
        `Les décomptes sont passés de ${fmtValue(from)} à ${fmtValue(peak)} par période de ${commaInt(step)} jours (${commaInt(counts)} décomptes additionnés) en ${days} ${jours(days)} : ${poor}.`,
    },
    missing: {
      atRate: "Ce qui peut manquer : des personnes immunisées au départ (par une infection passée ou par la vaccination), un taux de déclaration plus bas que celui indiqué, ou la mesure qui a fait reculer la flambée (une intervention avec son jour de début).",
      allReported: "Ce qui peut manquer : des personnes immunisées au départ (par une infection passée ou par la vaccination), un taux de déclaration inférieur à 1, ou la mesure qui a fait reculer la flambée (une intervention avec son jour de début).",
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
  diseaseDeathsOnly: "Les décès de cette simulation ne sont que les décès dus à la maladie ; ceux de toutes causes, maladie comprise, ne figurent dans aucun graphique.",
  late: {
    treatment: (delay: number, infectious: number) =>
      `Le traitement commence ${delay} ${jours(delay)} après qu'une personne est devenue infectieuse, mais la période de contagiosité dure en moyenne ${infectious} ${jours(infectious)} : la plupart des personnes guérissent avant, il change donc peu de chose. Un délai plus court lui permettrait d'agir.`,
    isolation: (delay: number, infectious: number) =>
      `L'isolement commence ${delay} ${jours(delay)} après qu'une personne est devenue infectieuse, mais la période de contagiosité dure en moyenne ${infectious} ${jours(infectious)} : la plupart des personnes guérissent avant, il change donc peu de chose. Un délai plus court lui permettrait d'agir.`,
  },
  keptBeta: {
    reference: (from: number, to: number) => `L'application de cette référence a conservé le taux de transmission (β) : le R₀ est donc passé de ${from} à ${to}.`,
    web: (from: number, to: number) => `L'application de ces valeurs trouvées sur le web a conservé le taux de transmission (β) : le R₀ est donc passé de ${from} à ${to}.`,
    referenceLost: (r0: string) => `La référence de R₀ choisie plus tôt (${r0}) ne s'applique plus.`,
    webLost: (r0: string) => `Le R₀ de la source web confirmé plus tôt (${r0}) ne s'applique plus.`,
    setByReference: "Pour le fixer, demandez un R₀ ou choisissez de nouveau une référence de R₀.",
    setByWeb: "Pour le fixer, demandez un R₀ ou redonnez le R₀ des valeurs trouvées sur le web.",
  },
  fitEnded: {
    fit: (fit: string, lever: string, value: number) =>
      `Ce changement des interventions a mis fin à l'ajustement (${fit}) et a conservé la valeur ajustée (${lever} : ${fmtValue(value)}) : la prochaine simulation montre donc le changement par rapport à la simulation de référence ajustée.`,
    fitAgain: "Pour ajuster de nouveau avec le changement en place, redemandez l'ajustement.",
    calibration: (found: string) =>
      `Ce changement des interventions a mis fin à la calibration et a conservé ce qu'elle a trouvé (${found}) : la prochaine simulation montre donc le changement par rapport à la simulation de référence calibrée.`,
    calibrationAgain: "Pour ajuster de nouveau avec le changement en place, redemandez la calibration (ce qui convient si la mesure était en place pendant que les cas étaient comptés).",
    levers: { beta: "taux de transmission", network_beta: "multiplicateur du réseau", rel_sus_cv: "variation de la susceptibilité", behavior_response: "réponse comportementale" },
  },
  areaLarger: (area: string, population: number, country: string, countryPopulation: number) =>
    `La population de la zone (${area} : ${commaInt(population)}) est supérieure à celle du pays (${country} : ${commaInt(countryPopulation)}) ; vérifiez ce chiffre.`,
  noMatrix: {
    backToDefault: (country: string) =>
      `${noMatrix} : les contacts par âge reviennent donc à la matrice par défaut, donnée à titre d'illustration (auparavant ceux d'un autre pays : ${country}), avec les âges propres au lieu.`,
    keptByHand: `${noMatrix} : les contacts par âge restent ceux définis dans la conversation, avec les âges propres au lieu.`,
    keptDefault: `${noMatrix} : les contacts par âge restent ceux de la matrice par défaut, donnée à titre d'illustration, avec les âges propres au lieu.`,
  },
  heldForChoice: "Pas encore simulé : il y a moins d'infections initiales que de personnes représentées par un agent, EpiChat vous demande donc comment les simuler.",
  fit: {
    far: { counts: loin("des décomptes"), caseCounts: loin("des décomptes de cas"), deathCounts: loin("des décomptes de décès") },
    away: { counts: ecart("des décomptes"), caseCounts: ecart("des décomptes de cas"), deathCounts: ecart("des décomptes de décès") },
    noInterval: "Aucun intervalle n'a été calculé pour lui.",
    intervalSaysNothing: "Son intervalle ne dit rien, si étroit soit-il.",
    consider: (options: string[]) => `Vous pourriez ${either(options)}.`,
    options: {
      seedOrStart: "ajuster les infections initiales ou le jour où commencent les décomptes",
      reportingRate: "vérifier le taux de déclaration",
      deathShares: "vérifier la proportion des infectés qui décèdent et la part des décès déclarés",
    },
    scatter: { counts: dispersion("aux décomptes"), caseCounts: dispersion("aux décomptes de cas"), deathCounts: dispersion("aux décomptes de décès") },
    leftOut: { cases: exclu("cas", "un cas déclaré"), deaths: exclu("décès", "un décès déclaré") },
    caseDelay: {
      mean: (days: number) =>
        `Conformément au réglage, un cas déclaré a été supposé survenir ${fmtValue(days)} ${jours(days)} après l'infection ; les courbes propres à la simulation comptent une infection le jour où elle se produit, elles sont donc en avance d'autant sur les cas déclarés.`,
      spread: (days: number, sd: number) =>
        `Conformément au réglage, un cas déclaré a été supposé survenir en moyenne ${fmtValue(days)} ${jours(days)} (ET ${fmtValue(sd)}) après l'infection ; les courbes propres à la simulation comptent une infection le jour où elle se produit, elles sont donc en avance d'autant sur les cas déclarés.`,
    },
    deaths: {
      taken: {
        infections:
          "Les décès sont ajustés avec la proportion des infectés qui décèdent telle qu'elle est réglée : les décès ne permettent pas de distinguer une épidémie plus grande d'une maladie plus mortelle, donc une erreur sur cette proportion déplace le R₀ ajusté.",
        symptomatic:
          "Les décès sont ajustés avec la proportion des infectés symptomatiques qui décèdent telle qu'elle est réglée : les décès ne permettent pas de distinguer une épidémie plus grande d'une maladie plus mortelle, donc une erreur sur cette proportion déplace le R₀ ajusté.",
      },
      takenReported: {
        infections: (share: string) =>
          `Les décès sont ajustés avec la proportion des infectés qui décèdent telle qu'elle est réglée, et avec ${share} des décès considérés comme déclarés : les décès ne permettent pas de distinguer une épidémie plus grande d'une maladie plus mortelle, donc une erreur sur cette proportion déplace le R₀ ajusté.`,
        symptomatic: (share: string) =>
          `Les décès sont ajustés avec la proportion des infectés symptomatiques qui décèdent telle qu'elle est réglée, et avec ${share} des décès considérés comme déclarés : les décès ne permettent pas de distinguer une épidémie plus grande d'une maladie plus mortelle, donc une erreur sur cette proportion déplace le R₀ ajusté.`,
      },
      delayFitted: {
        mean: (days: number) =>
          `Dans le modèle, un décès survient à la fin de la période de contagiosité, et le temps entre ce moment et le décès déclaré a été ajusté avec le R₀, à partir de l'écart entre les cas et les décès : ${fmtValue(days)} ${jours(days)}, avec une dispersion réglée comme une part de la moyenne et non ajustée.`,
        spread: (days: number, sd: number) =>
          `Dans le modèle, un décès survient à la fin de la période de contagiosité, et le temps entre ce moment et le décès déclaré a été ajusté avec le R₀, à partir de l'écart entre les cas et les décès : en moyenne ${fmtValue(days)} ${jours(days)} (ET ${fmtValue(sd)}), avec une dispersion réglée comme une part de la moyenne et non ajustée.`,
      },
      best: "C'est la valeur qui s'ajuste le mieux, et elle n'a pas d'intervalle.",
      bestR0Interval: "C'est la valeur qui s'ajuste le mieux, et elle n'a pas d'intervalle ; l'intervalle du R₀ est calculé avec ce délai.",
      firstDeaths:
        "Ce délai est aussi déduit des premiers décès, donc il n'est valable que si les décomptes commencent avec la flambée : pour des décomptes qui commencent plus tard, ajustez aussi le jour où commencent les décomptes, sinon le délai sera trop court.",
      noSuchDelay: "La courbe des décès propre à la simulation n'a pas ce délai, elle est donc en avance d'autant sur la courbe déclarée.",
      delaySet: {
        mean: (days: number) =>
          `Dans le modèle, un décès survient à la fin de la période de contagiosité, et un décès déclaré a été supposé survenir ${fmtValue(days)} ${jours(days)} plus tard, conformément au réglage ; la courbe des décès propre à la simulation n'a pas ce délai, elle est donc en avance d'autant sur la courbe déclarée.`,
        spread: (days: number, sd: number) =>
          `Dans le modèle, un décès survient à la fin de la période de contagiosité, et un décès déclaré a été supposé survenir en moyenne ${fmtValue(days)} ${jours(days)} (ET ${fmtValue(sd)}) plus tard, conformément au réglage ; la courbe des décès propre à la simulation n'a pas ce délai, elle est donc en avance d'autant sur la courbe déclarée.`,
      },
      gapFixed:
        "Dans le modèle, un décès survient à la fin de la période de contagiosité, donc le modèle fixe l'écart entre les cas et les décès ; là où les vrais décès surviennent plus tard, les décès sont mal ajustés : indiquez le délai des décès déclarés ou faites-le ajuster.",
      seedAbsorbs:
        "Dans le modèle, un décès survient à la fin de la période de contagiosité ; là où les vrais décès surviennent plus tard, les infections initiales ajustées absorbent le délai (elles sont alors plus faibles que les vraies).",
      r0TooLow:
        "Dans le modèle, un décès survient à la fin de la période de contagiosité ; là où les vrais décès surviennent plus tard, le R₀ ajusté est trop bas, à moins d'indiquer le délai des décès déclarés ou d'ajuster aussi les infections initiales, qui l'absorbent.",
    },
    deathDelayEdge: {
      shortest:
        "Le délai ajusté des décès déclarés est le plus court que permette la recherche (un jour) : les décès déclarés surviennent aussi tôt que ceux du modèle, voire plus tôt, donc les décomptes n'indiquent aucun délai. Vérifiez que les cas et les décès portent sur les mêmes périodes, ainsi que la période de contagiosité, puisque les décès du modèle surviennent à sa fin.",
      longest:
        "Le délai ajusté des décès déclarés est le plus long que permette la recherche : les décès déclarés surviennent plus tard que le modèle ne peut les placer, vérifiez donc que les cas et les décès portent sur les mêmes périodes.",
    },
    rateFloor: {
      besideDeaths: (share: string) =>
        `Le taux de déclaration ajusté est le plus bas que permette la recherche (${share}) : à côté des décès, qui fixent la taille de la flambée par la proportion des infectés qui décèdent, les cas ressortent comme une part de celle-ci bien plus petite que ce qui est plausible. Ne lisez pas le taux de déclaration dans cet ajustement ; vérifiez la proportion des infectés qui décèdent (réglée trop bas, elle rend la flambée trop grande) et que les cas et les décès portent sur la même flambée et les mêmes périodes.`,
      alone: (share: string) =>
        `Le taux de déclaration ajusté est le plus bas que permette la recherche (${share}) : l'ajustement a rendu la flambée aussi grande que possible. Épuiser les personnes susceptibles est le seul moyen pour ce modèle d'infléchir une courbe qui plafonne, donc ne lisez dans cet ajustement ni le taux de déclaration, ni la taille de la flambée, ni le R₀. Indiquez un taux de déclaration, ou excluez les périodes où les décomptes plafonnent.`,
    },
    r0Top: (r0: number, rStart: number) =>
      `Le R₀ ajusté est le plus élevé que permette la recherche (${fmtValue(r0)}). Avec la proportion d'immunisés au départ telle qu'elle est réglée, cela correspond à un nombre de reproduction au départ de ${fmtValue(rStart)}, et les décomptes en demandent au moins autant, donc avec cette proportion d'immunisés le R₀ serait encore plus élevé. Vérifiez la proportion d'immunisés au départ : une proportion plus faible donne le même nombre de reproduction au départ avec un R₀ plus bas.`,
    edge: {
      text: (names: string[]) =>
        names.length > 1
          ? `Les valeurs ajustées (${and(names)}) sont à la limite de la fourchette explorée : avec les autres réglages tels qu'ils sont, les décomptes ne permettent pas de les préciser.`
          : `La valeur ajustée (${and(names)}) est à la limite de la fourchette explorée : avec les autres réglages tels qu'ils sont, les décomptes ne permettent pas de la préciser.`,
      names: { r0: "R₀", reporting_rate: "taux de déclaration", seed: "infections initiales" },
    },
    startDay: {
      earliest:
        "L'ajustement place le jour où commencent les décomptes au jour 0, le plus tôt possible : le modèle commence en même temps que les décomptes. Soit les décomptes commencent avec la flambée elle-même, soit les infections initiales dépassent ce que la flambée comptait alors : des infections initiales plus faibles (les premiers cas de la flambée) permettent à l'ajustement de placer les décomptes plus tard.",
      latestFalling:
        "L'ajustement place le jour où commencent les décomptes aussi tard que le permet la durée de la simulation, et le R₀ ajusté est inférieur à 1 : le modèle ne peut que descendre de ses infections initiales vers les décomptes, donc les infections initiales dépassent ce que la flambée comptait quand les décomptes ont commencé. Réglez les infections initiales sur les premiers cas de la flambée et relancez l'ajustement.",
      latest:
        "L'ajustement place le jour où commencent les décomptes aussi tard que le permet la durée de la simulation : à ce moment-là, la flambée du modèle n'est pas encore passée de ses infections initiales au niveau des premiers décomptes, donc le R₀ ajusté est poussé vers le haut. Une simulation plus longue donne à l'ajustement les jours dont il a besoin.",
    },
    unsettled: "La recherche ne s'est pas fixée sur une seule meilleure valeur, donc les valeurs ajustées ne sont peut-être pas le meilleur ajustement.",
    startSearchCut: {
      counted: (tries: number, day: number) => `La recherche du jour où commencent les décomptes a été arrêtée faute de temps après ${commaInt(tries)} ${essais(tries)}, donc le jour ${day} peut être décalé de quelques jours.`,
      uncounted: (day: number) => `La recherche du jour où commencent les décomptes a été arrêtée faute de temps après quelques essais, donc le jour ${day} peut être décalé de quelques jours.`,
    },
    withoutInterval: {
      skipped: "Pas d'intervalle : chaque simulation du modèle de ce scénario est lente, et l'intervalle demande des milliers de simulations.",
      at_bound: "Pas d'intervalle : une valeur ajustée est à la limite de la fourchette explorée, et un intervalle ne peut pas y être calculé.",
      too_few: "Pas d'intervalle : il n'y a pas plus de décomptes que de valeurs ajustées, donc la courbe peut passer par chaque décompte et il ne reste rien pour la juger.",
      flat: "Pas d'intervalle : autour du meilleur ajustement, les décomptes ne précisent pas assez les valeurs ajustées pour en calculer un, ou la recherche s'est arrêtée avant d'atteindre le meilleur ajustement.",
    },
    rateFitted: {
      plain: "Le taux de déclaration a été ajusté avec le R₀.",
      withInterval: (low: string, high: string) => `Le taux de déclaration a été ajusté avec le R₀ (intervalle à 95 % : ${low} à ${high}).`,
      besideDeaths: "Les décès fixent la taille de l'épidémie, donc le taux de déclaration ne vaut que ce que vaut la proportion des infectés qui décèdent : si cette proportion est la moitié de la vraie, le taux de déclaration ajusté est lui aussi la moitié du vrai.",
      alone: "Les décomptes d'une seule vague en disent peu sur le taux de déclaration : considérez-le donc comme faiblement déterminé ; un taux de déclaration connu donne un R₀ plus solide.",
    },
    immune: {
      plain: (r0: number, rStart: number) => immunises(r0, rStart, ""),
      withInterval: (r0: number, rStart: number, low: number, high: number) => immunises(r0, rStart, ` (intervalle à 95 % : ${fmtValue(low)} à ${fmtValue(high)})`),
    },
    seedRaised: (seed: string, raisedTo: string) =>
      `La part ajustée d'infectés au jour 0 (${seed}) représente moins d'un agent, donc la simulation a commencé avec un agent (${raisedTo}) : avec plus d'agents, ou dans une simulation compartimentale, elle commencerait avec la part ajustée.`,
    standIn: {
      wellMixed:
        "L'ajustement a été fait sur un modèle compartimental à mélange homogène avec le même R₀, car un ajustement demande des milliers de simulations ; la simulation elle-même se fait avec des agents sur le réseau de contacts propre au scénario, avec le R₀ ajusté, donc sa courbe peut différer quelque peu de la courbe ajustée.",
      lasting: "Avec des contacts qui durent plusieurs jours, l'infection se propage moins dans une simulation que ne l'indique son R₀ : attendez-vous à ce que la courbe simulée reste sous les décomptes.",
      compartmental: "L'ajustement a été fait sur le scénario en tant que modèle compartimental, car un ajustement demande des milliers de simulations ; la simulation elle-même se fait avec des agents, avec le R₀ ajusté.",
    },
    generation: (days: number) =>
      `Le R₀ est déduit de la vitesse à laquelle les décomptes évoluent et du temps entre une infection et la suivante, qui dans ce modèle est en moyenne d'environ ${fmtValue(days)} ${jours(days)}. Si l'on sait que l'intervalle sériel de la maladie est différent, le R₀ diffère en conséquence : pour des décomptes qui croissent, un temps plus court signifie un R₀ plus bas.`,
    near: { counts: proches("Les décomptes"), caseCounts: proches("Les décomptes de cas"), deathCounts: proches("Les décomptes de décès") },
    normal: {
      plain: "L'intervalle est une approximation normale autour du meilleur ajustement. Il couvre la dispersion des décomptes autour de ce modèle, la quantité de dispersion étant prise telle qu'ajustée.",
      widened: (df: number) =>
        `L'intervalle est une approximation normale autour du meilleur ajustement, élargie comme le fait la loi t de Student pour ${commaInt(df)} ${decomptes(df)} de plus que de valeurs ajustées. Il couvre la dispersion des décomptes autour de ce modèle, la quantité de dispersion étant prise telle qu'ajustée.`,
      notCovered: (settings: string[]) => `Il ne couvre ni le hasard propre à l'épidémie, ni l'incertitude sur le modèle, ni ${settings.join(", ni ")}, ni les autres paramètres.`,
    },
    settings: { infectiousPeriod: "la période de contagiosité", reportingRate: "le taux de déclaration", deathShare: "la proportion des infectés qui décèdent" },
    sampler: {
      covers: {
        plain: "L'intervalle couvre la dispersion des décomptes autour de ce modèle.",
        fewerDraws: "L'intervalle couvre la dispersion des décomptes autour de ce modèle et il est approximatif (calculé avec moins de tirages, car chaque simulation du modèle de ce scénario est lente).",
        unsettled: "L'intervalle couvre la dispersion des décomptes autour de ce modèle et il est approximatif (son échantillonneur ne s'était pas tout à fait stabilisé).",
      },
      coversHeld: {
        plain: "L'intervalle couvre la dispersion des décomptes autour de ce modèle, la quantité de dispersion étant prise telle qu'ajustée.",
        fewerDraws:
          "L'intervalle couvre la dispersion des décomptes autour de ce modèle, la quantité de dispersion étant prise telle qu'ajustée, et il est approximatif (calculé avec moins de tirages, car chaque simulation du modèle de ce scénario est lente).",
        unsettled: "L'intervalle couvre la dispersion des décomptes autour de ce modèle, la quantité de dispersion étant prise telle qu'ajustée, et il est approximatif (son échantillonneur ne s'était pas tout à fait stabilisé).",
      },
      notCovered: (settings: string[]) => `Il ne couvre ni l'incertitude sur le modèle lui-même, ni ${settings.join(", ni ")}, ni les autres paramètres.`,
    },
  },
};
