import { plural } from "../../plural";
import { commaInt } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

export const share: Catalogue["share"] = {
  heading: "Partager cette conversation",
  explanation: "Toute personne disposant du lien peut lire cette conversation telle qu'elle est maintenant. Votre adresse e-mail n'est pas affichée.",
  linkLabel: "Lien de partage",
  copy: "Copier",
  copied: "Copié",
  snapshot: (date: string, turns: number) => `Instantané du ${date} · ${commaInt(turns)} ${plural("fr", turns, { one: "échange", many: "d'échanges", other: "échanges" })}`,
  update: "Mettre à jour l'instantané",
  stop: "Arrêter le partage",
  create: "Créer un lien",
  nothingYet: "Rien à partager pour l'instant.",
  failed: "Une erreur s'est produite. Veuillez réessayer.",
  page: {
    takenOn: (date: string) => `Instantané d'une conversation EpiChat, partagé le ${date} par l'une des personnes qui utilisent l'application`,
    viewReport: "Voir le rapport",
    noReport: "Aucun rapport n'a été rédigé.",
    footer: "EpiChat est un prototype de recherche de l'Université Emory.",
    unavailable: "Cette conversation partagée n'est plus disponible.",
  },
};
