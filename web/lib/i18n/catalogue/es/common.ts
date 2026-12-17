import type { Catalogue } from "../en";

export const common: Catalogue["common"] = {
  run: (n: number) => `Simulación ${n}`,
  save: "Guardar",
  cancel: "Cancelar",
  retry: "Reintentar",
  opensInNewTab: "(se abre en una pestaña nueva)",
  loadingCurve: "Cargando la curva…",
};
