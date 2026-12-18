/**
 * The participant profile (profile spec, section 4): the fields as the app
 * holds them, the questionnaire's zod schema, the partial-update schema, and
 * the two normalizers the page and the routes share.
 */
import { z } from "zod";
import names from "@/data/country_names.json";
import { isHomeCountry } from "./homeCountry";
import { diseaseKeyFor } from "./options";
import { lookup } from "@/lib/disease/db";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { LOCALES } from "@/lib/i18n/locales";
import { LANGUAGE_MAX } from "@/lib/languages";
import { AFFILIATION_MAX, EXPERIENCES, EXPORT_FORMATS, GOALS, RESULTS_PREFS, ROLES, type Experience, type ExportFormat, type Goal, type ParticipantType, type ResultsPref, type Role } from "@/lib/enums";

export type ProfileFields = {
  role: Role | null;
  experience: Experience | null;
  goals: Goal[];
  /** A disease key from the database, or the text as typed. */
  diseaseInterest: string | null;
  /** ISO3. */
  countryInterest: string | null;
  decisions: string | null;
  /** The institution or organization the person is with, as typed. Kept to understand who uses EpiChat; never given to the assistant. */
  affiliation: string | null;
  /** ISO3 of the country the person is based in. As the institution: kept to understand who uses EpiChat, never given to the assistant. */
  homeCountry: string | null;
  /** A code of lib/languages.ts, or the text as typed. Collected only: nothing follows it yet, and the assistant is not given it. */
  preferredLanguage: string | null;
  resultsPref: ResultsPref;
  reportFormat: ExportFormat;
  memoryEnabled: boolean;
  /** Null until the questionnaire is saved. */
  completedAt: string | null;
};

export const EMPTY_PROFILE: ProfileFields = {
  role: null,
  experience: null,
  goals: [],
  diseaseInterest: null,
  countryInterest: null,
  decisions: null,
  affiliation: null,
  homeCountry: null,
  preferredLanguage: null,
  resultsPref: "all",
  reportFormat: "pdf",
  memoryEnabled: true,
  completedAt: null,
};

const COUNTRIES = names as Record<string, string>;

/** True for an ISO3 code in country_names.json (upper case only). */
export function isCountry(iso3: string): boolean {
  return Object.hasOwn(COUNTRIES, iso3);
}

/**
 * The database's key when the text names a disease (key, alias, or its name in any of the interface's languages, whatever the
 * capitals and accents), else the text as typed. The forms send the key already; a name comes from a page older than that.
 */
export function diseaseKeyOrText(text: string): string {
  const trimmed = text.trim();
  const direct = lookup(trimmed);
  if (direct) return direct.key;
  for (const locale of LOCALES) {
    const key = diseaseKeyFor(catalogueFor(locale), trimmed);
    if (key) return key;
  }
  return trimmed;
}

const country = z.string().refine(isCountry, "Not a country in the list");
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => (s.length === 0 ? null : s))
    .nullable()
    .optional();

/** As optionalText, for a name on one line: a control character (a tab, a line break, a NUL the database would refuse with an error) and any run of spaces become one space. */
const oneLine = (max: number) =>
  z
    .string()
    .transform((s) => s.replace(/[\p{Cc}\s]+/gu, " ").trim())
    .pipe(z.string().max(max))
    .transform((s) => (s.length === 0 ? null : s))
    .nullable()
    .optional();

const OPTIONAL = {
  diseaseInterest: optionalText(60),
  countryInterest: country.nullable().optional(),
  decisions: optionalText(200),
  affiliation: oneLine(AFFILIATION_MAX),
  homeCountry: z.string().refine(isHomeCountry, "Not a country in the list").nullable().optional(),
  preferredLanguage: oneLine(LANGUAGE_MAX),
  resultsPref: z.enum(RESULTS_PREFS).optional(),
  reportFormat: z.enum(EXPORT_FORMATS).optional(),
};

/** The questionnaire: role, experience, and at least one goal are required. */
export const SetupInput = z.strictObject({
  role: z.enum(ROLES),
  experience: z.enum(EXPERIENCES),
  goals: z.array(z.enum(GOALS)).min(1),
  ...OPTIONAL,
});
export type SetupArgs = z.infer<typeof SetupInput>;

/** A partial update from the Profile tab; a goals list can never be emptied. */
export const ProfilePatch = z.strictObject({
  role: z.enum(ROLES).optional(),
  experience: z.enum(EXPERIENCES).optional(),
  goals: z.array(z.enum(GOALS)).min(1).optional(),
  ...OPTIONAL,
  memoryEnabled: z.boolean().optional(),
});
export type ProfilePatchArgs = z.infer<typeof ProfilePatch>;

/** The role the study's enrolment category implies, when the mapping is plain. */
export function prefillRole(type: ParticipantType | null): Role | null {
  if (type === "graduate_student") return "student";
  if (type === "public_health_practitioner") return "public_health_practitioner";
  return null;
}
