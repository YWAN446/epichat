import { plural } from "../../plural";
import { commaInt, fmtValue } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

export const activity: Catalogue["activity"] = {
  tools: {
    configure_simulation: "Simulación configurada",
    lookup_disease: "Base de datos de enfermedades",
    fetch_demographics: "Datos demográficos (WPP de la ONU)",
    fetch_health_system: "Sistema de salud (Banco Mundial)",
    fetch_vaccination_coverage: "Cobertura de vacunación",
    run_simulation: "Simulación",
    write_report: "Informe",
    remember: "Memoria",
    describe_parameters: "Lista de parámetros",
    web_search: "Búsqueda web",
    web_fetch: "Página leída",
  },
  status: {
    thinking: "Pensando…",
    tools: {
      configure_simulation: "Configurando la simulación…",
      lookup_disease: "Buscando los parámetros de la enfermedad…",
      fetch_demographics: "Obteniendo los datos demográficos de la ONU…",
      fetch_health_system: "Obteniendo los datos del Banco Mundial sobre el sistema de salud…",
      fetch_vaccination_coverage: "Obteniendo la cobertura de vacunación…",
      run_simulation: "Simulando: suele tardar entre 1 y 2 minutos…",
      write_report: "Redactando el informe…",
      remember: "Guardando en la memoria…",
      describe_parameters: "Preparando la lista de parámetros…",
      web_search: "Buscando en la web…",
      web_fetch: "Leyendo la página…",
    },
    unknownTool: (name: string) => `Ejecutando ${name}…`,
  },
  summary: {
    failed: (tool: string) => `${tool}: error`,
    lookedUp: (disease: string) => `Enfermedad consultada: ${disease}`,
    lookedUpDisease: "Enfermedad consultada en la base de datos",
    newScenario: "Nuevo escenario iniciado",
    configured: "Simulación configurada",
    fetched: (n: number) => `${commaInt(n)} ${plural("es", n, { one: "fuente de datos obtenida", many: "de fuentes de datos obtenidas", other: "fuentes de datos obtenidas" })}`,
    searchedOnce: "Búsqueda web realizada",
    searched: (n: number) => `Búsquedas web realizadas (${commaInt(n)})`,
    read: (n: number) => `${commaInt(n)} ${plural("es", n, { one: "página leída", many: "de páginas leídas", other: "páginas leídas" })}`,
    askedBeforeRunning: "Confirmación pedida antes de simular",
    ran: "Simulación realizada",
    ranIn: (duration: string) => `Simulación realizada en ${duration}`,
    wroteReport: "Informe redactado",
    wroteVersion: (version: number) => `Informe redactado, versión ${version}`,
    remembered: "Guardado en la memoria",
    rememberedThis: (text: string) => `Guardado en la memoria: ${text}`,
    listed: (n: number) => `${commaInt(n)} ${plural("es", n, { one: "parámetro enumerado", many: "de parámetros enumerados", other: "parámetros enumerados" })}`,
  },
  // s and min are the Spanish symbols too
  seconds: (n: number) => `${commaInt(n)} s`,
  minutes: (n: number) => `${fmtValue(n)} min`,
};
