import type { Catalogue } from "../en";

export const firstSteps: Catalogue["firstSteps"] = {
  heading: "Antes de empezar",
  signedInNotYou: (email: string, signOut: string) => `Sesión iniciada como ${email}. ¿No eres tú, o no es el momento? ${signOut}`,
  signedInAs: (email: string) => `Sesión iniciada como ${email}.`,
  studyHeading: "Estudio de usabilidad",
  backToChat: "Volver a la conversación",
  tutorialInEnglish: "Por ahora, el tutorial está en inglés.",
};
