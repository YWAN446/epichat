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
};
