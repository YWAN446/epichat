import { plural } from "../../plural";
import { commaInt } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

export const dashboard: Catalogue["dashboard"] = {
  tabs: {
    details: "Cette conversation",
    profile: "Profil",
  },
  intro: "Ce que cette conversation a mis en place et produit : le scénario, ses données, chaque simulation et le rapport.",
  sections: {
    scenario: "Scénario",
    data: "Données",
    parameters: "Paramètres",
    runs: "Simulations",
    report: "Rapport",
    activity: "Activité",
  },
  showFewer: "Afficher moins",
  activityEmpty: "Chaque étape de l'assistant s'affiche ici au fil de son travail.",
  report: {
    empty: "Demandez un rapport à l'assistant : il apparaîtra ici, avec ses téléchargements.",
    facts: (version: number, sections: number, words: number) =>
      `Version ${version} · ${commaInt(sections)} ${plural("fr", sections, { one: "section", many: "de sections", other: "sections" })} · environ ${words} ${plural("fr", words, { one: "mot", many: "de mots", other: "mots" })} de texte`,
    factsInCharacters: (version: number, sections: number, count: number) =>
      `Version ${version} · ${commaInt(sections)} ${plural("fr", sections, { one: "section", many: "de sections", other: "sections" })} · environ ${commaInt(count)} ${plural("fr", count, { one: "caractère", many: "de caractères", other: "caractères" })} de texte`,
    readyLabel: "Rapport prêt :",
    ready: (ready: string, title: string, version: number) => `${ready} ${title} (version ${version})`,
    lineLabel: "Rapport",
  },
  downloads: {
    open: "Ouvrir",
    starsimCode: "Télécharger le code Starsim",
    starsimCodeBusy: "Code Starsim…",
    starsimCodeAbout: "Un script Python qui relance cette simulation dans Starsim.",
    failed: "Le téléchargement a échoué. Veuillez réessayer.",
  },
};
