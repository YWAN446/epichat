import { plural } from "../../plural";
import { commaInt } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

const filas = (n: number) => `${commaInt(n)} ${plural("es", n, { one: "fila", many: "de filas", other: "filas" })}`;

export const suggestions: Catalogue["suggestions"] = {
  introQuestions: {
    what: "¿Qué es EpiChat?",
    can: "¿Qué puede hacer EpiChat?",
    how: "¿Cómo funciona una simulación?",
    data: "¿Qué datos usa?",
  },
  drafts: {
    understand: {
      measles: "Modela un brote de sarampión en Kenia",
      influenza: "Simula la gripe en Brasil con una cobertura de vacunación del 60 %",
      dengue: "¿Cuál es el R₀ del dengue?",
    },
    configure: {
      fetch: "Sí, obtén los datos",
      population: "Usa una población de 2 millones",
      campaign: "Añade una campaña de vacunación con una cobertura del 80 %",
    },
    ground: {
      run: "Inicia la simulación",
      sources: "¿Qué fuentes de datos se usaron?",
      contacts: "Reduce la tasa de contacto un 20 %",
    },
    interpret: {
      hospitals: "¿Qué significa el pico para los hospitales?",
      compare: "Compara con una cobertura de vacunación del 90 %",
      report: "Crea un informe",
    },
    report: {
      shorten: "Acorta el resumen",
      another: "Simula otro escenario para comparar",
      restart: "Empieza un escenario nuevo",
    },
  },
  options: {
    campaign: (percent: number, start: number, end: number) =>
      `Vacuna al ${commaInt(percent)} % de la población en una campaña del día ${start} al día ${end} y vuelve a simular`,
    closeSchools: (start: number) => `Cierra las escuelas desde el día ${start} durante seis semanas y vuelve a simular`,
    cutContacts: (percent: number, start: number) => `Reduce los contactos un ${commaInt(percent)} % desde el día ${start} durante ocho semanas y vuelve a simular`,
    cutCommunityContacts: (percent: number, start: number) =>
      `Reduce los contactos en la comunidad un ${commaInt(percent)} % desde el día ${start} durante ocho semanas y vuelve a simular`,
    masks: (percent: number, start: number) => `Añade mascarillas (${commaInt(percent)} % menos de transmisión) desde el día ${start} durante 90 días y vuelve a simular`,
    careful: "Deja que la gente sea más prudente a medida que aumentan los casos y vuelve a simular",
  },
  reference: {
    use: (disease: string, index: number, parameter: string, value: string, paper: string) => `Usa la referencia ${index} de ${disease} para ${parameter}: ${value} (${paper}).`,
    useWithoutDisease: (index: number, parameter: string, value: string, paper: string) => `Usa la referencia ${index} para ${parameter}: ${value} (${paper}).`,
  },
  counts: {
    fromFile: (name: string, n: number) => `Recuentos del archivo «${name}» (${filas(n)}):`,
    fromPicture: (name: string, n: number) => `Recuentos leídos de la imagen «${name}» (${filas(n)}):`,
    unnamedFile: "sin nombre",
    unnamedPicture: "sin nombre",
    column: (n: number) => `columna ${n}`,
    span: (first: string, last: string) => `${first} a ${last}`,
    line: (name: string, values: string) => `${name}: ${values}`,
    gaps: "(«?» es una celda vacía.)",
    odd: "(Una celda que no es un número simple se escribe tal como está.)",
  },
};
