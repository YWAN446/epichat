// Register: "tú"; international Spanish, with no regional forms (no "vosotros", no voseo).
import { plural } from "../plural";
import { commaInt } from "../../sim/pyformat";
import type { Catalogue } from "./en";
import { activity } from "./es/activity";
import { charts } from "./es/charts";
import { results } from "./es/results";
import { report } from "./es/report";
import { profile } from "./es/profile";
import { firstSteps } from "./es/firstSteps";
import { tutorial } from "./es/tutorial";
import { chat } from "./es/chat";
import { suggestions } from "./es/suggestions";
import { data } from "./es/data";
import { common } from "./es/common";
import { dashboard } from "./es/dashboard";
import { interventions } from "./es/interventions";
import { parameters } from "./es/parameters";
import { quantities } from "./es/quantities";
import { share } from "./es/share";
import { sidebar } from "./es/sidebar";
import { names } from "./es/names";
import { notes } from "./es/notes";
import { problems } from "./es/problems";

export const es: Catalogue = {
  locale: "es",
  common,
  languageMenu: {
    label: "Idioma",
    unsavedProfile: "Cambiar el idioma vuelve a cargar la página. Los cambios sin guardar de tu perfil se perderán. ¿Quieres cambiarlo de todos modos?",
  },
  header: {
    conversations: "Conversaciones",
    chat: "Conversación",
    share: "Compartir",
    dashboard: "Panel",
    dashboardShort: "Panel",
  },
  chat,
  suggestions,
  sidebar,
  share,
  dashboard,
  activity,
  quantities,
  interventions,
  parameters,
  data,
  charts,
  results,
  report,
  notes,
  problems,
  profile,
  firstSteps,
  tutorial,
  signIn: {
    tagline: "Haz una pregunta epidemiológica en lenguaje sencillo y obtén una simulación de Starsim validada y basada en datos reales. Un prototipo de investigación de Emory University.",
    googleDidNotFinish: "El inicio de sesión con Google no terminó. Vuelve a intentarlo o usa tu dirección de correo.",
    aboutHeading: "Sobre EpiChat y su estudio",
    openToAnyone: "EpiChat es gratuito para cualquier persona de 18 años o más.",
    openToInstitutions: "EpiChat es gratuito para personas de 18 años o más con una dirección de correo de una institución participante.",
    about: (who: string, privacy: string, terms: string) =>
      `${who} Tus conversaciones y los registros de cómo usas la aplicación se guardan y se usan para mejorar EpiChat, como indica el ${privacy}. EpiChat también es objeto de un estudio de usabilidad. Participar en él es opcional: después de iniciar sesión por primera vez, aceptas las ${terms} y eliges si quieres unirte al estudio.`,
    privacyNotice: "aviso de privacidad",
    termsOfUse: "condiciones de uso",
    questions: (address: string) => `Preguntas: ${address}`,

    unconfirmedAccount: "La dirección de correo de esta cuenta aún no está confirmada, así que se cerró tu sesión. Inicia sesión con un código enviado a esa dirección para confirmarla.",
    ineligibleAccount: "Esta cuenta no puede usar EpiChat, así que se cerró tu sesión. EpiChat solo está abierto a direcciones de las instituciones participantes.",
    ifMistakenWriteTo: (reason: string, address: string) => `${reason} Si crees que es un error, escribe a ${address}.`,
    ifMistakenWriteToTeam: (reason: string) => `${reason} Si crees que es un error, escribe al equipo de EpiChat.`,

    signInHeading: "Iniciar sesión",
    signUpHeading: "Crea tu cuenta",
    resetHeading: "Crea o restablece tu contraseña",
    codeHeading: "Escribe tu código de inicio de sesión",
    confirmHeading: "Confirma tu dirección de correo",
    continueWithGoogle: "Continuar con Google",
    or: "o",
    emailLabel: "Correo electrónico",
    passwordsDiffer: "Las dos contraseñas no coinciden.",
    codeAccepted: "Se aceptó el código y tu sesión está iniciada. Elige la contraseña.",
    codeSentTo: (email: string) => `Te enviamos un código de ocho dígitos a ${email}.`,
    codeSentIfAccount: (email: string) => `Si hay una cuenta con ${email}, enviamos un código de ocho dígitos a esa dirección.`,
    codeArrives: (sent: string) => `${sent} Puede tardar un minuto en llegar. Revisa también la carpeta de spam.`,
    signInCodeLabel: "Código de inicio de sesión",
    emailCodeLabel: "Código del correo",
    codePlaceholder: "8 dígitos",
    checking: "Comprobando…",
    signInButton: "Iniciar sesión",
    confirmAndSignIn: "Confirmar e iniciar sesión",
    savePasswordAndSignIn: "Guardar la contraseña e iniciar sesión",
    continueWithoutPassword: "Continuar sin una contraseña nueva",
    resendCode: "Enviar un código nuevo",
    resendCodeIn: (seconds: number) => `Enviar un código nuevo (en ${commaInt(seconds)} s)`,
    differentAddress: "Usar otra dirección",
    creating: "Creando…",
    createAccount: "Crear cuenta",
    haveAccount: "¿Ya tienes una cuenta? Inicia sesión",
    resetExplained: "Te enviamos un código por correo y con él eliges una contraseña nueva. Así también creas tu primera contraseña si hasta ahora solo has iniciado sesión con códigos enviados por correo.",
    sending: "Enviando…",
    emailMeCode: "Envíame un código",
    backToSignIn: "Volver al inicio de sesión",
    signingIn: "Iniciando sesión…",
    emailMeSignInCode: "Mejor envíame un código por correo",
    forgotPassword: "¿Olvidaste tu contraseña?",
    newHere: "¿Primera vez aquí? Crea una cuenta",
    show: "Mostrar",
    hide: "Ocultar",
    passwordFields: {
      password: { label: "Contraseña", show: "Mostrar la contraseña", hide: "Ocultar la contraseña" },
      newPassword: { label: "Contraseña nueva", show: "Mostrar la contraseña nueva", hide: "Ocultar la contraseña nueva" },
      again: { label: "Repite la contraseña", show: "Mostrar la contraseña repetida", hide: "Ocultar la contraseña repetida" },
    },
    passwordRules: {
      label: "Requisitos de la contraseña",
      length: (min: number) => `Al menos ${commaInt(min)} ${plural("es", min, { one: "carácter", many: "de caracteres", other: "caracteres" })}`,
      letter: "Una letra (de la a a la z)",
      digit: "Un número",
      special: "Un carácter especial, como ! @ # -",
      met: "(cumplido)",
      notMet: "(aún no cumplido)",
    },
    humanCheckAsking: "Confirma en el recuadro de abajo que eres una persona.",

    enterAddress: "Primero escribe tu dirección de correo.",
    fullAddress: "Escribe una dirección de correo completa, como nombre@example.org.",
    useDomain: (domain: string) => `Usa tu dirección @${domain}.`,
    notConfirmedNewCode: "Esta dirección aún no está confirmada. Te enviamos un código nuevo por correo para confirmarla.",
    notConfirmedOldCode: "Esta dirección aún no está confirmada. Escribe el código que te enviamos al crear la cuenta, o pide uno nuevo dentro de un minuto.",
    problems: {
      tooMany: "Demasiados intentos en poco tiempo. Espera un minuto y vuelve a intentarlo.",
      unreachable: "No pudimos conectar con el servicio de inicio de sesión. Comprueba tu conexión y vuelve a intentarlo.",
      codeExpired: "Ese código no es válido o ya caducó. Revísalo o pide uno nuevo.",
      weakPassword: "No se aceptó esa contraseña. Elige una más larga o menos común que cumpla los requisitos.",
      samePassword: "Esa ya es tu contraseña. Elige otra.",
      alreadyAnAccount: "Ya hay una cuenta con esta dirección. Inicia sesión en lugar de crear otra. Si hasta ahora solo has iniciado sesión con códigos enviados por correo, «¿Olvidaste tu contraseña?» te permite crear una contraseña.",
      signupClosed: "Por ahora no se pueden crear cuentas nuevas.",
      addressRefused: "No se aceptó esa dirección de correo. Revisa que no tenga errores.",
      cannotEmailAddress: "Por ahora no podemos enviar correos a esa dirección.",
      accountOff: "Esta cuenta está desactivada. Escribe al equipo si crees que es un error.",
      googleNotSetUp: "El inicio de sesión con Google aún no está disponible. Usa tu dirección de correo.",
      humanCheckFailed: "No pudimos confirmar que hay una persona en este formulario. Vuelve a cargar la página e inténtalo otra vez. Un bloqueador de contenido puede impedir la comprobación: permítela en esta página.",
      noPasswordYet:
        "Ese correo y esa contraseña no coinciden con ninguna cuenta. Si hasta ahora solo has iniciado sesión con códigos enviados por correo, aún no tienes contraseña: usa «Mejor envíame un código por correo», o «¿Olvidaste tu contraseña?» para crear una.",
      signInFailed: "No pudimos iniciar tu sesión. Vuelve a intentarlo.",
      createFailed: "No pudimos crear la cuenta. Vuelve a intentarlo.",
      cannotConfirm: "Por ahora no se pueden confirmar cuentas nuevas. Escribe al equipo.",
      sendFailed: "No pudimos enviar el código. Espera un minuto y vuelve a intentarlo.",
      saveFailed: "No pudimos guardar la contraseña. Vuelve a intentarlo.",
      googleDidNotStart: "No se pudo iniciar sesión con Google. Vuelve a intentarlo o usa tu dirección de correo.",
    },
  },
  legal: {
    englishOnly: "Esta parte está en inglés.",
  },
  names,
};
