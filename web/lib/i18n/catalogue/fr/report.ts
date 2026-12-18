import { plural } from "../../plural";
import { commaInt } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

// A run is named as the Runs section names it ("Simulation 3", common.run), and used as a name, without an article: the
// notes start with the runs they are about, then a colon. "runs" for a run's replicates is "répétitions"; for the
// simulations behind a fit's band, "simulations" (glossary: run).
const list = (items: string[]) => new Intl.ListFormat("fr", { type: "conjunction" }).format(items);
const repetitions = (n: number) => plural("fr", n, { one: "répétition", many: "de répétitions", other: "répétitions" });
const simulations = (n: number) => plural("fr", n, { one: "simulation", many: "de simulations", other: "simulations" });
const jours = (n: number) => plural("fr", n, { one: "jour", many: "de jours", other: "jours" });
const eteintes = (n: number) => plural("fr", n, { one: "s'est éteinte tôt et est exclue", other: "se sont éteintes tôt et sont exclues" });
/** The runs a note is about, as the subject of its sentence after the colon. */
const terminees = (runs: string[]) => plural("fr", runs.length, { one: "la simulation s'est terminée", other: "les simulations se sont terminées" });
const enregistrees = (runs: string[]) => plural("fr", runs.length, { one: "enregistrée", other: "enregistrées" });
const agents = (n: number) => plural("fr", n, { one: "agent", many: "d'agents", other: "agents" });
const personnes = (n: number) => plural("fr", n, { one: "personne", many: "de personnes", other: "personnes" });
/** A caption as a sentence: with its own full stop, or one added. */
const closed = (caption: string) => (/[.!?]$/.test(caption) ? caption : `${caption}.`);

export const report: Catalogue["report"] = {
  list,
  sections: {
    summary: "Résumé",
    results: "Principaux résultats",
    meaning: "Interprétation des résultats",
    modelled: "Ce qui a été modélisé",
    decisions: "Décisions prises",
    limitations: "Limites et hypothèses",
    next_steps: "Prochaines étapes proposées",
    appendix: "Annexe",
  },
  // the place in brackets: before a country's name French writes en, au or aux by its gender and number
  title: {
    in: (disease: string, place: string) => `${disease} (${place})`,
    model: (disease: string, model: string, duration: string) => `${disease}, modèle ${model}, ${duration}`,
    modelIn: (disease: string, place: string, model: string, duration: string) => `${disease} (${place}), modèle ${model}, ${duration}`,
    library: (disease: string, duration: string) => `${disease}, modèle de la bibliothèque de Starsim, ${duration}`,
    libraryIn: (disease: string, place: string, duration: string) => `${disease} (${place}), modèle de la bibliothèque de Starsim, ${duration}`,
    unnamed: "Épidémie",
  },
  subtitle: (version: number, date: string) => `Rapport EpiChat · version ${version} · ${date}`,
  modelled: {
    notNamed: "non précisée",
    notSet: "non défini",
    r0: "R₀",
    approx: (value: string) => `${value} (approx.)`,
    userSet: "fixée par l'utilisateur",
    ofRun: (run: string, value: string) => `${run} : ${value}`,
    fitted: (target: string, reached: string, runs: number) => `${target} (valeur atteinte : ${reached} en ${commaInt(runs)} ${simulations(runs)})`,
    calibrated: (fit: string, run: string) => `${fit} (${run})`,
    sources: {
      caption: "Sources de données",
      columns: { source: "Source", field: "Champ", value: "Valeur", citation: "Référence" },
      literature: "Littérature",
      web: "Source web",
    },
    noData: "Aucune donnée réelle n'a été récupérée ; chaque valeur a été fixée par l'utilisateur, provient de la littérature ou est une hypothèse.",
    noDataWeb:
      "Aucune donnée réelle n'a été récupérée ; chaque valeur a été fixée par l'utilisateur, trouvée sur le web puis confirmée par l'utilisateur, tirée de la littérature, ou est une hypothèse.",
  },
  structure: {
    diagram: (run: string) =>
      `Schéma du modèle (${run}) : les états par lesquels passe une personne, d'après le schéma du modèle fourni par Starsim. En pointillés : la transmission. Les mesures telles que la vaccination et le traitement agissent sur ces flèches et ne sont pas représentées.`,
    diagramBirths: (run: string) =>
      `Schéma du modèle (${run}) : les états par lesquels passe une personne, d'après le schéma du modèle fourni par Starsim. En pointillés : la transmission. Les mesures telles que la vaccination et le traitement agissent sur ces flèches et ne sont pas représentées, pas plus que les naissances et les décès dus à d'autres causes, qui concernent tous les états.`,
    table: (run: string) =>
      `Structure du modèle (${run}) : chaque transition entre états, avec son taux ou sa durée tels que Starsim les indique. Les mesures telles que la vaccination et le traitement agissent sur ces transitions et sont énumérées plus haut.`,
    columns: { transition: "Transition", from: "De", to: "Vers", rate: "Taux ou durée" },
  },
  appendix: {
    parameters: { caption: "Paramètres effectifs", parameter: "Paramètre" },
    seedRanAs: (asked: string, n: number, people: number) =>
      `demandé : ${asked} ; simulé avec ${commaInt(n)} ${agents(n)}, soit environ ${commaInt(people)} ${personnes(people)}`,
    repairs: { caption: "Corrections", columns: { run: "Simulation", attempt: "Tentative", error: "Erreur", changes: "Modifications" } },
    literature: { caption: "Paramètres de la littérature", status: "Statut", source: "Source du consensus", ok: "valeur de consensus" },
    version: (version: string, runs: string) => `${version} (${runs})`,
    notRecorded: "non enregistrée",
    format: "Format du rapport",
  },
  decisions: { none: "La conversation n'a consigné aucune décision." },
  renderers: {
    setting: "Paramètre",
    value: "Valeur",
    figure: (caption: string) => `Figure : ${closed(caption)} Le graphique se trouve dans les versions HTML et PDF de ce rapport.`,
    diagram: (caption: string) => `Schéma : ${closed(caption)} Le schéma se trouve dans les versions HTML, Word et PDF de ce rapport.`,
  },
  results: {
    caption: "Résultats par simulation",
    columns: {
      run: "Simulation",
      peakDay: "Jour du pic",
      peakInfected: "Pic d'infectés",
      attackRate: "Taux d'attaque",
      perPerson: "Infections par personne",
      someAgain: "Taux d'attaque (ou infections par personne si la réinfection est possible)",
      deaths: "Décès dus à la maladie",
      hospital: "Pic d'hospitalisés",
      icu: "Pic en réanimation",
      delivered: {
        vaccine: "Doses administrées",
        treatment: "Traitements administrés",
        testing: "Tests réalisés",
        cured_testing: "Guéris après un test positif",
        isolation: "Personnes isolées",
      },
    },
    withRange: (value: string, range: string) => `${value} (${range})`,
    soFar: (value: string) => `${value} (provisoire)`,
    difference: {
      caption: (run: string) => `Écart par rapport à ${run}`,
      captionBare: (run: string) => `Écart par rapport à ${run} (sans intervention)`,
      columns: { run: "Simulation", peakDay: "Jour du pic", peakInfected: "Pic d'infectés", infections: "Infections", deaths: "Décès dus à la maladie" },
      sameDay: "même jour",
      later: (shift: number) => `+${commaInt(shift)} ${jours(shift)}`,
      earlier: (shift: number) => `−${commaInt(shift)} ${jours(shift)}`,
      noChange: "aucun changement",
      share: (change: string, share: string) => `${change} (${share} %)`,
      points: (change: string, points: string) =>
        `${change} (${points} ${plural("fr", Number(points.replace(/[^\d.]/g, "")), { one: "point", other: "points" })} de pourcentage du taux d'attaque)`,
    },
    warningOn: (run: string, check: string) => `Avertissement concernant ${run} : ${check}.`,
    endedEarly: (runs: string[]) => `${list(runs)} : ${terminees(runs)} avant la fin de l'épidémie ; les chiffres marqués « provisoire » ne sont pas définitifs.`,
    olderRuns: (runs: string[], date: string) =>
      `${list(runs)} : le pic et la courbe ne comptent que les infectieux (simulations antérieures au ${date}) ; les autres simulations comptent toutes les personnes infectées, y compris les exposés.`,
    posterior: (run: string, brackets: string) => `${run} : ${brackets}.`,
    medians: (runs: string[]) =>
      `${list(runs)} : chaque chiffre est la médiane des répétitions de la simulation qui ont pris de l'ampleur, avec le minimum et le maximum entre parenthèses. La figure trace la répétition médiane.`,
    mediansAndMeans: (runs: string[], means: string[], date: string) =>
      `${list(runs)} : chaque chiffre est la médiane des répétitions de la simulation qui ont pris de l'ampleur (la moyenne de toutes les répétitions pour ${list(means)}, ${enregistrees(means)} avant le ${date}), avec le minimum et le maximum entre parenthèses. La figure trace la répétition médiane.`,
    diedOut: (run: string, died: number, replicates: number) =>
      `${run} : ${commaInt(died)} ${repetitions(died)} sur ${commaInt(replicates)} ${eteintes(died)} des chiffres et de la courbe de la simulation.`,
    allDiedOut: (run: string, replicates: number) => `${run} : ${commaInt(replicates)} ${repetitions(replicates)} sur ${commaInt(replicates)} se sont éteintes tôt.`,
    noCurve: (run: string) => `${run} : sa courbe n'est pas disponible.`,
    day: "Jour",
    infected: {
      alone: "Personnes infectées au fil du temps, toutes les simulations",
      first: "Personnes infectées au fil du temps, toutes les simulations.",
      withShaded: (shaded: string) => `Personnes infectées au fil du temps, toutes les simulations. ${shaded}`,
      axis: "Personnes infectées",
    },
    band: {
      replicates: (whose: string[]) => `La bande ombrée va du 10e au 90e centile ${list(whose)}.`,
      replicatesOf: (runs: string[], whose: string[]) => `La bande ombrée de ${list(runs)} va du 10e au 90e centile ${list(whose)}.`,
      ofRun: (run: string, replicates: number) => `des ${commaInt(replicates)} ${repetitions(replicates)} de ${run}`,
      ofRunTookOff: (run: string, replicates: number) => `des ${commaInt(replicates)} ${repetitions(replicates)} de ${run} qui ont pris de l'ampleur`,
      ofRunUncounted: (run: string) => `des répétitions de ${run}`,
      fit: (run: string, runs: number) =>
        `La bande ombrée de ${run} contient 95 % des courbes obtenues pour des valeurs compatibles avec l'ajustement aux décomptes (${commaInt(runs)} ${simulations(runs)}), toutes les autres valeurs restant fixes.`,
      fitUncounted: (run: string) => `La bande ombrée de ${run} contient 95 % des courbes obtenues pour des valeurs compatibles avec l'ajustement aux décomptes, toutes les autres valeurs restant fixes.`,
      fits: (runs: string[]) => `Les bandes ombrées de ${list(runs)} contiennent chacune 95 % des courbes de leur simulation obtenues pour des valeurs compatibles avec l'ajustement aux décomptes, toutes les autres valeurs restant fixes.`,
    },
    cumulative: {
      caption: "Infections cumulées par simulation. Entre deux simulations de la même population et du même modèle, l'écart entre leurs courbes un jour donné correspond aux infections évitées jusqu'à ce jour.",
      axis: "Infections cumulées",
    },
    rt: {
      caption:
        "Le nombre de reproduction effectif au fil du temps (le Rt de Starsim) : le nombre de personnes qu'un cas infecte ce jour-là, compte tenu des mesures en place et de la part de personnes encore susceptibles. Les infections augmentent tant qu'il est supérieur à 1 et diminuent quand il passe en dessous.",
      missing:
        "Non disponible pour certaines simulations : celles sur un réseau de contacts que seul un modèle à base d'agents peut simuler (ménages, écoles et lieux de travail, entre autres), celles avec traitement, dépistage ou isolement, les longues simulations d'un modèle divisé en nombreux groupes et celles faites avant l'ajout de cette figure.",
      axis: "Nombre de reproduction (Rt)",
      level: "Rt = 1",
    },
    shaded: (spans: string[]) => `En grisé : ${spans.join(" ; ")}.`,
    calibration: {
      caption: (run: string, series: string) => `${run} : ${series} et modèle ajusté.`,
      captionBand: (run: string, series: string) => `${run} : ${series} et modèle ajusté ; la bande ombrée est la fourchette à 95 % de la courbe ajustée (les décomptes, pris un à un, sont plus dispersés).`,
    },
    byAge: {
      caption: (run: string) => `${run} par classe d'âge.`,
      figure: (run: string) => `${run} : nouvelles infections par jour dans chaque classe d'âge.`,
      axis: "Nouvelles infections par jour",
    },
  },
  checks: {
    early_fadeout: { nobody: "aucune infection initiale n'a eu lieu", diedOut: "la flambée s'est éteinte tôt" },
    instant_peak: "le pic correspond aux infections initiales elles-mêmes",
    sub_person_rebound: "le nombre d'infectés est passé sous une personne, puis est reparti à la hausse",
    cfr_out_of_range: "la létalité est hors de la fourchette rapportée dans la littérature",
  },
};
