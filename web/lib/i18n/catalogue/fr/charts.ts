import { plural } from "../../plural";
import { commaInt, fmtValue } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

// "runs" for a run's replicates is "répétitions" here, never "simulations" (glossary: replicate).
const repetitions = (n: number) => plural("fr", n, { one: "répétition", many: "de répétitions", other: "répétitions" });
const averted = (n: number) => plural("fr", n, { one: "infection évitée", many: "d'infections évitées", other: "infections évitées" });
const more = (n: number) => plural("fr", n, { one: "infection de plus", many: "d'infections de plus", other: "infections de plus" });

export const charts: Catalogue["charts"] = {
  views: {
    infected: "Infectés actuellement",
    compartments: "Compartiments",
    incidence: "Incidence",
    cumulative: "Cumul",
    deaths: "Décès",
    hospital: "Hôpital",
    rt: "Rt",
    age: "Par âge",
    replicates: "Répétitions",
  },
  modelDiagram: "Schéma du modèle",
  compareViews: {
    infected: "Infectés actuellement",
    incidence: "Nouvelles infections par jour",
    cumulative: "Infections cumulées",
    averted: "Infections évitées",
    rt: "Nombre de reproduction (Rt)",
  },
  viewsLabel: "Vue du graphique",
  stacked: "Empilé",
  logScale: "Échelle logarithmique",
  unavailable: "Série indisponible.",
  day: (day: number) => `Jour ${day}`,
  readout: (line: string, value: string) => `${line} : ${value}`,
  lines: {
    n_infected: "Infectés actuellement",
    n_susceptible: "Susceptibles",
    n_exposed: "Exposés",
    n_infectious: "Infectieux",
    n_recovered: "Rétablis",
    new_infections: "Nouvelles infections par jour",
    cum_infections: "Infections cumulées",
    cum_deaths: "Décès cumulés dus à la maladie",
    n_hospital: "Hospitalisés",
    n_icu: "En réanimation",
    rt: "Nombre de reproduction (Rt)",
  },
  age: (ages: string) => `${ages} ans`,
  ageGroup: (group: number) => `Classe d'âge ${group}`,
  ageGroups: (first: number, last: number) => `Classes d'âge ${first} à ${last}`,
  replicate: (replicate: number) => `Répétition ${replicate}`,
  replicateShown: "La répétition affichée",
  replicates: {
    each: (drawn: number) => `Chacune des ${commaInt(drawn)} ${repetitions(drawn)}`,
    eachOf: (drawn: number, total: number) => `Chacune de ${commaInt(drawn)} ${repetitions(drawn)} sur ${commaInt(total)}`,
    eachWithDiedOut: (drawn: number) => `Chacune des ${commaInt(drawn)} ${repetitions(drawn)}, y compris celles qui se sont éteintes tôt`,
    eachOfWithDiedOut: (drawn: number, total: number) => `Chacune de ${commaInt(drawn)} ${repetitions(drawn)} sur ${commaInt(total)}, y compris celles qui se sont éteintes tôt`,
  },
  band: {
    replicates: (replicates: number) => `10 à 90 % de ${commaInt(replicates)} ${repetitions(replicates)}`,
    allReplicates: "10 à 90 % des répétitions",
    fit: "Fourchette à 95 % de l'ajustement",
  },
  reference: {
    rt: "Rt = 1 : chaque cas en infecte un autre",
    beds: (beds: number) => `Tous les lits d'hôpital (${fmtValue(beds)}, toutes causes confondues)`,
    aboveTheChart: (level: string) => `${level} (au-dessus du graphique)`,
  },
  shaded: (spans: string[]) => `En grisé : ${spans.join(" ; ")}`,
  moreViews: (views: string) => `Autres vues de cette simulation dans la section Simulations : ${views}.`,
  rt: {
    missing: {
      agents: "ses contacts ne peuvent être simulés qu'avec des agents, et le Rt se calcule à partir de la version compartimentale du modèle",
      measures: "le traitement, le dépistage et l'isolement réduisent les infections d'une manière que le Rt ne prend pas en compte",
      long: "son modèle comporte de nombreux groupes sur une longue simulation, et le Rt serait trop long à calculer",
    },
    run: (run: number) => `La simulation ${run} n'a pas de nombre de reproduction.`,
    runBecause: (run: number, why: string) => `La simulation ${run} n'a pas de nombre de reproduction : ${why}.`,
    thisRun: "Cette simulation n'a pas de vue du nombre de reproduction (Rt).",
    thisRunBecause: (why: string) => `Cette simulation n'a pas de vue du nombre de reproduction (Rt) : ${why}.`,
  },
  compare: {
    title: "Comparer les simulations",
    runsLabel: "Simulations à comparer",
    viewsLabel: "Que comparer",
    pick: "Choisissez les simulations à comparer.",
    noRt: "Aucune de ces simulations n'a de nombre de reproduction.",
    nothing: "Ces simulations n'ont rien à tracer dans cette vue.",
    rtLevel: "En pointillés : Rt = 1",
    figure: (view: string, lines: string) => `${view} : ${lines}`,
    against: (run: number, baseline: number) => `Simulation ${run} par rapport à la simulation ${baseline}`,
    measureOfRun: (run: number, span: string) => `Simulation ${run} : ${span}`,
    averted: (run: number, baseline: number, infections: number) => `Simulation ${run} par rapport à la simulation ${baseline} : ${commaInt(infections)} ${averted(infections)}`,
    avertedShare: (run: number, baseline: number, infections: number, share: string) =>
      `Simulation ${run} par rapport à la simulation ${baseline} : ${commaInt(infections)} ${averted(infections)} (${share} % de moins)`,
    more: (run: number, baseline: number, infections: number) => `Simulation ${run} par rapport à la simulation ${baseline} : ${commaInt(infections)} ${more(infections)}`,
    moreShare: (run: number, baseline: number, infections: number, share: string) =>
      `Simulation ${run} par rapport à la simulation ${baseline} : ${commaInt(infections)} ${more(infections)} (${share} % de plus)`,
    byChance: "Les simulations avec agents varient selon le hasard : ces chiffres sont ceux de la seule répétition tracée pour chacune, ils peuvent donc différer du tableau d'un rapport.",
  },
  byAge: {
    columns: {
      age: "Âge",
      people: "Personnes",
      infections: "Infections",
      attackRate: "Taux d'attaque",
      perPerson: "Infections par personne",
      deaths: "Décès dus à la maladie",
    },
    share: (share: string) => `${share} %`,
    note: {
      people: "Les personnes sont celles de chaque classe d'âge au début de la simulation ; les infections ne comprennent pas les personnes infectées pour lancer la flambée.",
      overHundred: (note: string) =>
        `${note} Une part supérieure à 100 % : pendant la simulation, des personnes vieillissent ou naissent dans une classe d'âge, qui compte alors plus d'infections que de personnes au début.`,
      ofShownReplicate: (note: string) => `De la seule répétition affichée, et non de la médiane des répétitions. ${note}`,
    },
  },
  diagram: {
    states: {
      S: "Susceptibles",
      E: "Exposés",
      I: "Infectieux",
      A: "Asymptomatiques",
      R: "Rétablis",
      INS: "Sans symptômes",
      ISy: "Symptomatiques",
      ISev: "Graves (hospitalisés)",
      ICr: "Critiques (réanimation)",
    },
    death: "Décès",
    flows: {
      infection: "infection",
      onset: "fin de latence",
      recovery: "rétablissement",
      death: "décès",
      asymp_recovery: "rétablissement",
      waning: "perte d'immunité",
      symptoms: "symptômes",
      severe: "grave",
      critical: "critique",
      outcome: "issue",
      deaths: "décès",
    },
    statesLabel: (states: string) => `États du modèle : ${states}`,
    caption: "Les états par lesquels passe une personne, d'après le schéma de ce modèle fourni par Starsim. En pointillés : la transmission. La vaccination, le traitement et les autres mesures agissent sur ces flèches et ne sont pas représentés.",
    captionWithBackground:
      "Les états par lesquels passe une personne, d'après le schéma de ce modèle fourni par Starsim. En pointillés : la transmission. La vaccination, le traitement et les autres mesures agissent sur ces flèches et ne sont pas représentés ; les naissances et les décès dus à d'autres causes, que comporte chaque état, ne le sont pas non plus.",
    rates: "Taux et durées",
    transition: (name: string, from: string, to: string, detail: string) => `${name} (${from} → ${to}) : ${detail}`,
  },
  runs: {
    empty: "Chaque simulation que vous lancez apparaît ici avec ses chiffres clés et son graphique.",
    numbersSkip: "Les simulations sont numérotées dans l'ordre où elles ont été faites. Un numéro absent ici appartient à une réponse qui n'a pas été conservée.",
  },
  card: {
    coldStart: (duration: string) => `${duration}, démarrage à froid`,
    interventions: "interventions",
    withCoverage: (intervention: string, percent: number) => `${intervention} ${commaInt(percent)} %`,
    repairs: (repairs: number) => `Corrections (${commaInt(repairs)})`,
    dataSources: (sources: number) => `Sources de données (${commaInt(sources)})`,
  },
};
