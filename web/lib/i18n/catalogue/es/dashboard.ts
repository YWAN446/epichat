import { plural } from "../../plural";
import { commaInt } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

export const dashboard: Catalogue["dashboard"] = {
  tabs: {
    details: "Esta conversación",
    profile: "Perfil",
  },
  intro: "Lo que esta conversación ha preparado y producido: el escenario, sus datos, cada simulación y el informe.",
  sections: {
    scenario: "Escenario",
    data: "Datos",
    parameters: "Parámetros",
    runs: "Simulaciones",
    report: "Informe",
    activity: "Actividad",
  },
  showFewer: "Mostrar menos",
  activityEmpty: "Cada paso que da el asistente aparece aquí mientras trabaja.",
  report: {
    empty: "Pide un informe al asistente y aparecerá aquí, con sus descargas.",
    facts: (version: number, sections: number, words: number) =>
      `Versión ${version} · ${commaInt(sections)} ${plural("es", sections, { one: "sección", many: "de secciones", other: "secciones" })} · alrededor de ${words} ${plural("es", words, { one: "palabra", many: "de palabras", other: "palabras" })} de texto`,
    factsInCharacters: (version: number, sections: number, count: number) =>
      `Versión ${version} · ${commaInt(sections)} ${plural("es", sections, { one: "sección", many: "de secciones", other: "secciones" })} · alrededor de ${commaInt(count)} ${plural("es", count, { one: "carácter", many: "de caracteres", other: "caracteres" })} de texto`,
    readyLabel: "Informe listo:",
    ready: (ready: string, title: string, version: number) => `${ready} ${title}, versión ${version}`,
    lineLabel: "Informe",
  },
  downloads: {
    open: "Abrir",
    starsimCode: "Descargar el código de Starsim",
    starsimCodeBusy: "Código de Starsim…",
    starsimCodeAbout: "Un script de Python que vuelve a ejecutar esta simulación en Starsim.",
    failed: "La descarga falló. Vuelve a intentarlo.",
  },
};
