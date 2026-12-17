import type { Catalogue } from "../en";

export const common: Catalogue["common"] = {
  run: (n: number) => `Ejecución ${n}`,
  days: "Días",
  loadingCurve: "Cargando la curva…",
};
