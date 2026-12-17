/**
 * The curated disease database as Python exports it (scripts/export_web_data.py):
 * summaries and warning range text are computed there, so this module only
 * resolves names. Mirrors epichat/disease_db.py lookup and detect_disease, and
 * reads the names of the other languages too (lib/disease/otherNames.ts).
 */
import raw from "@/data/disease_db.json";
import { LOCALES, type Locale } from "@/lib/i18n/locales";
import { OTHER_NAMES, OTHER_QUALIFIERS } from "./otherNames";

export const PARAMETERS = [
  "r0",
  "incubation_days",
  "infectious_days",
  "fatality_rate",
  "average_contacts_daily",
  "immunity_duration",
  "asymptomatic_fraction",
] as const;
export type ParameterName = (typeof PARAMETERS)[number];

export type ParameterSummary = {
  status: "ok" | "under_review" | "estimates_only" | "no_source";
  n_estimates: number;
  unit?: string;
  min?: number;
  max?: number;
  typical?: number;
  source?: string;
  estimate_range?: [number, number];
  estimate_extremes?: { value: number; population?: string; source_type?: string; title?: string }[];
  notes?: string;
  special_value?: string;
  review_note?: string;
};

export type FlatParam = {
  min: number | null;
  max: number | null;
  typical: number | null;
  source: string;
  unit: string | null;
  note: string | null;
  range_text: string | null;
};

export type DefaultModel = { model: string; reason: string; follows_starsim_library: boolean; needs: string[] };

export type DiseaseEntry = {
  key: string;
  display_name: string;
  aliases: string[];
  /** How the model only approximates this disease's spread (dengue, cholera, tuberculosis); the assistant states it. */
  model_note?: string;
  /** Set for a disease where many people are already immune from past infection, with the reason: the assistant asks for that share (2026-12-05). */
  past_infection?: string;
  /** The model a new scenario for this disease gets unless the user asks for another (2026-12-05); needs names the database parameters it takes beyond R0 and the infectious period. */
  default_model?: DefaultModel;
  summaries: Record<string, ParameterSummary | null>;
  flat: Record<string, FlatParam | null>;
};

type DbFile = { diseases: Record<string, Omit<DiseaseEntry, "key">> };
const DB = raw as unknown as DbFile;
const ENTRIES: DiseaseEntry[] = Object.entries(DB.diseases).map(([key, entry]) => ({ key, ...entry }));

/** Every disease key, in the database's file order. */
export function knownDiseases(): string[] {
  return ENTRIES.map((e) => e.key);
}

/** Exact match on a key or an alias, case-insensitive and trimmed. */
export function lookup(name: string): DiseaseEntry | null {
  const wanted = name.toLowerCase().trim();
  for (const entry of ENTRIES) {
    if (entry.key === wanted) return entry;
    if (entry.aliases.some((alias) => alias.toLowerCase() === wanted)) return entry;
  }
  return null;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** A name to look for in a text in lower case: where it is found first, or null. */
type Term = { key: string; length: number; at: (text: string) => { index: number; length: number } | null };

const HAN = /\p{Script=Han}/u;
const unaccented = (s: string): string => s.normalize("NFD").replace(/\p{M}/gu, "").normalize("NFC");
const lowered = (s: string): string => s.normalize("NFC").toLowerCase();

function placesOf(text: string, word: string): number[] {
  const places: number[] = [];
  for (let at = text.indexOf(word); at !== -1; at = text.indexOf(word, at + 1)) places.push(at);
  return places;
}

/**
 * A name in Latin letters is found between characters that are not letters ("tb" is not in "también"); a Chinese name anywhere,
 * since Chinese has no spaces. Where one of the `not` words overlaps it, that place is not the name.
 */
function termFor(key: string, written: string, not: string[] = []): Term {
  const name = lowered(written);
  const others = not.map(lowered);
  const taken = (text: string, index: number) => others.some((word) => placesOf(text, word).some((at) => at < index + name.length && index < at + word.length));
  const word = new RegExp(`(?<!\\p{L})${escapeRegExp(name)}(?!\\p{L})`, "gu");
  const places: (text: string) => number[] = HAN.test(name) ? (text) => placesOf(text, name) : (text) => (text.includes(name) ? [...text.matchAll(word)].map((match) => match.index) : []);
  return {
    key,
    length: name.length,
    at(text) {
      const index = places(text).find((at) => !taken(text, at));
      return index === undefined ? null : { index, length: name.length };
    },
  };
}

// Longest term first, so "german measles" wins over "measles"; the sort is stable, so file order breaks ties.
const longestFirst = (terms: Term[]): Term[] => terms.sort((a, b) => b.length - a.length);
const ENGLISH = longestFirst(ENTRIES.flatMap((entry) => [entry.key, ...entry.aliases].map((term) => termFor(entry.key, term))));

/** The other languages' names, each in its forms: as written, and without its accents unless it is one language's only. */
const OTHERS = Object.values(OTHER_NAMES).flatMap((byKey) =>
  Object.entries(byKey).flatMap(([key, entries]) =>
    entries.flatMap((entry) => {
      const { name, only, not } = typeof entry === "string" ? { name: entry, only: undefined, not: undefined } : entry;
      const forms = only ? [name] : [...new Set([name, unaccented(name)])];
      return forms.map((form) => ({ key, form, only, term: termFor(key, form, not) }));
    }),
  ),
);
const inAnyLanguage = longestFirst(OTHERS.filter((other) => !other.only).map((other) => other.term));
const onlyIn = (locale: Locale): Term[] => longestFirst(OTHERS.filter((other) => other.only === locale).map((other) => other.term));
const BY_LANGUAGE = Object.fromEntries(LOCALES.map((locale) => [locale, [...onlyIn(locale), ...ENGLISH, ...inAnyLanguage]])) as Record<Locale, Term[]>;

/**
 * The first disease whose name appears in the text as a word of its own: a word two languages share in the page's language
 * ("gripe" and "rubeola" are Spanish words only on a Spanish page), then the database's English names, so that English text is
 * read as it always was, then the names of every other language, longest first.
 */
export function detectDisease(text: string, locale: Locale = "en"): string | null {
  const lower = lowered(text);
  return BY_LANGUAGE[locale].find((term) => term.at(lower) !== null)?.key ?? null;
}

/** Words that may stand beside a disease's name without making it another disease ("measles outbreak", "influenza A", "covid omicron variant"). */
const QUALIFIERS = new Set([
  "the", "a", "b", "type", "virus", "viruses", "disease", "diseases", "infection", "infections", "outbreak", "outbreaks", "epidemic", "epidemics",
  "pandemic", "fever", "seasonal", "human", "hemorrhagic", "haemorrhagic", "variant", "strain", "omicron", "delta", "alpha", "beta", "gamma",
  "original", "ancestral", "wild", ...OTHER_QUALIFIERS,
]);
const squash = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
/** As squash, for a name in any language: accents, case, spaces and punctuation aside. */
const folded = (s: string): string => unaccented(lowered(s)).replace(/[^\p{L}\p{N}]+/gu, "");
/** Every name of every language, a word of one language's included: a name is no conversation, so it is read in any. */
const ANY_NAME = [...ENGLISH, ...longestFirst(OTHERS.map((other) => other.term))];

export type ResolvedName = { key: string | null; near: string | null };

/**
 * The database disease a NAME stands for (disease scope, 2026-12-04). detectDisease finds a term anywhere in a text, which is right
 * for a conversation and wrong for a name: "avian influenza" is not the database's influenza, "viral meningitis" not its
 * meningococcal disease. A name resolves when it is a key or an alias (ignoring case, spaces and punctuation: "SARS-CoV2"), or a
 * name in another language (accents aside too: "Sarampion"), or one of them with only qualifiers beside it ("brote de sarampión",
 * "麻疹疫情"). Otherwise key is null and near names the entry whose term the name contains ("gripe aviar", 禽流感), for the
 * assistant to tell apart.
 */
export function resolveDisease(name: string): ResolvedName {
  const exact = lookup(name);
  if (exact) return { key: exact.key, near: null };
  const squashed = squash(name);
  if (squashed) {
    for (const entry of ENTRIES) if (squash(entry.key) === squashed || entry.aliases.some((alias) => squash(alias) === squashed)) return { key: entry.key, near: null };
  }
  const plain = folded(name);
  const other = plain ? OTHERS.find(({ form }) => folded(form) === plain) : undefined;
  if (other) return { key: other.key, near: null };
  const lower = lowered(name);
  for (const term of ANY_NAME) {
    const found = term.at(lower);
    if (!found) continue;
    const rest = `${lower.slice(0, found.index)} ${lower.slice(found.index + found.length)}`.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    return rest.every((word) => QUALIFIERS.has(word) || /^\d+$/.test(word)) ? { key: term.key, near: null } : { key: null, near: term.key };
  }
  return { key: null, near: null };
}
