import type { Catalogue } from "../en";

export const firstSteps: Catalogue["firstSteps"] = {
  heading: "Avant de commencer",
  signedInNotYou: (email: string, signOut: string) => `Connecté en tant que ${email}. Ce n'est pas vous, ou ce n'est pas le moment ? ${signOut}`,
  signedInAs: (email: string) => `Connecté en tant que ${email}.`,
  studyHeading: "Étude d'utilisabilité",
  backToChat: "Retour à la conversation",
  tutorialInEnglish: "Le tutoriel est en anglais pour le moment.",
};
