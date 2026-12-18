import { plural } from "../../plural";
import { commaInt, fmtValue } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

// "runs" for a run's replicates is "répétitions"; for the simulations behind a fit's band, "simulations" (glossary: run).
const repetitions = (n: number) => plural("fr", n, { one: "répétition", many: "de répétitions", other: "répétitions" });
const simulations = (n: number) => plural("fr", n, { one: "simulation", many: "de simulations", other: "simulations" });
const personnes = (n: number) => plural("fr", n, { one: "personne", many: "de personnes", other: "personnes" });
const jours = (n: number) => plural("fr", n, { one: "jour", many: "de jours", other: "jours" });
const eteintes = (n: number) => plural("fr", n, { one: "s'est éteinte", other: "se sont éteintes" });
const and = (items: string[]) => new Intl.ListFormat("fr", { type: "conjunction" }).format(items);

export const results: Catalogue["results"] = {
  label: "Résultats de la simulation",
  tryNext: "À essayer ensuite",
  tiles: {
    peak_day: { label: "Jour du pic", soFar: "Jour du pic jusqu'ici" },
    peak_infected: { label: "Pic d'infectés", soFar: "Pic d'infectés jusqu'ici" },
    attack_rate: { label: "Taux d'attaque", soFar: "Taux d'attaque jusqu'ici" },
    infections_per_person: { label: "Infections par personne", soFar: "Infections par personne jusqu'ici" },
    deaths: { label: "Décès", soFar: "Décès jusqu'ici" },
    peak_hospital: { label: "Pic d'hospitalisés", soFar: "Pic d'hospitalisés jusqu'ici" },
    peak_icu: { label: "Pic en réanimation", soFar: "Pic en réanimation jusqu'ici" },
  },
  range: (low: string, high: string) => `${low} à ${high}`,
  steps: (people: number) => `par pas de ${fmtValue(people)}`,
  onDay: (day: number) => `jour ${day}`,
  scale: (people: number) => `1 agent = ${fmtValue(people)} ${personnes(people)}, donc les nombres varient par pas de ${fmtValue(people)}.`,
  unfinished: "La simulation s'est terminée avant la fin de l'épidémie : ce sont les chiffres obtenus jusqu'ici, pas les chiffres définitifs.",
  replicates: {
    mean: (replicates: number) => `Moyenne de ${commaInt(replicates)} ${repetitions(replicates)}, avec le minimum et le maximum. Le graphique trace la répétition médiane.`,
    median: (replicates: number) => `Médiane de ${commaInt(replicates)} ${repetitions(replicates)}, avec le minimum et le maximum. Le graphique trace la répétition médiane.`,
    allDiedOut: (replicates: number) => `Les ${commaInt(replicates)} ${repetitions(replicates)} se sont éteintes tôt : les chiffres sont leur médiane, avec le minimum et le maximum.`,
    oneTookOff: (died: number, replicates: number) =>
      `${commaInt(died)} ${repetitions(died)} sur ${commaInt(replicates)} ${eteintes(died)} tôt. Les chiffres et le graphique sont ceux de la seule qui a pris de l'ampleur.`,
    someDiedOut: (died: number, replicates: number, tookOff: number) =>
      `${commaInt(died)} ${repetitions(died)} sur ${commaInt(replicates)} ${eteintes(died)} tôt. Les chiffres sont la médiane des ${commaInt(tookOff)} qui ont pris de l'ampleur, avec le minimum et le maximum, et le graphique trace la répétition médiane parmi elles.`,
  },
  posterior: {
    of: { r0: "R₀", r0AndSeed: "R₀ et des infections initiales" },
    held: {
      start_day: "y compris le jour ajusté où commencent les décomptes",
      death_delay: "y compris le délai ajusté des décès déclarés",
      both: "y compris le jour ajusté où commencent les décomptes et le délai ajusté des décès déclarés",
    },
    note: {
      plain: (level: number, runs: number, of: string) =>
        `Les fourchettes et la bande du graphique contiennent ${commaInt(level)} % de ${commaInt(runs)} ${simulations(runs)} à des valeurs de ${of} que l'ajustement admet. Toutes les autres valeurs sont maintenues fixes, donc l'incertitude réelle est plus grande.`,
      approximate: (level: number, runs: number, of: string) =>
        `Les fourchettes et la bande du graphique contiennent ${commaInt(level)} % de ${commaInt(runs)} ${simulations(runs)} à des valeurs de ${of} que l'ajustement admet (approximatif : l'échantillonneur de l'ajustement ne s'était pas stabilisé). Toutes les autres valeurs sont maintenues fixes, donc l'incertitude réelle est plus grande.`,
      held: (level: number, runs: number, of: string, held: string) =>
        `Les fourchettes et la bande du graphique contiennent ${commaInt(level)} % de ${commaInt(runs)} ${simulations(runs)} à des valeurs de ${of} que l'ajustement admet. Toutes les autres valeurs sont maintenues fixes, ${held}, donc l'incertitude réelle est plus grande.`,
      approximateHeld: (level: number, runs: number, of: string, held: string) =>
        `Les fourchettes et la bande du graphique contiennent ${commaInt(level)} % de ${commaInt(runs)} ${simulations(runs)} à des valeurs de ${of} que l'ajustement admet (approximatif : l'échantillonneur de l'ajustement ne s'était pas stabilisé). Toutes les autres valeurs sont maintenues fixes, ${held}, donc l'incertitude réelle est plus grande.`,
    },
    brackets: {
      plain: (level: number, runs: number, of: string) =>
        `les valeurs entre parenthèses et la bande ombrée couvrent ${commaInt(level)} % des ${commaInt(runs)} ${simulations(runs)} faites avec des valeurs de ${of} compatibles avec l'ajustement aux décomptes, toutes les autres valeurs restant fixes ; l'incertitude réelle est donc plus grande`,
      approximate: (level: number, runs: number, of: string) =>
        `les valeurs entre parenthèses et la bande ombrée couvrent ${commaInt(level)} % des ${commaInt(runs)} ${simulations(runs)} faites avec des valeurs de ${of} compatibles avec l'ajustement aux décomptes (résultat approximatif : l'échantillonneur de l'ajustement ne s'était pas stabilisé), toutes les autres valeurs restant fixes ; l'incertitude réelle est donc plus grande`,
      held: (level: number, runs: number, of: string, held: string) =>
        `les valeurs entre parenthèses et la bande ombrée couvrent ${commaInt(level)} % des ${commaInt(runs)} ${simulations(runs)} faites avec des valeurs de ${of} compatibles avec l'ajustement aux décomptes, toutes les autres valeurs restant fixes (${held}) ; l'incertitude réelle est donc plus grande`,
      approximateHeld: (level: number, runs: number, of: string, held: string) =>
        `les valeurs entre parenthèses et la bande ombrée couvrent ${commaInt(level)} % des ${commaInt(runs)} ${simulations(runs)} faites avec des valeurs de ${of} compatibles avec l'ajustement aux décomptes (résultat approximatif : l'échantillonneur de l'ajustement ne s'était pas stabilisé), toutes les autres valeurs restant fixes (${held}) ; l'incertitude réelle est donc plus grande`,
    },
  },
  fit: {
    series: { cases: "Cas déclarés", deaths: "Décès déclarés" },
    perPeriod: (series: string, period: string) => `${series} par ${period}`,
    figure: (series: string, period: string) => `${series} par ${period} et le modèle ajusté`,
    model: "Modèle ajusté",
    band: "Fourchette à 95 % de la courbe ajustée (les décomptes, pris un à un, sont plus dispersés)",
    sentence: (summary: string) => `${summary}.`,
    r0: (r0: number) => `R₀ ${fmtValue(r0)}`,
    r0Interval: (r0: number, low: number, high: number) => `R₀ ${fmtValue(r0)} (intervalle à 95 % : ${fmtValue(low)} à ${fmtValue(high)})`,
    text: (r0: string, counts: number, period: string, series: string) => `${r0} ajusté sur ${commaInt(counts)} ${period} de ${series}`,
    textAlso: (r0: string, counts: number, period: string, series: string, also: string[]) => `${r0} ajusté sur ${commaInt(counts)} ${period} de ${series} ; autres valeurs ajustées : ${and(also)}`,
    also: {
      reportingRate: (share: string) => `taux de déclaration de ${share}`,
      seed: (share: string) => `${share} d'infectés au jour 0`,
      start: (day: number) => `début des décomptes au jour ${day}`,
      deathDelay: (days: number) => `déclaration des décès en moyenne ${fmtValue(days)} ${jours(days)} après la période de contagiosité`,
    },
  },
};
