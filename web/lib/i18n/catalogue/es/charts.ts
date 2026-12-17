import { plural } from "../../plural";
import { commaInt, fmtValue } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

// "runs" for a run's replicates is "réplicas" here, never "simulaciones" (glossary: replicate).
const replicas = (n: number) => plural("es", n, { one: "réplica", many: "de réplicas", other: "réplicas" });
const averted = (n: number) => plural("es", n, { one: "infección evitada", many: "de infecciones evitadas", other: "infecciones evitadas" });
const more = (n: number) => plural("es", n, { one: "infección más", many: "de infecciones más", other: "infecciones más" });

export const charts: Catalogue["charts"] = {
  views: {
    infected: "Infectados actualmente",
    compartments: "Compartimentos",
    incidence: "Incidencia",
    cumulative: "Acumulado",
    deaths: "Defunciones",
    hospital: "Hospital",
    rt: "Rt",
    age: "Por edad",
    replicates: "Réplicas",
  },
  modelDiagram: "Diagrama del modelo",
  compareViews: {
    infected: "Infectados actualmente",
    incidence: "Infecciones nuevas por día",
    cumulative: "Infecciones acumuladas",
    averted: "Infecciones evitadas",
    rt: "Número de reproducción (Rt)",
  },
  viewsLabel: "Vista del gráfico",
  stacked: "Apilado",
  logScale: "Escala logarítmica",
  unavailable: "Serie no disponible.",
  day: (day: number) => `Día ${day}`,
  readout: (line: string, value: string) => `${line}: ${value}`,
  lines: {
    n_infected: "Infectados actualmente",
    n_susceptible: "Susceptibles",
    n_exposed: "Expuestos",
    n_infectious: "Infecciosos",
    n_recovered: "Recuperados",
    new_infections: "Infecciones nuevas por día",
    cum_infections: "Infecciones acumuladas",
    cum_deaths: "Defunciones acumuladas por la enfermedad",
    n_hospital: "Hospitalizados",
    n_icu: "En UCI",
    rt: "Número de reproducción (Rt)",
  },
  age: (ages: string) => `${ages} años`,
  ageGroup: (group: number) => `Grupo de edad ${group}`,
  ageGroups: (first: number, last: number) => `Grupos de edad ${first} a ${last}`,
  replicate: (replicate: number) => `Réplica ${replicate}`,
  replicateShown: "La réplica mostrada",
  replicates: {
    each: (drawn: number) => `Cada una de las ${commaInt(drawn)} ${replicas(drawn)}`,
    eachOf: (drawn: number, total: number) => `Cada una de ${commaInt(drawn)} de las ${commaInt(total)} ${replicas(total)}`,
    eachWithDiedOut: (drawn: number) => `Cada una de las ${commaInt(drawn)} ${replicas(drawn)}, incluidas las que se extinguieron pronto`,
    eachOfWithDiedOut: (drawn: number, total: number) => `Cada una de ${commaInt(drawn)} de las ${commaInt(total)} ${replicas(total)}, incluidas las que se extinguieron pronto`,
  },
  band: {
    replicates: (replicates: number) => `10 a 90 % de ${commaInt(replicates)} ${replicas(replicates)}`,
    allReplicates: "10 a 90 % de las réplicas",
    fit: "Rango del 95 % del ajuste",
  },
  reference: {
    rt: "Rt = 1: cada caso infecta a otra persona",
    beds: (beds: number) => `Todas las camas de hospital (${fmtValue(beds)}, para cualquier causa)`,
    aboveTheChart: (level: string) => `${level} (por encima del gráfico)`,
  },
  shaded: (spans: string[]) => `Sombreado: ${spans.join("; ")}`,
  moreViews: (views: string) => `Más vistas de esta simulación en la sección Simulaciones: ${views}.`,
  rt: {
    missing: {
      agents: "sus contactos solo pueden simularse con agentes, y el Rt se calcula a partir del modelo compartimental",
      measures: "el tratamiento, las pruebas y el aislamiento reducen las infecciones de un modo que el Rt no contabiliza",
      long: "su modelo tiene muchos grupos en una simulación larga, y el Rt tardaría demasiado en calcularse",
    },
    run: (run: number) => `La simulación ${run} no tiene número de reproducción.`,
    runBecause: (run: number, why: string) => `La simulación ${run} no tiene número de reproducción: ${why}.`,
    thisRun: "Esta simulación no tiene la vista del número de reproducción (Rt).",
    thisRunBecause: (why: string) => `Esta simulación no tiene la vista del número de reproducción (Rt): ${why}.`,
  },
  compare: {
    title: "Comparar simulaciones",
    runsLabel: "Simulaciones que comparar",
    viewsLabel: "Qué comparar",
    pick: "Elige las simulaciones que quieres comparar.",
    noRt: "Ninguna de estas simulaciones tiene número de reproducción.",
    nothing: "Estas simulaciones no tienen nada que mostrar en esta vista.",
    rtLevel: "Línea discontinua: Rt = 1",
    figure: (view: string, lines: string) => `${view}: ${lines}`,
    against: (run: number, baseline: number) => `Simulación ${run} frente a la simulación ${baseline}`,
    measureOfRun: (run: number, span: string) => `Simulación ${run}: ${span}`,
    averted: (run: number, baseline: number, infections: number) => `Simulación ${run} frente a la simulación ${baseline}: ${commaInt(infections)} ${averted(infections)}`,
    avertedShare: (run: number, baseline: number, infections: number, share: string) =>
      `Simulación ${run} frente a la simulación ${baseline}: ${commaInt(infections)} ${averted(infections)} (${share} % menos)`,
    more: (run: number, baseline: number, infections: number) => `Simulación ${run} frente a la simulación ${baseline}: ${commaInt(infections)} ${more(infections)}`,
    moreShare: (run: number, baseline: number, infections: number, share: string) =>
      `Simulación ${run} frente a la simulación ${baseline}: ${commaInt(infections)} ${more(infections)} (${share} % más)`,
    byChance: "Las simulaciones con agentes varían por azar: estas cifras son de la única réplica dibujada de cada una, así que pueden diferir de la tabla de un informe.",
  },
  byAge: {
    columns: {
      age: "Edad",
      people: "Personas",
      infections: "Infecciones",
      attackRate: "Tasa de ataque",
      perPerson: "Infecciones por persona",
      deaths: "Defunciones por la enfermedad",
    },
    share: (share: string) => `${share} %`,
    note: {
      people: "Las personas son las de cada grupo al inicio de la simulación; las infecciones no incluyen a las personas infectadas para iniciar el brote.",
      overHundred: (note: string) =>
        `${note} Un porcentaje superior al 100 %: durante la simulación hay personas que pasan a un grupo al envejecer o que nacen en él, así que el grupo tuvo más infecciones que personas al inicio.`,
      ofShownReplicate: (note: string) => `De la única réplica mostrada, no de la mediana de las réplicas. ${note}`,
    },
  },
  diagram: {
    states: {
      S: "Susceptibles",
      E: "Expuestos",
      I: "Infecciosos",
      A: "Asintomáticos",
      R: "Recuperados",
      INS: "Infecciosos sin síntomas",
      ISy: "Sintomáticos",
      ISev: "Graves (hospitalizados)",
      ICr: "Críticos (UCI)",
    },
    death: "Defunción",
    flows: {
      infection: "infección",
      onset: "fin de latencia",
      recovery: "recuperación",
      death: "defunción",
      asymp_recovery: "recuperación",
      waning: "pérdida de inmunidad",
      symptoms: "síntomas",
      severe: "grave",
      critical: "crítico",
      outcome: "desenlace",
      deaths: "defunciones",
    },
    statesLabel: (states: string) => `Estados del modelo: ${states}`,
    caption: "Los estados por los que pasa una persona, según el propio diagrama de Starsim para este modelo. Línea discontinua: transmisión. La vacunación, el tratamiento y otras medidas actúan sobre estas flechas y no se dibujan.",
    captionWithBackground:
      "Los estados por los que pasa una persona, según el propio diagrama de Starsim para este modelo. Línea discontinua: transmisión. La vacunación, el tratamiento y otras medidas actúan sobre estas flechas y no se dibujan; tampoco los nacimientos ni las defunciones por otras causas, que se producen en todos los estados.",
    rates: "Tasas y duraciones",
    transition: (name: string, from: string, to: string, detail: string) => `${name} (${from} → ${to}): ${detail}`,
  },
  runs: {
    empty: "Cada simulación que hagas aparece aquí con sus cifras principales y su gráfico.",
    numbersSkip: "Las simulaciones se numeran en el orden en que se hicieron. Un número que falta aquí corresponde a una respuesta que no se conservó.",
  },
  card: {
    coldStart: (duration: string) => `${duration}, arranque en frío`,
    interventions: "intervenciones",
    withCoverage: (intervention: string, percent: number) => `${intervention} ${commaInt(percent)} %`,
    repairs: (repairs: number) => `Correcciones (${commaInt(repairs)})`,
    dataSources: (sources: number) => `Fuentes de datos (${commaInt(sources)})`,
  },
};
