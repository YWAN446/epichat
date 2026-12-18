import { plural } from "../../plural";
import { commaInt } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

// A run is named as the Runs section names it ("Simulación 3", common.run), and used as a name, without an article: the
// notes start with the runs they are about, then a colon. "runs" for a run's replicates is "réplicas"; for the simulations
// behind a fit's band, "simulaciones" (glossary: run).
const list = (items: string[]) => new Intl.ListFormat("es", { type: "conjunction" }).format(items);
const replicas = (n: number) => plural("es", n, { one: "réplica", many: "de réplicas", other: "réplicas" });
const simulaciones = (n: number) => plural("es", n, { one: "simulación", many: "de simulaciones", other: "simulaciones" });
const dias = (n: number) => plural("es", n, { one: "día", many: "de días", other: "días" });
const extinguieron = (n: number) => plural("es", n, { one: "se extinguió", other: "se extinguieron" });
const quedan = (n: number) => plural("es", n, { one: "queda", other: "quedan" });
/** The runs a note is about, as the subject of its sentence after the colon. */
const terminaron = (runs: string[]) => plural("es", runs.length, { one: "la simulación terminó", other: "las simulaciones terminaron" });
const guardadas = (runs: string[]) => plural("es", runs.length, { one: "guardada", other: "guardadas" });

export const report: Catalogue["report"] = {
  list,
  results: {
    caption: "Resultados por simulación",
    columns: {
      run: "Simulación",
      peakDay: "Día del pico",
      peakInfected: "Pico de infectados",
      attackRate: "Tasa de ataque",
      perPerson: "Infecciones por persona",
      someAgain: "Tasa de ataque (infecciones por persona donde las personas pueden volver a infectarse)",
      deaths: "Defunciones por la enfermedad",
      hospital: "Pico de hospitalizados",
      icu: "Pico en UCI",
      delivered: {
        vaccine: "Dosis",
        treatment: "Tratamientos administrados",
        testing: "Pruebas",
        cured_testing: "Curados tras una prueba positiva",
        isolation: "Personas aisladas",
      },
    },
    withRange: (value: string, range: string) => `${value} (${range})`,
    soFar: (value: string) => `${value} hasta ahora`,
    difference: {
      caption: (run: string) => `Diferencia con respecto a ${run}`,
      captionBare: (run: string) => `Diferencia con respecto a ${run} (sin intervenciones)`,
      columns: { run: "Simulación", peakDay: "Día del pico", peakInfected: "Pico de infectados", infections: "Infecciones", deaths: "Defunciones por la enfermedad" },
      sameDay: "mismo día",
      later: (shift: number) => `+${commaInt(shift)} ${dias(shift)}`,
      earlier: (shift: number) => `−${commaInt(shift)} ${dias(shift)}`,
      noChange: "sin cambios",
      share: (change: string, share: string) => `${change} (${share} %)`,
      points: (change: string, points: string) => `${change} (${points} puntos porcentuales de tasa de ataque)`,
    },
    warningOn: (run: string, check: string) => `Advertencia en ${run}: ${check}.`,
    endedEarly: (runs: string[]) => `${list(runs)}: ${terminaron(runs)} antes que la epidemia; las cifras marcadas «hasta ahora» no son definitivas.`,
    olderRuns: (runs: string[], date: string) =>
      `${list(runs)}: el pico y la curva cuentan solo a los infecciosos (simulaciones anteriores al ${date}); las demás simulaciones cuentan a todos los infectados, incluidos los expuestos.`,
    posterior: (run: string, brackets: string) => `${run}: ${brackets}.`,
    medians: (runs: string[]) =>
      `${list(runs)}: cada cifra es la mediana de las réplicas de la simulación que despegaron, con el valor más bajo y el más alto entre paréntesis. La figura muestra la réplica central.`,
    mediansAndMeans: (runs: string[], means: string[], date: string) =>
      `${list(runs)}: cada cifra es la mediana de las réplicas de la simulación que despegaron (la media de todas ellas en ${list(means)}, ${guardadas(means)} antes del ${date}), con el valor más bajo y el más alto entre paréntesis. La figura muestra la réplica central.`,
    diedOut: (run: string, died: number, replicates: number) =>
      `${run}: ${commaInt(died)} de ${commaInt(replicates)} ${replicas(replicates)} ${extinguieron(died)} pronto y ${quedan(died)} fuera de sus cifras y de su curva.`,
    allDiedOut: (run: string, replicates: number) => `${run}: ${commaInt(replicates)} de ${commaInt(replicates)} ${replicas(replicates)} se extinguieron pronto.`,
    noCurve: (run: string) => `${run}: su curva no está disponible.`,
    day: "Día",
    infected: {
      alone: "Personas infectadas a lo largo del tiempo, todas las simulaciones",
      first: "Personas infectadas a lo largo del tiempo, todas las simulaciones.",
      withShaded: (shaded: string) => `Personas infectadas a lo largo del tiempo, todas las simulaciones. ${shaded}`,
      axis: "Personas infectadas",
    },
    band: {
      replicates: (whose: string[]) => `La banda sombreada va del percentil 10 al percentil 90 de ${list(whose)}.`,
      replicatesOf: (runs: string[], whose: string[]) => `La banda sombreada de ${list(runs)} va del percentil 10 al percentil 90 de ${list(whose)}.`,
      ofRun: (run: string, replicates: number) => `las ${commaInt(replicates)} ${replicas(replicates)} de ${run}`,
      ofRunTookOff: (run: string, replicates: number) => `las ${commaInt(replicates)} ${replicas(replicates)} de ${run} que despegaron`,
      ofRunUncounted: (run: string) => `las réplicas de ${run}`,
      fit: (run: string, runs: number) =>
        `La banda sombreada de ${run} contiene el 95 % de las curvas con los valores que admite el ajuste a los recuentos (${commaInt(runs)} ${simulaciones(runs)}), con todos los demás valores fijos.`,
      fitUncounted: (run: string) => `La banda sombreada de ${run} contiene el 95 % de las curvas con los valores que admite el ajuste a los recuentos, con todos los demás valores fijos.`,
      fits: (runs: string[]) => `La banda sombreada de ${list(runs)} contiene el 95 % de las curvas de cada simulación con los valores que admite el ajuste a los recuentos, con todos los demás valores fijos.`,
    },
    cumulative: {
      caption: "Infecciones acumuladas por simulación. Entre dos simulaciones de la misma población y el mismo modelo, la distancia entre sus líneas en un día son las infecciones evitadas hasta ese día.",
      axis: "Infecciones acumuladas",
    },
    rt: {
      caption:
        "El número de reproducción efectivo a lo largo del tiempo (el Rt de Starsim): a cuántas personas infecta un caso ese día, dadas las medidas vigentes y la proporción de personas aún susceptibles. Las infecciones aumentan mientras está por encima de 1 y disminuyen por debajo.",
      missing:
        "No disponible para todas las simulaciones: no lo está para una simulación con contactos que solo pueden simularse con agentes (entre ellos hogares, escuelas y lugares de trabajo), con tratamiento, pruebas o aislamiento, para una simulación larga de un modelo dividido en muchos grupos ni para una simulación hecha antes de que se añadiera esta figura.",
      axis: "Número de reproducción (Rt)",
      level: "Rt = 1",
    },
    shaded: (spans: string[]) => `Sombreado: ${spans.join("; ")}.`,
    calibration: {
      caption: (run: string, series: string) => `${run}: ${series} y modelo ajustado.`,
      captionBand: (run: string, series: string) => `${run}: ${series} y modelo ajustado, con el rango del 95 % de la curva ajustada sombreado (cada recuento por separado se dispersa más).`,
    },
    byAge: {
      caption: (run: string) => `${run} por grupo de edad.`,
      figure: (run: string) => `${run}: nuevas infecciones al día en cada grupo de edad.`,
      axis: "Nuevas infecciones por día",
    },
  },
  checks: {
    early_fadeout: { nobody: "no hubo ninguna infección inicial", diedOut: "el brote se extinguió pronto" },
    instant_peak: "el pico son las propias infecciones iniciales",
    sub_person_rebound: "las infecciones bajaron de una persona y volvieron a aumentar",
    cfr_out_of_range: "la letalidad está fuera del rango de la literatura",
  },
};
