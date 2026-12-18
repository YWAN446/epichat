import { plural } from "../../plural";
import { commaInt, fmtValue } from "../../../sim/pyformat";
import type { Catalogue } from "../en";
import { quantities } from "./quantities";

// The parameters by the names the screen gives them; a value with its unit beside the name, so that no noun agrees with a
// number written by the caller.
const label = quantities.parameterLabels;
const personas = (n: number) => plural("es", n, { one: "persona", many: "de personas", other: "personas" });
const infecciones = (n: number) => plural("es", n, { one: "infección", many: "de infecciones", other: "infecciones" });
const dias = (n: number) => plural("es", n, { one: "día", many: "de días", other: "días" });
// the source in the brackets, so that the sentence closes after its address
const outside = (named: string, disease: string, range: string, source: string) => `${named}, fuera del rango de la bibliografía (${disease}: ${range}; fuente: ${source}).`;
const seedMakes = (made: number, inFirst: string) => `Esas infecciones iniciales causan alrededor de ${commaInt(made)} ${infecciones(made)} ${inFirst}, antes incluso de que crezca el brote`;
const startsAbove = "así que el modelo empieza por encima de los recuentos: el ajuste puede entonces dejar el inicio en el día 0 o dar un R₀ demasiado bajo";
const rise = "Los recuentos suben hasta un pico y vuelven a bajar, y hasta el pico suman";
const poor = "así que el ajuste puede seguir el ascenso o el descenso, pero no ambos, y será deficiente";
const notDown = "Se ajusta la proporción de notificación, pero los recuentos no terminan muy por debajo de su pico";
const sameCounts =
  "Los recuentos solo indican la proporción notificada donde el brote baja por falta de personas susceptibles: antes, un brote grande notificado en una proporción baja y uno pequeño notificado en una proporción alta dan los mismos recuentos";
const noMatrix = "No hay matriz de contactos para este lugar";

export const notes: Catalogue["notes"] = {
  sentences: (items: string[]) => items.join(" "),
  literature: {
    r0: (value: string, disease: string, range: string, source: string) => outside(`${label.r0} ≈ ${value}`, disease, range, source),
    infectiousPeriod: (value: string, disease: string, range: string, source: string) => outside(`${label.infectious_days} (días): ${value}`, disease, range, source),
    incubationPeriod: (value: string, disease: string, range: string, source: string) => outside(`${label.incubation_days} (días): ${value}`, disease, range, source),
    fatalityPercent: (value: string, disease: string, range: string, source: string) => outside(`${label.fatality_rate}: ${value} %`, disease, `${range} %`, source),
    fatalityShare: (value: string, disease: string, range: string, source: string) => outside(`${label.fatality_rate}: ${value}`, disease, range, source),
    contacts: (value: string, disease: string, range: string, source: string) => outside(`${label.average_contacts_daily}: ${value}`, disease, range, source),
    immunityDuration: (value: string, disease: string, range: string, source: string) => outside(`${label.immunity_duration} (días): ${value}`, disease, range, source),
    asymptomaticPercent: (value: string, disease: string, range: string, source: string) => outside(`${label.asymptomatic_fraction}: ${value}`, disease, `${range} %`, source),
    asymptomaticFraction: (value: string, disease: string, range: string, source: string) => outside(`${label.asymptomatic_fraction}: ${value}`, disease, range, source),
    asymptomaticInUnit: (value: string, disease: string, range: string, unit: string, source: string) => outside(`${label.asymptomatic_fraction}: ${value}`, disease, `${range} ${unit}`, source),
  },
  seedAbove: {
    fitted: (people: number) =>
      `El día en que empiezan los recuentos se ajusta, así que la simulación empieza con sus infecciones iniciales (${commaInt(people)} ${personas(people)}) y el ajuste sitúa los recuentos en un día posterior.`,
    inFirst: { day: "en el primer día", week: "en la primera semana", days: (days: number) => `en los primeros ${commaInt(days)} días` },
    makes: {
      atRate: {
        first: (made: number, inFirst: string, count: number, infections: number) =>
          `${seedMakes(made, inFirst)}, y el primer recuento es ${fmtValue(count)}, alrededor de ${commaInt(infections)} ${infecciones(infections)} con la proporción de notificación indicada, ${startsAbove}.`,
        aboveZero: (made: number, inFirst: string, count: number, infections: number) =>
          `${seedMakes(made, inFirst)}, y el primer recuento mayor que cero es ${fmtValue(count)}, alrededor de ${commaInt(infections)} ${infecciones(infections)} con la proporción de notificación indicada, ${startsAbove}.`,
      },
      allReported: {
        first: (made: number, inFirst: string, count: number) => `${seedMakes(made, inFirst)}, y el primer recuento es ${fmtValue(count)}, ${startsAbove}.`,
        aboveZero: (made: number, inFirst: string, count: number) => `${seedMakes(made, inFirst)}, y el primer recuento mayor que cero es ${fmtValue(count)}, ${startsAbove}.`,
      },
      rateFitted: {
        first: (made: number, inFirst: string, count: number) => `${seedMakes(made, inFirst)}, y el primer recuento es ${fmtValue(count)}, ${startsAbove} o una proporción de notificación demasiado baja.`,
        aboveZero: (made: number, inFirst: string, count: number) =>
          `${seedMakes(made, inFirst)}, y el primer recuento mayor que cero es ${fmtValue(count)}, ${startsAbove} o una proporción de notificación demasiado baja.`,
      },
    },
    setSeed: "Usa como infecciones iniciales los primeros casos del brote (1 si no los conoces).",
  },
  turn: {
    rise: {
      atRate: {
        someImmune: (infections: number, share: string, people: number) =>
          `${rise} ${commaInt(infections)} ${infecciones(infections)} con la proporción de notificación indicada: el ${share} de las ${commaInt(people)} ${personas(people)} que empiezan siendo susceptibles.`,
        noneImmune: (infections: number, share: string, people: number) =>
          `${rise} ${commaInt(infections)} ${infecciones(infections)} con la proporción de notificación indicada: el ${share} de las ${commaInt(people)} ${personas(people)}, que empiezan todas siendo susceptibles.`,
      },
      allReported: {
        someImmune: (infections: number, share: string, people: number) =>
          `${rise} ${commaInt(infections)} ${infecciones(infections)} si cada infección se cuenta como notificada: el ${share} de las ${commaInt(people)} ${personas(people)} que empiezan siendo susceptibles.`,
        noneImmune: (infections: number, share: string, people: number) =>
          `${rise} ${commaInt(infections)} ${infecciones(infections)} si cada infección se cuenta como notificada: el ${share} de las ${commaInt(people)} ${personas(people)}, que empiezan todas siendo susceptibles.`,
      },
    },
    turnsDown: (share: string, r: string, days: number) =>
      `Nada en este escenario cambia mientras duran los recuentos, así que el brote del modelo solo baja cuando escasean las personas susceptibles, y uno que baja con el ${share} de ellas infectadas tiene al inicio un número de reproducción de alrededor de ${r}, que tarda ${commaInt(days)} ${dias(days)} o más en duplicarse.`,
    climb: {
      week: (from: number, peak: number, days: number) => `Los recuentos pasaron de ${fmtValue(from)} a ${fmtValue(peak)} por semana en ${days} ${dias(days)}, ${poor}.`,
      perDays: (from: number, peak: number, step: number, days: number) => `Los recuentos pasaron de ${fmtValue(from)} a ${fmtValue(peak)} cada ${commaInt(step)} días en ${days} ${dias(days)}, ${poor}.`,
      addedUp: (from: number, peak: number, step: number, counts: number, days: number) =>
        `Los recuentos pasaron de ${fmtValue(from)} a ${fmtValue(peak)} cada ${commaInt(step)} días (${commaInt(counts)} recuentos sumados) en ${days} ${dias(days)}, ${poor}.`,
    },
    missing: {
      atRate: "Puede faltar: personas inmunes al inicio (por una infección previa o por la vacunación), una proporción de notificación más baja que la indicada o la medida que hizo bajar el brote (una intervención con su día de inicio).",
      allReported: "Puede faltar: personas inmunes al inicio (por una infección previa o por la vacunación), una proporción de notificación menor que 1 o la medida que hizo bajar el brote (una intervención con su día de inicio).",
    },
    riseAlone: "Para obtener el R₀ solo del ascenso, usa únicamente los recuentos hasta el pico.",
  },
  rate: {
    end: {
      underTwoWeeks: `${notDown} (cubren menos de dos semanas).`,
      underTwoSpans: (days: number) => `${notDown} (cubren menos de dos períodos de ${commaInt(days)} días).`,
      underTwo: `${notDown} (hay menos de dos recuentos).`,
      lastTwoWeeks: (share: string) => `${notDown} (las dos últimas semanas promedian el ${share} del pico).`,
      lastTwoSpans: (days: number, share: string) => `${notDown} (los dos últimos períodos de ${commaInt(days)} días promedian el ${share} del pico).`,
      lastTwo: (share: string) => `${notDown} (los dos últimos recuentos promedian el ${share} del pico).`,
    },
    matched: {
      seed: `${sameCounts}, con las infecciones iniciales ajustadas para que coincidan.`,
      start: `${sameCounts}, con el día en que empiezan los recuentos ajustado para que coincidan.`,
    },
    anywhere: "La proporción ajustada puede entonces acabar en cualquier valor, incluso en el más bajo que permite la búsqueda, con la mayor parte de la población infectada.",
    giveRate: "Indica una proporción de notificación (1 cuenta cada infección como notificada) sin ajustarla, y ajusta la proporción solo con recuentos que cubran el descenso.",
  },
  diseaseDeathsOnly: "Las defunciones de esta simulación son solo las defunciones por la enfermedad; las de todas las causas, incluida la enfermedad, no aparecen en ningún gráfico.",
  late: {
    treatment: (delay: number, infectious: number) =>
      `El tratamiento empieza ${delay} ${dias(delay)} después de que una persona se vuelva infecciosa, pero el período infeccioso dura en promedio ${infectious} ${dias(infectious)}: la mayoría se recupera antes, así que cambia poco. Un retraso más corto le permitiría actuar.`,
    isolation: (delay: number, infectious: number) =>
      `El aislamiento empieza ${delay} ${dias(delay)} después de que una persona se vuelva infecciosa, pero el período infeccioso dura en promedio ${infectious} ${dias(infectious)}: la mayoría se recupera antes, así que cambia poco. Un retraso más corto le permitiría actuar.`,
  },
  keptBeta: {
    reference: (from: number, to: number) => `Al aplicar esta referencia se mantuvo la tasa de transmisión (β), así que el R₀ pasó de ${from} a ${to}.`,
    web: (from: number, to: number) => `Al aplicar estos valores de la web se mantuvo la tasa de transmisión (β), así que el R₀ pasó de ${from} a ${to}.`,
    referenceLost: (r0: string) => `La referencia de R₀ elegida antes (${r0}) ya no se aplica.`,
    webLost: (r0: string) => `El R₀ de la fuente web confirmado antes (${r0}) ya no se aplica.`,
    setByReference: "Para fijarlo, pide un R₀ o vuelve a elegir una referencia de R₀.",
    setByWeb: "Para fijarlo, pide un R₀ o vuelve a dar el R₀ de los valores de la web.",
  },
  fitEnded: {
    fit: (fit: string, lever: string, value: number) =>
      `Este cambio en las intervenciones puso fin al ajuste (${fit}) y conservó el valor ajustado (${lever}: ${fmtValue(value)}), así que la próxima simulación muestra el cambio frente a la simulación de referencia ajustada.`,
    fitAgain: "Para volver a ajustar con el cambio aplicado, pide de nuevo el ajuste.",
    calibration: (found: string) => `Este cambio en las intervenciones puso fin a la calibración y conservó lo que esta había encontrado (${found}), así que la próxima simulación muestra el cambio frente a la simulación de referencia calibrada.`,
    calibrationAgain: "Para volver a ajustar con el cambio aplicado, pide de nuevo la calibración (lo adecuado si la medida ya estaba en vigor mientras se contaban los casos).",
    levers: { beta: "tasa de transmisión", network_beta: "multiplicador de la red", rel_sus_cv: "variación de la susceptibilidad", behavior_response: "respuesta conductual" },
  },
  areaLarger: (area: string, population: number, country: string, countryPopulation: number) =>
    `La población de la zona (${area}: ${commaInt(population)}) es mayor que la del país (${country}: ${commaInt(countryPopulation)}); comprueba la cifra.`,
  noMatrix: {
    backToDefault: (country: string) =>
      `${noMatrix}, así que los contactos por edad vuelven a la matriz ilustrativa por defecto (antes eran los de otro país: ${country}), con las edades propias del lugar.`,
    keptByHand: `${noMatrix}: los contactos por edad siguen siendo los fijados en la conversación, con las edades propias del lugar.`,
    keptDefault: `${noMatrix}: los contactos por edad siguen siendo los de la matriz ilustrativa por defecto, con las edades propias del lugar.`,
  },
  heldForChoice: "Aún no se ha simulado: los casos iniciales son menos que las personas que representa un agente, así que EpiChat te pregunta cómo simularlos.",
};
