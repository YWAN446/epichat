import { plural } from "../../plural";
import { commaInt } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

const filas = (n: number) => plural("es", n, { one: "fila", many: "de filas", other: "filas" });
const recuentos = (n: number) => plural("es", n, { one: "recuento", many: "de recuentos", other: "recuentos" });
const caracteres = (n: number) => plural("es", n, { one: "carácter", many: "de caracteres", other: "caracteres" });

export const chat: Catalogue["chat"] = {
  stages: {
    understand: "Comprender",
    configure: "Configurar",
    ground: "Usar datos",
    run: "Simular",
    interpret: "Interpretar",
    report: "Redactar informe",
  },
  stageHints: {
    understand: "Describe el brote que quieres modelar: una enfermedad, un lugar y lo que quieres averiguar.",
    configure: "Revisa la configuración. Cuando te parezca correcta, aplícale datos reales.",
    ground: "Se aplicaron los datos reales. Inicia la simulación cuando quieras.",
    run: "La simulación está en curso. Suele tardar entre uno y dos minutos.",
    interpret: "Explora los resultados, cambia algo y vuelve a simular, o pide un informe.",
    report: "El informe está listo. Descárgalo desde la sección Informe del Panel, o pide cambios.",
  },
  stagesLabel: "Etapa del flujo de trabajo",

  welcome: {
    heading: "¿Qué escenario de enfermedad infecciosa quieres explorar hoy?",
    tutorialOffer: "¿Es tu primera vez aquí o quieres repasar? Haz un recorrido de 5 minutos.",
    takeTutorial: "Hacer el tutorial",
    notNow: "Ahora no",
    tryAnExample: "O prueba un ejemplo",
    questions: (address: string) => `Preguntas sobre EpiChat: ${address}.`,
    profileHint: "Tu perfil orienta las respuestas. Puedes editarlo en la pestaña Perfil del Panel.",
  },

  recap: {
    label: "Decisiones hasta ahora",
    more: (n: number) => `+${commaInt(n)} más`,
  },
  suggestedReplies: "Respuestas sugeridas",

  composer: {
    label: "Mensaje",
    placeholder: "Escribe a EpiChat",
    working: "Trabajando…",
    send: "Enviar",
    stop: "Detener",
    stopping: "Deteniendo…",
    stopReply: "Detener la respuesta",
    stoppingReply: "Deteniendo la respuesta",
    tooLong: (max: number) => `Ese mensaje es demasiado largo. Debe tener menos de ${max} ${caracteres(max)}.`,
  },

  reply: {
    interrupted: "La respuesta se interrumpió. Vuelve a intentarlo.",
    stopFailed: "No se pudo detener la respuesta. Seguirá hasta el final.",
    stopSlow: "Se pidió detener la respuesta, pero no ha contestado. Vuelve a cargar la página para ver qué se conservó.",
    stoppedNothing: "Se detuvo antes de hacer nada.",
    backInTheBox: (stopped: string) => `${stopped} Tu mensaje volvió al cuadro de texto.`,
  },

  attach: {
    label: "Adjuntar recuentos: un archivo CSV o de texto, o una imagen de una tabla",
    reading: "Leyendo lo adjuntado",
    readingPicture: "Leyendo la imagen. Puede tardar medio minuto.",
    addedFromFile: (rows: number, name: string) =>
      `Se ${plural("es", rows, { one: "añadió", other: "añadieron" })} ${commaInt(rows)} ${filas(rows)} de ${name}. Indica de qué se trata (casos o defunciones, dónde, por día o por semana) y envía.`,
    readFromPicture: (rows: number, name: string) =>
      `Se ${plural("es", rows, { one: "leyó", other: "leyeron" })} ${commaInt(rows)} ${filas(rows)} de ${name}. La lectura puede tener errores: comprueba cada número con la imagen antes de enviar.`,
    readFromUnnamedPicture: (rows: number) =>
      `Se ${plural("es", rows, { one: "leyó", other: "leyeron" })} ${commaInt(rows)} ${filas(rows)} de la imagen. La lectura puede tener errores: comprueba cada número con la imagen antes de enviar.`,
    unsupported: "EpiChat lee recuentos de un archivo CSV o de texto, o de una imagen de una tabla (PNG o JPEG). Guarda antes la hoja de cálculo como CSV.",
    pictureFailed: "No se pudo leer la imagen en este momento. Vuelve a intentarlo en un rato, o escribe o pega los recuentos.",
    pictureTooNarrow: "La imagen es demasiado larga y estrecha para leerla de una vez. Córtala en partes de unas 50 filas y adjúntalas una a una.",
    signedOut: "Tu sesión ha terminado. Vuelve a cargar la página e inicia sesión de nuevo.",
    pictureUnopened: "No se pudo abrir la imagen. Prueba con un archivo PNG o JPEG.",
    fileUnopened: (name: string) => `No se pudo abrir ${name}. Vuelve a elegir el archivo.`,
    pictureTooLarge: (name: string) => `${name} es demasiado grande. Usa una imagen de menos de 12 MB.`,
    fileUnreadable: (name: string) => `No se pudo leer ${name}. Vuelve a intentarlo, o escribe o pega los recuentos.`,
    unnamedFileUnreadable: "No se pudo leer el archivo. Vuelve a intentarlo, o escribe o pega los recuentos.",
    raggedLine: (line: number, name: string) =>
      `La línea ${line} de ${name} no coincide con las demás filas, así que sus números no se pueden ubicar. Usa un archivo CSV con las mismas columnas en todas las filas (un número como 1,234 debe ir entre comillas o escribirse sin coma).`,
    tooManyColumns: (name: string, max: number) =>
      `${name} tiene más de ${commaInt(max)} ${plural("es", max, { one: "columna", many: "de columnas", other: "columnas" })}. Deja la fecha y los recuentos, y vuelve a adjuntarlo.`,
    tooLargeForTable: (name: string, max: number) => `${name} es demasiado grande para ser una tabla de recuentos. Un ajuste admite como máximo ${commaInt(max)} ${recuentos(max)}.`,
    notATable: (name: string) => `No se pudo leer ${name} como tabla. Usa un archivo CSV con una fila por cada día o semana.`,
    noNumbers: (name: string) => `No se encontró ninguna columna de números en ${name}.`,
    tooManyRows: (name: string, rows: number, max: number) =>
      `${name} tiene ${rows} ${filas(rows)}. Un ajuste admite como máximo ${commaInt(max)} ${recuentos(max)}: acorta la tabla, o suma los días por semanas, y vuelve a adjuntarla.`,
    unnamedPictureNoNumbers: "No se encontró ninguna columna de números en la imagen.",
    unnamedPictureTooManyRows: (rows: number, max: number) =>
      `La imagen tiene ${rows} ${filas(rows)}. Un ajuste admite como máximo ${commaInt(max)} ${recuentos(max)}: acorta la tabla, o suma los días por semanas, y vuelve a adjuntarla.`,
    countsTooLong: (length: number, max: number) =>
      `Con estos recuentos, el mensaje tendría ${length} ${caracteres(length)}, y un mensaje admite ${max}. Acorta la tabla o lo que escribiste, y vuelve a adjuntarla.`,
  },

  shell: {
    resizeConversations: "Cambiar el ancho de la columna de conversaciones",
    resizeDashboard: "Cambiar el ancho de la columna del Panel",
  },
};
