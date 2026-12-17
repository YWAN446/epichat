import type { Experience, Goal, MemoryKind, ResultsPref, Role } from "../../../enums";
import { plural } from "../../plural";
import { commaInt } from "../../../sim/pyformat";

// The questionnaire after the first steps (/profile) and the Dashboard's Profile tab, which ask the same questions; the
// tab's preferences and its list of what the assistant remembers. The choices are keyed by the values stored: lib/enums.ts
// keeps their English for the About block the assistant reads, and a test holds the two the same. The names in the lists
// of diseases, countries and languages stay English, and so does what is sent.
export const profile = {
  roles: {
    student: "Student",
    modeler: "Modeler",
    epidemiologist: "Epidemiologist",
    clinician: "Clinician",
    public_health_practitioner: "Public health practitioner",
    policy_maker: "Policy maker",
    communicator: "Journalist or communicator",
    general_public: "General public",
    other: "Other",
  } satisfies Record<Role, string>,
  experiences: { none: "None", some: "Some", a_lot: "A lot" } satisfies Record<Experience, string>,
  goals: { learning: "Learning", exploring: "Exploring scenarios", deciding: "Making decisions", communicating: "Communicating to others" } satisfies Record<Goal, string>,
  resultsPrefs: { summary: "Plain-language summary", tables: "Tables and numbers", charts: "Charts", all: "All of them" } satisfies Record<ResultsPref, string>,
  memoryKinds: {
    role: "Role",
    situation: "Situation",
    preference: "Preference",
    decision: "Decision they can make",
    solution: "Solution they already use",
    other: "Other",
  } satisfies Record<MemoryKind, string>,
  /** Each question's label, the same in the questionnaire and in the Profile tab. */
  fields: {
    role: "Role or position",
    experience: "Experience with epidemic models",
    goals: "What you want from simulations",
    disease: "Disease of interest",
    country: "Country of interest",
    decisions: "Decisions you can influence",
    affiliation: "Institution or organization",
    homeCountry: "Country you are based in",
    language: "Preferred language",
    resultsPref: "How you prefer results",
    reportFormat: "Preferred report format",
  },
  /** After the label of a question that may be left empty, in the questionnaire. */
  optional: "(optional)",
  /** The first choice of the role, while none is chosen. */
  choose: "Choose…",
  decisionsExample: "e.g. vaccination campaigns, school closures",
  affiliationExample: "e.g. a university, a health ministry, a company",
  affiliationNote: "This tells us who uses EpiChat. It is not given to the assistant.",
  whereNote: "These two answers tell us who uses EpiChat and which languages to support first. They are not given to the assistant.",
  /** Under a question the form cannot send as it is; homeCountry is the Profile tab's, the questionnaire says `country` for both countries. */
  problems: {
    role: "Please choose a role.",
    experience: "Please choose your experience with epidemic models.",
    goals: "Please choose at least one goal.",
    country: "Pick a country from the list.",
    homeCountry: "Pick the country you are based in from the list.",
  },
  saveFailed: "Could not save. Please try again.",
  /** The questionnaire's own words. */
  setup: {
    heading: "Tell us about yourself",
    intro: "Your answers shape how much detail the assistant gives and how it frames results. You can change them any time in the Dashboard's Profile tab.",
    save: "Save and continue",
  },
  /** The Profile tab's own words. */
  tab: {
    sections: { profile: "Profile", preferences: "Preferences", memory: "Memory" },
    save: "Save",
    cancel: "Cancel",
    saved: "Saved.",
    nextConversation: "Changes reach the assistant from your next conversation.",
    remember: "Remember things about me across conversations",
  },
  /** The list of what the assistant remembers, in the Profile tab. */
  memory: {
    off: "Memory is off: the assistant does not read or add to this list.",
    loading: "Loading…",
    failed: "Memory could not be loaded.",
    retry: "Retry",
    empty: "Nothing remembered yet. The assistant adds what you tell it about your role, your situation, and your preferences; you can add your own.",
    edit: "Edit",
    delete: "Delete",
    /** Not shown: the name of the choice of a new memory's kind, read by a screen reader. */
    kind: "Kind",
    /** Inside the empty field for a new memory, and its name for a screen reader. */
    newMemory: "Something to remember",
    add: "Add",
    forgetEverything: "Forget everything",
    /** Asked after Forget everything, beside the two buttons forget and keep. */
    forgetAll: (count: number) => `Forget all ${commaInt(count)} ${plural("en", count, { one: "memory", other: "memories" })}?`,
    forget: "Forget",
    keep: "Keep",
    /** Under a memory: `date` is written by lib/i18n/dates.ts. */
    addedByAssistant: (date: string) => `Added by the assistant on ${date}`,
    addedByYou: (date: string) => `Added by you on ${date}`,
  },
};
