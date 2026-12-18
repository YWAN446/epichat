import { plural } from "../../plural";
import { commaInt } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

const mensajes = (n: number) => plural("es", n, { one: "mensaje", many: "de mensajes", other: "mensajes" });

export const problems: Catalogue["problems"] = {
  notices: {
    stopped: "Esta respuesta se detuvo antes de terminar. Se conserva lo que había hecho hasta aquí.",
    time_limit: "Esta respuesta se quedó sin tiempo y se cortó: una respuesta puede durar cinco minutos como máximo. Se conserva lo que había hecho hasta aquí. Pídeme que continúe.",
  },
  cutOff: "Esta respuesta alcanzó el límite de longitud y se cortó. Pídeme que continúe.",
  webError: (code: string) => `ERROR WEB: ${code}`,
  discards: {
    refusal: "No puedo ayudarte con esa solicitud. Volvamos a las simulaciones de epidemias: ¿qué te gustaría modelar?",
    paused: "Esa búsqueda llevó más tiempo del que puedo dedicarle en una sola respuesta. Vuelve a preguntarme y la retomaré.",
    tool_limit: "Eso necesitaba más pasos de los que permite un mensaje. Prueba con una pregunta más concreta.",
    max_tokens: "Esa respuesta superó el límite de longitud antes de terminar. Prueba a pedir menos cosas a la vez.",
    empty: "No llegó ninguna respuesta. Vuelve a intentarlo.",
  },
  timeLimitNothing: "Eso tardó más de lo que puede durar una respuesta (cinco minutos), y no se pudo conservar nada. Prueba con un paso más pequeño, como una simulación más corta o más pequeña.",
  chat: {
    unreadable: "No se pudo leer la solicitud. Vuelve a cargar la página.",
    empty: "Escribe un mensaje primero.",
    unavailable: "Algo salió mal al procesar eso (un error técnico, no un problema con tu solicitud). Vuelve a intentarlo: la conversación sigue intacta.",
    conversationInvalid: "Esta conversación ya no se puede continuar. Empieza una nueva.",
    conversationNotFound: "Esa conversación ya no está disponible. Empieza una nueva.",
  },
  limits: {
    daily: (messages: number) => `Has alcanzado el límite de hoy: ${commaInt(messages)} ${mensajes(messages)}. Se reinicia a medianoche, hora del este de EE. UU.`,
    monthlyBudget: "EpiChat ha agotado su presupuesto de este mes. Volverá a estar disponible el día 1 del mes próximo.",
  },
  refusals: {
    sign_in: "Inicia sesión.",
    forbidden: "Esta cuenta no puede usar EpiChat.",
    consent: "Completa los primeros pasos antes de continuar.",
    profile: "Cuéntanos sobre ti antes de continuar.",
  },
  picture: {
    unreadable: "No se pudo leer la imagen. Prueba con un archivo PNG o JPEG de menos de 3 MB.",
    noTable: "No se encontró ninguna tabla de recuentos en la imagen. EpiChat lee una tabla de números, no un gráfico: escribe o pega los recuentos.",
    notRead: "No se pudo convertir la imagen en una tabla. Prueba con una imagen más nítida de la tabla sola, o escribe o pega los recuentos.",
    unavailable: "No se pudo leer la imagen en este momento. Vuelve a intentarlo en un rato, o escribe o pega los recuentos.",
  },
  routes: {
    failed: "Algo salió mal. Vuelve a intentarlo.",
    tryAgain: "Vuelve a intentarlo.",
    noSuchDisease: "No existe esa enfermedad.",
    memoryFull: (cap: number) => `Tu lista de memoria está llena (${commaInt(cap)}). Quita un recuerdo para añadir otro.`,
    memoryGone: "Ese recuerdo ya no está.",
    badFormat: "format debe ser md, html, docx o pdf.",
    reportGone: "Ese informe ya no está disponible.",
    exportsUnavailable: "Las exportaciones a Word y PDF no están disponibles por ahora. Markdown y HTML siguen funcionando.",
    runGone: "Esa simulación ya no está disponible.",
    scriptUnsupported: "Esta simulación se guardó en un formato a partir del cual ya no se puede generar su código de Starsim. Vuelve a simular el escenario para descargar su código.",
    scriptUnavailable: "El código de Starsim de esta simulación no está disponible por ahora. Vuelve a intentarlo.",
    conversationRequired: "conversationId es obligatorio.",
    conversationGone: "Esa conversación ya no está disponible.",
    nothingToShare: "Aún no hay nada que compartir.",
    noSuchReply: "No existe esa respuesta.",
    notStopped: "No se pudo detener la respuesta.",
  },
  technicalDetail: "Detalle técnico",
};
