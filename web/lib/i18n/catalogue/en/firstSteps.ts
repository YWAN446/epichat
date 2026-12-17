// The pages a person passes on the way into the chat, and back to from the account menu: their frame, around what stays
// English. On /consent the agreement itself (the terms, the boxes, the study, its buttons) stays English, under
// legal.englishOnly; /profile holds the questionnaire (the profile area); the tutorial stays English until its own stage.
export const firstSteps = {
  /** The heading of /consent for someone who still owes the first steps. */
  heading: "Before you start",
  /** Under the heading: `email` is the person's address, `signOut` the Sign out button (common.signOut). */
  signedInNotYou: (email: string, signOut: string) => `Signed in as ${email}. Not you, or not now? ${signOut}`,
  /** At the top of the questionnaire's page. */
  signedInAs: (email: string) => `Signed in as ${email}.`,
  /** The heading of /consent for someone past the first steps, opened from the account menu's "Usability study". */
  studyHeading: "Usability study",
  backToChat: "Back to the chat",
  /** Above the tutorial, on a page that is not in English. */
  tutorialInEnglish: "The tutorial is in English for now.",
};
