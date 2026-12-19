import { commaInt } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

// "Práctica" is the practice run (the glossary's term), never "simulación", which is a run of the model. A part of the
// screen is named by its label, passed in: a section after "la sección", the Profile tab after "la pestaña", a button
// between « ».
export const tutorial: Catalogue["tutorial"] = {
  cards: {
    start: "Una práctica de 5 minutos. Vas a configurar un brote pequeño, simularlo y encontrar los resultados. Aquí no se envía ni se guarda nada.",
    list: "Aquí aparecen tus conversaciones. Cada una guarda su propio escenario, sus simulaciones y su informe.",
    listFolded: "Detrás de este botón están tus conversaciones. Cada una guarda su propio escenario, sus simulaciones y su informe.",
    conversation: "Aquí hablas con el asistente: pregunta en lenguaje sencillo o presiona una respuesta sugerida.",
    dashboard: (dashboard: string, profile: string) =>
      `El ${dashboard} guarda el registro de esta conversación: el escenario, sus datos, cada simulación y el informe. En la pestaña ${profile} están tus propios ajustes.`,
    dashboardFolded: (dashboard: string, profile: string) =>
      `Detrás de este botón está el ${dashboard}, que guarda el registro de esta conversación: el escenario, sus datos, cada simulación y el informe. En la pestaña ${profile} están tus propios ajustes.`,
    example: "Empieza con una pregunta. Los ejemplos como este son una forma rápida de arrancar; más adelante puedes escribir lo que quieras.",
    proposal: "El asistente propone una configuración y pregunta antes de seguir. Las respuestas sugeridas aparecen debajo de su respuesta.",
    openScenario: (dashboard: string, scenario: string) =>
      `En la conversación preguntas; el ${dashboard} guarda el registro. Abre la sección ${scenario} para ver la configuración que el asistente acaba de proponer.`,
    scenario: "La configuración hasta ahora: enfermedad, lugar y qué se va a simular.",
    dataReply: "El asistente pregunta antes de buscar información. Presiona esta respuesta para obtener datos reales de Kenia.",
    dataFetched: "El asistente obtuvo los datos y explica lo que encontró.",
    openData: (data: string) => `Cada número tiene una fuente. Abre la sección ${data} para ver de dónde salen la población, la tasa de natalidad y la cobertura de vacunación.`,
    data: "Cada cifra, con su fuente y su año.",
    runReply: "Las respuestas sugeridas te ahorran escribir. Presiona esta para iniciar la simulación.",
    runDone: "La simulación terminó. La respuesta da las cifras principales.",
    openRuns: (dashboard: string, runs: string) => `La simulación también está en el ${dashboard}. Abre la sección ${runs}.`,
    runs: "Las cifras clave de cada simulación y un gráfico del brote.",
    incidence: (incidence: string) => `La misma simulación, vista de otra manera. Cambia el gráfico a «${incidence}».`,
    chart: "Infecciones nuevas por día. Los demás botones muestran la misma simulación de otras maneras.",
    option: "Prueba un «¿y si…?». Esta opción agrega una campaña de vacunación y vuelve a simular.",
    bothRuns: "Ahora aparecen las dos simulaciones, una encima de la otra, para que puedas compararlas.",
    openParameters: (parameters: string) => `Abre la sección ${parameters} para ver los valores exactos que usaron las simulaciones.`,
    parameters: "Aquí están los valores exactos que usaron las simulaciones, con el origen de cada uno.",
    reportReply: "Pide un informe cuando termines.",
    reportWritten: "El asistente escribió el informe.",
    openReport: (dashboard: string, report: string) => `Tu informe y sus descargas están en el ${dashboard}. Abre la sección ${report}.`,
    downloads: (next: string) => `Si quieres, abre el informe de la práctica en HTML o Markdown; después presiona «${next}».`,
    openProfile: (profile: string) => `Tu perfil orienta las respuestas del asistente. Abre la pestaña ${profile}.`,
    profile: "Las respuestas que diste al registrarte. Cámbialas aquí y el asistente se adaptará.",
    finish: (dashboard: string) => `Hasta aquí el recorrido. El ${dashboard} se irá llenando a medida que avances.`,
    openDashboard: (dashboard: string) => `Presiona «${dashboard}» para abrirlo.`,
    question: "El asistente pregunta antes de suponer nada. Presiona esta respuesta para contestar.",
  },
  band: {
    practice: "Práctica",
    step: (step: number, last: number) => `Paso ${step} de ${commaInt(last)}`,
    finished: "Terminado",
  },
  buttons: {
    start: "Empezar",
    next: "Siguiente",
    skipStep: "Saltar paso",
    end: "Salir del tutorial",
    skipTutorial: "Saltar el tutorial",
    ownConversation: "Empezar mi propia conversación",
  },
  answering: "El asistente está respondiendo…",
  name: "Tutorial",
  list: {
    title: "Práctica",
    note: "Un ejemplo grabado. Aquí aparecerán tus propias conversaciones.",
  },
  placeholder: "No se puede escribir durante la práctica.",
  noReportYet: "Pide un informe al asistente y aparecerá aquí, con sus descargas.",
  practiceReport: "Word y PDF están disponibles en tus propias conversaciones.",
  reportNotFound: "El informe de la práctica está disponible en HTML o Markdown.",
  profile: {
    note: "Puedes editar tu perfil en tus propias conversaciones.",
    experience: "Experiencia en modelado",
    goals: "Objetivos",
    notSet: "Sin definir",
  },
  conversationInEnglish: "Por ahora, la conversación de práctica está en inglés.",
};
