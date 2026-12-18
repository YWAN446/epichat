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
const startsAbove = "así que el modelo empieza por encima de los recuentos: el ajuste puede entonces dejar que los recuentos empiecen en el día 0 o dar un R₀ demasiado bajo";
const rise = "Los recuentos suben hasta un pico y vuelven a bajar, y hasta el pico suman";
const poor = "así que el ajuste puede seguir el ascenso o el descenso, pero no ambos, y será deficiente";
const notDown = "Se ajusta la proporción de notificación, pero los recuentos no terminan muy por debajo de su pico";
const sameCounts =
  "Los recuentos solo indican la proporción notificada donde el brote baja por falta de personas susceptibles: antes, un brote grande notificado en una proporción baja y uno pequeño notificado en una proporción alta dan los mismos recuentos";
const noMatrix = "No hay matriz de contactos para este lugar";

// A fit's notes (notes.fit): the options to consider, one or two whole items, the second after "o bien" since the first may
// hold an "o" of its own; a list of names joined by "y"; and the sentences that differ only by the counts or series they name.
const either = (options: string[]) => options.join(", o bien ");
const and = (items: string[]) => new Intl.ListFormat("es", { type: "conjunction" }).format(items);
const intentos = (n: number) => plural("es", n, { one: "intento", many: "de intentos", other: "intentos" });
const lejos = (counts: string) => (share: string, options: string[]) =>
  `La curva ajustada está lejos de ${counts} (en promedio, se aleja de ellos un ${share} del recuento medio), así que este R₀ no los describe bien${options.length > 0 ? `: considera ${either(options)}` : ""}.`;
const aleja = (counts: string) => (share: string) =>
  `En promedio, la curva ajustada se aleja de ${counts} un ${share} del recuento medio: más que su propia media, algo que no le ocurre a una curva que los sigue. Da el R₀ por no ajustado.`;
const dispersion = (counts: string) =>
  `El ajuste dio a ${counts} la mayor dispersión alrededor de su curva que permite la búsqueda, que es lo que hace un ajuste cuando su curva no sigue los recuentos: da el R₀ por no ajustado.`;
const fuera = (series: string, one: string) => {
  const uno = (first: string) =>
    `Se dejó fuera del ajuste el recuento de ${series} ${first}: con el retraso, ${one} entonces procede de una infección anterior al inicio de la simulación, que el modelo no incluye. Para usarlo, ajusta el día en que empiezan los recuentos.`;
  const varios = (first: string) =>
    `Se dejaron fuera del ajuste los recuentos de ${series} ${first}: con el retraso, ${one} entonces procede de una infección anterior al inicio de la simulación, que el modelo no incluye. Para usarlos, ajusta el día en que empiezan los recuentos.`;
  return {
    day: uno("del primer día"),
    week: uno("de la primera semana"),
    ofDays: (days: number) => uno(`del primer período de ${fmtValue(days)} ${dias(days)}`),
    days: (n: number) => varios(`de los ${commaInt(n)} primeros días`),
    weeks: (n: number) => varios(`de las ${commaInt(n)} primeras semanas`),
    ofDaysPlural: (n: number, days: number) => varios(`de los ${commaInt(n)} primeros períodos de ${fmtValue(days)} ${dias(days)}`),
  };
};
const inmunes = (r0: number, rStart: number, interval: string) =>
  `Con la proporción de inmunes al inicio tal como está fijada, el R₀ ajustado de ${fmtValue(r0)} equivale a un número de reproducción al inicio de ${fmtValue(rStart)}${interval}: el R₀ por la proporción que sigue siendo susceptible. Los recuentos fijan ese número de reproducción con mucha más firmeza que el propio R₀, ya que los mismos recuentos con otra proporción de inmunes dan otro R₀, así que el R₀ solo es tan fiable como la proporción de inmunes.`;
const cerca = (counts: string) =>
  `${counts} están casi sobre la curva ajustada, así que el intervalo es estrecho. Su única incertidumbre es la distancia de los recuentos a la curva: el azar de la propia epidemia (quién llega a infectar a quién) no está incluido, y con recuentos tan regulares esa es la parte mayor. En pruebas con recuentos de brotes simulados, un intervalo así contuvo el R₀ verdadero aproximadamente la mitad de las veces, así que considera el R₀ menos seguro de lo que indica el intervalo.`;

export const notes: Catalogue["notes"] = {
  sentences: (items: string[]) => items.join(" "),
  literature: {
    r0: (value: string, disease: string, range: string, source: string) => outside(`${label.r0} ≈ ${value}`, disease, range, source),
    infectiousPeriod: (value: string, disease: string, range: string, source: string) => outside(`${label.infectious_days} (días): ${value}`, disease, range, source),
    incubationPeriod: (value: string, disease: string, range: string, source: string) => outside(`${label.incubation_days} (días): ${value}`, disease, range, source),
    fatalityPercent: (value: string, disease: string, range: string, source: string) => outside(`${label.fatality_rate}: ${value} %`, disease, `${range} %`, source),
    fatalityShare: (value: string, disease: string, range: string, source: string) => outside(`${label.fatality_rate}: ${value}`, disease, range, source),
    contacts: (value: string, disease: string, range: string, source: string) => outside(`${label.average_contacts_daily}: ${value}`, disease, range, source),
    immunityDuration: (value: string, disease: string, range: string, source: string) => outside(`${label.immunity_duration} (días): ${value}`, disease, range, source),
    asymptomaticPercent: (value: string, disease: string, range: string, source: string) => outside(`${label.asymptomatic_fraction}: ${value}`, disease, `${range} %`, source),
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
      `Nada en este escenario cambia mientras duran los recuentos, así que el brote del modelo solo baja cuando escasean las personas susceptibles, y uno que baja con el ${share} de ellas infectadas tiene al inicio un número de reproducción de alrededor de ${r}, con el que tarda ${commaInt(days)} ${dias(days)} o más en duplicarse.`,
    climb: {
      week: (from: number, peak: number, days: number) => `Los recuentos pasaron de ${fmtValue(from)} a ${fmtValue(peak)} por semana en ${days} ${dias(days)}, ${poor}.`,
      perDays: (from: number, peak: number, step: number, days: number) => `Los recuentos pasaron de ${fmtValue(from)} a ${fmtValue(peak)} cada ${commaInt(step)} días en ${days} ${dias(days)}, ${poor}.`,
      addedUp: (from: number, peak: number, step: number, counts: number, days: number) =>
        `Los recuentos pasaron de ${fmtValue(from)} a ${fmtValue(peak)} cada ${commaInt(step)} días (${commaInt(counts)} recuentos sumados) en ${days} ${dias(days)}, ${poor}.`,
    },
    missing: {
      atRate: "Lo que puede faltar: personas inmunes al inicio (por una infección previa o por la vacunación), una proporción de notificación más baja que la indicada o la medida que hizo bajar el brote (una intervención con su día de inicio).",
      allReported: "Lo que puede faltar: personas inmunes al inicio (por una infección previa o por la vacunación), una proporción de notificación menor que 1 o la medida que hizo bajar el brote (una intervención con su día de inicio).",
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
  heldForChoice: "Aún no se ha simulado: las infecciones iniciales son menos que las personas que representa un agente, así que EpiChat te pregunta cómo simularlas.",
  fit: {
    far: { counts: lejos("los recuentos"), caseCounts: lejos("los recuentos de casos"), deathCounts: lejos("los recuentos de defunciones") },
    away: { counts: aleja("los recuentos"), caseCounts: aleja("los recuentos de casos"), deathCounts: aleja("los recuentos de defunciones") },
    noInterval: "No se calculó ningún intervalo para este R₀.",
    intervalSaysNothing: "Su intervalo no dice nada, por estrecho que sea.",
    consider: (options: string[]) => `Considera ${either(options)}.`,
    options: {
      seedOrStart: "ajustar las infecciones iniciales o el día en que empiezan los recuentos",
      reportingRate: "comprobar la proporción de notificación",
      deathShares: "comprobar la proporción de infectados que mueren y la proporción de defunciones notificadas",
    },
    scatter: { counts: dispersion("los recuentos"), caseCounts: dispersion("los recuentos de casos"), deathCounts: dispersion("los recuentos de defunciones") },
    leftOut: { cases: fuera("casos", "un caso notificado"), deaths: fuera("defunciones", "una defunción notificada") },
    caseDelay: {
      mean: (days: number) =>
        `Según lo fijado, se consideró que un caso se notifica ${fmtValue(days)} ${dias(days)} después de la infección; las curvas de la propia simulación cuentan cada infección el día en que ocurre, así que están adelantadas ese mismo tiempo con respecto a los casos notificados.`,
      spread: (days: number, sd: number) =>
        `Según lo fijado, se consideró que un caso se notifica en promedio ${fmtValue(days)} ${dias(days)} (DE ${fmtValue(sd)}) después de la infección; las curvas de la propia simulación cuentan cada infección el día en que ocurre, así que están adelantadas ese mismo tiempo con respecto a los casos notificados.`,
    },
    deaths: {
      taken: {
        infections:
          "Las defunciones se ajustan con la proporción de infectados que mueren tal como está fijada: las defunciones por sí solas no permiten distinguir una epidemia mayor de una enfermedad más letal, así que un error en esa proporción desplaza el R₀ ajustado.",
        symptomatic:
          "Las defunciones se ajustan con la proporción de infectados con síntomas que mueren tal como está fijada: las defunciones por sí solas no permiten distinguir una epidemia mayor de una enfermedad más letal, así que un error en esa proporción desplaza el R₀ ajustado.",
      },
      takenReported: {
        infections: (share: string) =>
          `Las defunciones se ajustan con la proporción de infectados que mueren tal como está fijada y suponiendo que se notifica el ${share} de las defunciones: las defunciones por sí solas no permiten distinguir una epidemia mayor de una enfermedad más letal, así que un error en esa proporción desplaza el R₀ ajustado.`,
        symptomatic: (share: string) =>
          `Las defunciones se ajustan con la proporción de infectados con síntomas que mueren tal como está fijada y suponiendo que se notifica el ${share} de las defunciones: las defunciones por sí solas no permiten distinguir una epidemia mayor de una enfermedad más letal, así que un error en esa proporción desplaza el R₀ ajustado.`,
      },
      delayFitted: {
        mean: (days: number) =>
          `En el modelo, una defunción se produce al final del período infeccioso, y el tiempo desde entonces hasta la defunción notificada se ajustó junto con el R₀, a partir de la separación entre los casos y las defunciones: ${fmtValue(days)} ${dias(days)}, con una dispersión fijada como proporción de la media y no ajustada.`,
        spread: (days: number, sd: number) =>
          `En el modelo, una defunción se produce al final del período infeccioso, y el tiempo desde entonces hasta la defunción notificada se ajustó junto con el R₀, a partir de la separación entre los casos y las defunciones: en promedio ${fmtValue(days)} ${dias(days)} (DE ${fmtValue(sd)}), con una dispersión fijada como proporción de la media y no ajustada.`,
      },
      best: "Es el valor que mejor se ajusta y no tiene intervalo.",
      bestR0Interval: "Es el valor que mejor se ajusta y no tiene intervalo; el intervalo del R₀ se calcula con ese retraso.",
      firstDeaths:
        "También se deduce de las primeras defunciones, así que solo es válido si los recuentos empiezan con el brote: para recuentos que empiezan más tarde, ajusta también el día en que empiezan los recuentos, o el retraso saldrá demasiado corto.",
      noSuchDelay: "La curva de defunciones de la propia simulación no tiene ese retraso, así que está adelantada ese mismo tiempo con respecto a la notificada.",
      delaySet: {
        mean: (days: number) =>
          `En el modelo, una defunción se produce al final del período infeccioso, y según lo fijado se consideró que se notifica ${fmtValue(days)} ${dias(days)} después; la curva de defunciones de la propia simulación no tiene ese retraso, así que está adelantada ese mismo tiempo con respecto a la notificada.`,
        spread: (days: number, sd: number) =>
          `En el modelo, una defunción se produce al final del período infeccioso, y según lo fijado se consideró que se notifica en promedio ${fmtValue(days)} ${dias(days)} (DE ${fmtValue(sd)}) después; la curva de defunciones de la propia simulación no tiene ese retraso, así que está adelantada ese mismo tiempo con respecto a la notificada.`,
      },
      gapFixed:
        "En el modelo, una defunción se produce al final del período infeccioso, así que el modelo fija la separación entre los casos y las defunciones; donde las defunciones reales se producen más tarde, las defunciones se ajustan mal: indica el retraso de las defunciones notificadas o haz que se ajuste.",
      seedAbsorbs:
        "En el modelo, una defunción se produce al final del período infeccioso; donde las defunciones reales se producen más tarde, las infecciones iniciales ajustadas absorben el retraso (y entonces son menos que las reales).",
      r0TooLow:
        "En el modelo, una defunción se produce al final del período infeccioso; donde las defunciones reales se producen más tarde, el R₀ ajustado sale demasiado bajo, salvo que se indique el retraso de las defunciones notificadas o que también se ajusten las infecciones iniciales, que lo absorben.",
    },
    deathDelayEdge: {
      shortest:
        "El retraso ajustado de las defunciones notificadas es el más corto que permite la búsqueda (un día): las defunciones notificadas llegan tan pronto como las del propio modelo, o antes, así que los recuentos no indican ningún retraso. Comprueba que los casos y las defunciones corresponden a los mismos períodos, y comprueba el período infeccioso, ya que las defunciones del modelo ocurren al final de este.",
      longest:
        "El retraso ajustado de las defunciones notificadas es el más largo que permite la búsqueda: las defunciones notificadas llegan más tarde de lo que el modelo puede situarlas, así que comprueba que los casos y las defunciones corresponden a los mismos períodos.",
    },
    rateFloor: {
      besideDeaths: (share: string) =>
        `La proporción de notificación ajustada es la más baja que permite la búsqueda (${share}): junto a las defunciones, que fijan el tamaño del brote a través de la proporción de infectados que mueren, los casos resultan una parte del brote mucho menor de lo que es plausible. No te fíes de la proporción de notificación que da este ajuste; comprueba la proporción de infectados que mueren (fijada demasiado baja, hace el brote demasiado grande) y que los casos y las defunciones corresponden al mismo brote y a los mismos períodos.`,
      alone: (share: string) =>
        `La proporción de notificación ajustada es la más baja que permite la búsqueda (${share}): el ajuste hizo el brote tan grande como pudo. La única forma que tiene este modelo de hacer que una curva se estabilice es que escaseen las personas susceptibles, así que no te fíes de la proporción de notificación, el tamaño del brote ni el R₀ que da este ajuste. Indica una proporción de notificación, o deja fuera los períodos en que los recuentos se estabilizan.`,
    },
    r0Top: (r0: number, rStart: number) =>
      `El R₀ ajustado es el más alto que permite la búsqueda (${fmtValue(r0)}). Con la proporción de inmunes al inicio tal como está fijada, eso equivale a un número de reproducción al inicio de ${fmtValue(rStart)}, y los recuentos piden al menos eso, así que con esta proporción de inmunes el R₀ sería aún mayor. Comprueba la proporción de inmunes al inicio: una proporción menor da el mismo número de reproducción al inicio con un R₀ menor.`,
    edge: {
      text: (names: string[]) =>
        names.length > 1
          ? `Los valores ajustados (${and(names)}) están en el límite del rango de búsqueda: con el resto de la configuración tal como está, los recuentos no permiten determinarlos.`
          : `El valor ajustado (${and(names)}) está en el límite del rango de búsqueda: con el resto de la configuración tal como está, los recuentos no permiten determinarlo.`,
      names: { r0: "R₀", reporting_rate: "proporción de notificación", seed: "infecciones iniciales" },
    },
    startDay: {
      earliest:
        "El ajuste sitúa el día en que empiezan los recuentos en el día 0, el primero posible: el modelo empieza a la vez que los recuentos. O bien los recuentos empiezan con el propio brote, o bien las infecciones iniciales son más de las que tenía el brote en ese momento: unas infecciones iniciales menores (los primeros casos del brote) permiten al ajuste situar los recuentos más tarde.",
      latestFalling:
        "El ajuste sitúa el día en que empiezan los recuentos tan tarde como lo permite la duración de la simulación, y el R₀ ajustado es menor que 1: el modelo solo puede bajar desde sus infecciones iniciales hacia los recuentos, así que las infecciones iniciales son más de las que tenía el brote cuando empezaron los recuentos. Fija las infecciones iniciales en los primeros casos del brote y vuelve a ajustar.",
      latest:
        "El ajuste sitúa el día en que empiezan los recuentos tan tarde como lo permite la duración de la simulación: para entonces el modelo no ha crecido desde sus infecciones iniciales hasta los primeros recuentos, así que el R₀ ajustado sale más alto de lo que debería. Una simulación más larga da al ajuste los días que necesita.",
    },
    unsettled: "La búsqueda no se estabilizó en un único mejor valor, así que los valores ajustados pueden no ser el mejor ajuste.",
    startSearchCut: {
      counted: (tries: number, day: number) => `La búsqueda del día en que empiezan los recuentos se detuvo por falta de tiempo tras ${commaInt(tries)} ${intentos(tries)}, así que el día ${day} puede estar desviado unos días.`,
      uncounted: (day: number) => `La búsqueda del día en que empiezan los recuentos se detuvo por falta de tiempo tras varios intentos, así que el día ${day} puede estar desviado unos días.`,
    },
    withoutInterval: {
      skipped: "Sin intervalo: cada simulación del modelo de este escenario es lenta, y el intervalo necesita miles de simulaciones.",
      at_bound: "Sin intervalo: un valor ajustado está en el límite del rango de búsqueda, y ahí no se puede calcular un intervalo.",
      too_few: "Sin intervalo: no hay más recuentos que valores ajustados a ellos, así que la curva puede pasar por todos los recuentos y no queda nada con que juzgarla.",
      flat: "Sin intervalo: alrededor del mejor ajuste, los recuentos no determinan los valores ajustados con la precisión suficiente para calcularlo, o la búsqueda se detuvo antes de llegar al mejor ajuste.",
    },
    rateFitted: {
      plain: "La proporción de notificación se ajustó junto con el R₀.",
      withInterval: (low: string, high: string) => `La proporción de notificación se ajustó junto con el R₀ (intervalo del 95 %: ${low} a ${high}).`,
      besideDeaths: "Las defunciones fijan el tamaño de la epidemia, así que la proporción de notificación es tan fiable como la proporción de infectados que mueren: si esta es la mitad de la real, la proporción de notificación ajustada también es la mitad.",
      alone: "Los recuentos de una sola ola dicen poco sobre la proporción de notificación, así que tómala como poco determinada; una proporción de notificación conocida da un R₀ más firme.",
    },
    immune: {
      plain: (r0: number, rStart: number) => inmunes(r0, rStart, ""),
      withInterval: (r0: number, rStart: number, low: number, high: number) => inmunes(r0, rStart, ` (intervalo del 95 %: ${fmtValue(low)} a ${fmtValue(high)})`),
    },
    seedRaised: (seed: string, raisedTo: string) =>
      `La proporción ajustada de infectados el día 0 (${seed}) corresponde a menos de un agente, así que la simulación empezó con un agente (${raisedTo}): con más agentes, o en una simulación compartimental, se empezaría con la proporción ajustada.`,
    standIn: {
      wellMixed:
        "El ajuste se hizo con un modelo compartimental de mezcla homogénea con el mismo R₀, porque un ajuste necesita miles de simulaciones; la simulación misma se hace con agentes en la red de contactos propia del escenario con el R₀ ajustado, así que su curva puede diferir algo de la ajustada.",
      lasting: "Con contactos que duran días, la infección se propaga en la simulación menos de lo que indica su R₀, así que es de esperar que la simulación quede por debajo de los recuentos.",
      compartmental: "El ajuste se hizo con el escenario como modelo compartimental, porque un ajuste necesita miles de simulaciones; la simulación misma se hace con agentes con el R₀ ajustado.",
    },
    generation: (days: number) =>
      `El R₀ se deduce de la rapidez con que cambian los recuentos y del tiempo entre una infección y la siguiente, que en este modelo es en promedio de unos ${fmtValue(days)} ${dias(days)}. Si se sabe que el intervalo serial de la enfermedad es distinto, el R₀ cambia con él: para recuentos que crecen, un tiempo más corto implica un R₀ más bajo.`,
    near: { counts: cerca("Los recuentos"), caseCounts: cerca("Los recuentos de casos"), deathCounts: cerca("Los recuentos de defunciones") },
    normal: {
      plain: "El intervalo es una aproximación normal alrededor del mejor ajuste. Incluye la dispersión de los recuentos alrededor de este modelo, con la cantidad de dispersión fijada en su valor ajustado.",
      widened: (df: number) =>
        `El intervalo es una aproximación normal alrededor del mejor ajuste, ampliada según la t de Student con ${commaInt(df)} ${plural("es", df, { one: "grado", many: "de grados", other: "grados" })} de libertad (recuentos menos valores ajustados). Incluye la dispersión de los recuentos alrededor de este modelo, con la cantidad de dispersión fijada en su valor ajustado.`,
      notCovered: (settings: string[]) => `No incluye el azar de la propia epidemia, la incertidumbre sobre el modelo, ${settings.join(", ")} ni los demás parámetros.`,
    },
    settings: { infectiousPeriod: "el período infeccioso", reportingRate: "la proporción de notificación", deathShare: "la proporción de infectados que mueren" },
    sampler: {
      covers: {
        plain: "El intervalo incluye la dispersión de los recuentos alrededor de este modelo.",
        fewerDraws: "El intervalo incluye la dispersión de los recuentos alrededor de este modelo y es aproximado (se hizo con menos muestras, porque cada simulación del modelo de este escenario es lenta).",
        unsettled: "El intervalo incluye la dispersión de los recuentos alrededor de este modelo y es aproximado (su muestreador no se había estabilizado del todo).",
      },
      coversHeld: {
        plain: "El intervalo incluye la dispersión de los recuentos alrededor de este modelo, con la cantidad de dispersión fijada en su valor ajustado.",
        fewerDraws:
          "El intervalo incluye la dispersión de los recuentos alrededor de este modelo, con la cantidad de dispersión fijada en su valor ajustado, y es aproximado (se hizo con menos muestras, porque cada simulación del modelo de este escenario es lenta).",
        unsettled: "El intervalo incluye la dispersión de los recuentos alrededor de este modelo, con la cantidad de dispersión fijada en su valor ajustado, y es aproximado (su muestreador no se había estabilizado del todo).",
      },
      notCovered: (settings: string[]) => `No incluye la incertidumbre sobre el propio modelo, ${settings.join(", ")} ni los demás parámetros.`,
    },
  },
};
