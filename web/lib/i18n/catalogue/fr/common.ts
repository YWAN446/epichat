import type { Catalogue } from "../en";

export const common: Catalogue["common"] = {
  run: (n: number) => `Simulation ${n}`,
  days: "Jours",
  loadingCurve: "Chargement de la courbe…",
  signOut: "Se déconnecter",
  close: "Fermer",
  working: "En cours…",
};
