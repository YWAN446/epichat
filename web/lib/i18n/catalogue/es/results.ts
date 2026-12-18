import { plural } from "../../plural";
import { commaInt, fmtValue } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

// "runs" for a run's replicates is "réplicas"; for the simulations behind a fit's band, "simulaciones" (glossary: run).
const replicas = (n: number) => plural("es", n, { one: "réplica", many: "de réplicas", other: "réplicas" });
const simulaciones = (n: number) => plural("es", n, { one: "simulación", many: "de simulaciones", other: "simulaciones" });
const personas = (n: number) => plural("es", n, { one: "persona", many: "de personas", other: "personas" });
const dias = (n: number) => plural("es", n, { one: "día", many: "de días", other: "días" });
const extinguieron = (n: number) => plural("es", n, { one: "se extinguió", other: "se extinguieron" });
const and = (items: string[]) => new Intl.ListFormat("es", { type: "conjunction" }).format(items);

export const results: Catalogue["results"] = {
  label: "Resultados de la simulación",
  tryNext: "Qué probar ahora",
  tiles: {
    peak_day: { label: "Día del pico", soFar: "Día del pico hasta ahora" },
    peak_infected: { label: "Pico de infectados", soFar: "Pico de infectados hasta ahora" },
    attack_rate: { label: "Tasa de ataque", soFar: "Tasa de ataque hasta ahora" },
    infections_per_person: { label: "Infecciones por persona", soFar: "Infecciones por persona hasta ahora" },
    deaths: { label: "Defunciones", soFar: "Defunciones hasta ahora" },
    peak_hospital: { label: "Pico de hospitalizados", soFar: "Pico de hospitalizados hasta ahora" },
    peak_icu: { label: "Pico en UCI", soFar: "Pico en UCI hasta ahora" },
  },
  range: (low: string, high: string) => `${low} a ${high}`,
  steps: (people: number) => `en saltos de ${fmtValue(people)}`,
  onDay: (day: number) => `día ${day}`,
  scale: (people: number) => `1 agente = ${fmtValue(people)} ${personas(people)}, así que las cifras cambian en saltos de ${fmtValue(people)}.`,
  unfinished: "La simulación terminó antes que la epidemia: estas son las cifras hasta ahora, no las finales.",
  replicates: {
    mean: (replicates: number) => `Media de ${commaInt(replicates)} ${replicas(replicates)}, con el valor más bajo y el más alto. El gráfico muestra la réplica central.`,
    median: (replicates: number) => `Mediana de ${commaInt(replicates)} ${replicas(replicates)}, con el valor más bajo y el más alto. El gráfico muestra la réplica central.`,
    allDiedOut: (replicates: number) => `Las ${commaInt(replicates)} ${replicas(replicates)} se extinguieron pronto: las cifras son su mediana, con el valor más bajo y el más alto.`,
    oneTookOff: (died: number, replicates: number) =>
      `${commaInt(died)} de ${commaInt(replicates)} ${replicas(replicates)} ${extinguieron(died)} pronto. Las cifras y el gráfico son de la única que despegó.`,
    someDiedOut: (died: number, replicates: number, tookOff: number) =>
      `${commaInt(died)} de ${commaInt(replicates)} ${replicas(replicates)} ${extinguieron(died)} pronto. Las cifras son la mediana de las ${commaInt(tookOff)} que despegaron, con el valor más bajo y el más alto, y el gráfico muestra la central de ellas.`,
  },
  posterior: {
    of: { r0: "R₀", r0AndSeed: "R₀ y de las infecciones iniciales" },
    held: {
      start_day: "también el día ajustado en que empiezan los recuentos",
      death_delay: "también el retraso ajustado de las defunciones notificadas",
      both: "también el día ajustado en que empiezan los recuentos y el retraso ajustado de las defunciones notificadas",
    },
    note: {
      plain: (level: number, runs: number, of: string) =>
        `Los rangos y la banda del gráfico contienen el ${commaInt(level)} % de ${commaInt(runs)} ${simulaciones(runs)} con valores de ${of} que el ajuste admite. Todos los demás valores se mantienen fijos, así que la incertidumbre real es mayor.`,
      approximate: (level: number, runs: number, of: string) =>
        `Los rangos y la banda del gráfico contienen el ${commaInt(level)} % de ${commaInt(runs)} ${simulaciones(runs)} con valores de ${of} que el ajuste admite (valores aproximados: el muestreador del ajuste no se había estabilizado). Todos los demás valores se mantienen fijos, así que la incertidumbre real es mayor.`,
      held: (level: number, runs: number, of: string, held: string) =>
        `Los rangos y la banda del gráfico contienen el ${commaInt(level)} % de ${commaInt(runs)} ${simulaciones(runs)} con valores de ${of} que el ajuste admite. Todos los demás valores se mantienen fijos, ${held}, así que la incertidumbre real es mayor.`,
      approximateHeld: (level: number, runs: number, of: string, held: string) =>
        `Los rangos y la banda del gráfico contienen el ${commaInt(level)} % de ${commaInt(runs)} ${simulaciones(runs)} con valores de ${of} que el ajuste admite (valores aproximados: el muestreador del ajuste no se había estabilizado). Todos los demás valores se mantienen fijos, ${held}, así que la incertidumbre real es mayor.`,
    },
    brackets: {
      plain: (level: number, runs: number, of: string) =>
        `los rangos entre paréntesis y la banda sombreada contienen el ${commaInt(level)} % de ${commaInt(runs)} ${simulaciones(runs)} con valores de ${of} que admite el ajuste a los recuentos, con todos los demás valores fijos, así que la incertidumbre real es mayor`,
      approximate: (level: number, runs: number, of: string) =>
        `los rangos entre paréntesis y la banda sombreada contienen el ${commaInt(level)} % de ${commaInt(runs)} ${simulaciones(runs)} con valores de ${of} que admite el ajuste a los recuentos (valores aproximados: el muestreador del ajuste no se había estabilizado), con todos los demás valores fijos, así que la incertidumbre real es mayor`,
      held: (level: number, runs: number, of: string, held: string) =>
        `los rangos entre paréntesis y la banda sombreada contienen el ${commaInt(level)} % de ${commaInt(runs)} ${simulaciones(runs)} con valores de ${of} que admite el ajuste a los recuentos, con todos los demás valores fijos (${held}), así que la incertidumbre real es mayor`,
      approximateHeld: (level: number, runs: number, of: string, held: string) =>
        `los rangos entre paréntesis y la banda sombreada contienen el ${commaInt(level)} % de ${commaInt(runs)} ${simulaciones(runs)} con valores de ${of} que admite el ajuste a los recuentos (valores aproximados: el muestreador del ajuste no se había estabilizado), con todos los demás valores fijos (${held}), así que la incertidumbre real es mayor`,
    },
  },
  fit: {
    series: { cases: "Casos notificados", deaths: "Defunciones notificadas" },
    perPeriod: (series: string, period: string) => `${series} por ${period}`,
    figure: (series: string, period: string) => `${series} por ${period} y el modelo ajustado`,
    model: "Modelo ajustado",
    band: "Rango del 95 % de la curva ajustada (los recuentos individuales se dispersan más)",
    sentence: (summary: string) => `${summary}.`,
    r0: (r0: number) => `R₀ ${fmtValue(r0)}`,
    r0Interval: (r0: number, low: number, high: number) => `R₀ ${fmtValue(r0)} (intervalo del 95 %: ${fmtValue(low)} a ${fmtValue(high)})`,
    text: (r0: string, counts: number, period: string, series: string) => `${r0} ajustado a ${commaInt(counts)} ${period} de ${series}`,
    textAlso: (r0: string, counts: number, period: string, series: string, also: string[]) => `${r0} ajustado a ${commaInt(counts)} ${period} de ${series}; otros valores ajustados: ${and(also)}`,
    also: {
      reportingRate: (share: string) => `proporción de notificación del ${share}`,
      seed: (share: string) => `${share} de infectados el día 0`,
      start: (day: number) => `inicio de los recuentos el día ${day}`,
      deathDelay: (days: number) => `notificación de las defunciones en promedio ${fmtValue(days)} ${dias(days)} después del período infeccioso`,
    },
  },
};
