import type { Catalogue } from "../en";

export const common: Catalogue["common"] = {
  run: (n: number) => `Exécution ${n}`,
  days: "Jours",
  loadingCurve: "Chargement de la courbe…",
};
