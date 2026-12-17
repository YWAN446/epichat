/**
 * The questionnaire's answers not yet saved, kept across a reload that changes the page's language as the chat's message is
 * (lib/client/draftText.ts): in the tab's own storage, for one page load, for the account that wrote them. They are the form's
 * own values, a disease or a country kept by its code when the lists know its name (the next page names it in its own language),
 * else as typed; a language as typed. Read back field by field: a code the form does not know, or a value of the wrong kind,
 * gives the page's own value.
 */
import { keepForNextPage, tabStorage, takeFromLastPage } from "@/lib/client/draftText";
import { countryIso3For, countryLabel } from "@/lib/client/profile";
import { EXPERIENCES, EXPORT_FORMATS, GOALS, RESULTS_PREFS, ROLES, type Experience, type ExportFormat, type Goal, type ResultsPref, type Role } from "@/lib/enums";
import type { Catalogue } from "@/lib/i18n/catalogue/en";
import { homeCountryIso3For } from "@/lib/profile/homeCountry";
import { diseaseKeyFor, diseaseLabel } from "@/lib/profile/options";

const KEY = "epichat.answers";

/** The questionnaire's fields as the form holds them (components/ProfileSetup.tsx); "" is a choice not made yet. */
export type Answers = {
  role: Role | "";
  experience: Experience | "";
  goals: Goal[];
  disease: string;
  country: string;
  decisions: string;
  affiliation: string;
  homeCountry: string;
  language: string;
  resultsPref: ResultsPref;
  reportFormat: ExportFormat;
};

const isText = (value: unknown): value is string => typeof value === "string";
const oneOf =
  <T extends string>(codes: readonly T[]) =>
  (value: unknown): value is T =>
    typeof value === "string" && (codes as readonly string[]).includes(value);
const oneOfOrNone =
  <T extends string>(codes: readonly T[]) =>
  (value: unknown): value is T | "" =>
    value === "" || oneOf(codes)(value);
const isGoals = (value: unknown): value is Goal[] => Array.isArray(value) && value.every(oneOf(GOALS)) && new Set(value).size === value.length;

const CHECKS: { [K in keyof Answers]: (value: unknown) => value is Answers[K] } = {
  role: oneOfOrNone(ROLES),
  experience: oneOfOrNone(EXPERIENCES),
  goals: isGoals,
  disease: isText,
  country: isText,
  decisions: isText,
  affiliation: isText,
  homeCountry: isText,
  language: isText,
  resultsPref: oneOf(RESULTS_PREFS),
  reportFormat: oneOf(EXPORT_FORMATS),
};

/** The fields a code is kept for, each with how the page names a kept code (text that is not a code comes back as it is). */
const NAMED: Partial<Record<keyof Answers, (t: Catalogue, value: string) => string>> = { disease: diseaseLabel, country: countryLabel, homeCountry: countryLabel };

/** Keep the answers on screen (`t` is their page's texts) for the next page, for this account only. */
export function keepAnswers(t: Catalogue, account: string, answers: Answers, store: Storage | null = tabStorage()): void {
  const coded = {
    ...answers,
    disease: diseaseKeyFor(t, answers.disease) ?? answers.disease,
    country: countryIso3For(t, answers.country) ?? answers.country,
    homeCountry: homeCountryIso3For(t, answers.homeCountry) ?? answers.homeCountry,
  };
  keepForNextPage(KEY, account, { answers: coded }, store);
}

/**
 * The answers kept for this account, each checked against `initial` (the page's own values), a kept code by its name in `t`'s
 * language; null when none were. Removed.
 */
export function takeAnswers(t: Catalogue, account: string, initial: Answers, store: Storage | null = tabStorage()): Answers | null {
  const kept = takeFromLastPage(KEY, account, store)?.answers;
  if (typeof kept !== "object" || kept === null || Array.isArray(kept)) return null;
  const field = <K extends keyof Answers>(name: K): Answers[K] => {
    const value: unknown = (kept as Record<string, unknown>)[name];
    if (!CHECKS[name](value)) return initial[name];
    const named = NAMED[name];
    return named ? (named(t, value as string) as Answers[K]) : value;
  };
  return {
    role: field("role"),
    experience: field("experience"),
    goals: field("goals"),
    disease: field("disease"),
    country: field("country"),
    decisions: field("decisions"),
    affiliation: field("affiliation"),
    homeCountry: field("homeCountry"),
    language: field("language"),
    resultsPref: field("resultsPref"),
    reportFormat: field("reportFormat"),
  };
}

/**
 * The page has come to life (after mounting, so the server's markup matches): the answers kept for this account go into the
 * form through `put`. React runs a mount effect twice in development; the second run finds nothing kept and does nothing.
 */
export function restoreAnswers(t: Catalogue, account: string, initial: Answers, put: (answers: Answers) => void, store: Storage | null = tabStorage()): void {
  const kept = takeAnswers(t, account, initial, store);
  if (kept) put(kept);
}

/** A save went through: nothing is left to bring back. */
export function dropAnswers(store: Storage | null = tabStorage()): void {
  try {
    store?.removeItem(KEY);
  } catch {
    // Nothing could be kept, so nothing is left.
  }
}
