import type { Catalogue } from "../en";

export const common: Catalogue["common"] = {
  run: (n: number) => `Simulation ${n}`,
  save: "Enregistrer",
  cancel: "Annuler",
  retry: "Réessayer",
  opensInNewTab: "(s'ouvre dans un nouvel onglet)",
  loadingCurve: "Chargement de la courbe…",
};
