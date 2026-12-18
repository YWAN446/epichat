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

/** A name to look for in a text in lower case (and as written, in NFC, for a name whose capitals count): where it is found first, or null. */
type Term = { key: string; name: string; length: number; at: (text: string, written: string) => { index: number; length: number } | null };

const HAN = /\p{Script=Han}/u;
const unaccented = (s: string): string => s.normalize("NFD").replace(/\p{M}/gu, "").normalize("NFC");
const lowered = (s: string): string => s.normalize("NFC").toLowerCase();

function placesOf(text: string, word: string): number[] {
  const places: number[] = [];
  for (let at = text.indexOf(word); at !== -1; at = text.indexOf(word, at + 1)) places.push(at);
  return places;
}

/**
 * A name in Latin letters is found where no Latin letter, digit or underscore stands beside it: "tb" is not in "también", nor
 * in "tb_test", as the old word boundary had it, and "RSV" is in "RSV感染". A Chinese name is found anywhere, since Chinese has
 * no spaces. Where one of the `not` words overlaps it, that place is not the name.
 */
function termFor(key: string, written: string, not: string[] = []): Term {
  const name = lowered(written);
  const others = not.map(lowered);
  const taken = (text: string, index: number) => others.some((word) => placesOf(text, word).some((at) => at < index + name.length && index < at + word.length));
  const word = new RegExp(`(?<![\\p{Script=Latin}0-9_])${escapeRegExp(name)}(?![\\p{Script=Latin}0-9_])`, "gu");
  const places: (text: string) => number[] = HAN.test(name) ? (text) => placesOf(text, name) : (text) => (text.includes(name) ? [...text.matchAll(word)].map((match) => match.index) : []);
  return {
    key,
    name,
    length: name.length,
    at(text) {
      const index = places(text).find((at) => !taken(text, at));
      return index === undefined ? null : { index, length: name.length };
    },
  };
}

/**
 * In Spanish and French "a" is a word of its own ("la hepatitis a menudo…", "l'hépatite a tué…"): on their pages a name that ends
 * in it (hepatitis A's, none of which has `not` words) is the name where its A is a capital, or a small a with nothing after it
 * but punctuation (review of the whole branch, decided). Read in the text as written, for its capitals.
 */
function withCapitalA(term: Term): Term {
  const word = new RegExp(`(?<![\\p{Script=Latin}0-9_])${escapeRegExp(term.name)}(?![\\p{Script=Latin}0-9_])`, "giu");
  return {
    ...term,
    at(_text, written) {
      for (const match of written.matchAll(word)) {
        const end = match.index + match[0].length;
        if (written[end - 1] === "A" || /^\s*(?:\p{P}|$)/u.test(written.slice(end))) return { index: match.index, length: match[0].length };
      }
      return null;
    },
  };
}
const A_IS_A_WORD: readonly Locale[] = ["es", "fr"];
const endsInA = (term: Term): boolean => / a$/.test(term.name);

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
const onlyIn = (locale: Locale): Term[] => OTHERS.filter((other) => other.only === locale).map((other) => other.term);

/**
 * The names a page looks for, in order. In English: the database's English names, so English text is read as it always was,
 * then every other language's, longest first; a word of one language only ("gripe") is not looked for. In another language:
 * one list of all of them, longest first, as English has always read its own; that language's words of its own are ranked in
 * it like the rest, each in the place of the English name it is written as ("rubeola", English measles, is Spanish rubella).
 * In Spanish and French, hepatitis A's A is read as withCapitalA says.
 */
function namesFor(locale: Locale): Term[] {
  if (locale === "en") return [...ENGLISH, ...inAnyLanguage];
  const english = ENGLISH.map(ownOr(locale));
  const own = onlyIn(locale);
  const names = longestFirst([...english, ...inAnyLanguage, ...own.filter((term) => !english.includes(term))]);
  return A_IS_A_WORD.includes(locale) ? names.map((term) => (endsInA(term) ? withCapitalA(term) : term)) : names;
}
/** An English name, or in its place the word of the page's language that is written as it ("rubeola" on a Spanish page). */
function ownOr(locale: Locale): (english: Term) => Term {
  const own = onlyIn(locale);
  return (english) => own.find((term) => term.name === english.name) ?? english;
}
const BY_LANGUAGE = Object.fromEntries(LOCALES.map((locale) => [locale, namesFor(locale)])) as Record<Locale, Term[]>;

/** The first disease, in the page's order of names (namesFor), whose name appears in the text as a word of its own. */
export function detectDisease(text: string, locale: Locale = "en"): string | null {
  const written = text.normalize("NFC");
  const lower = lowered(written);
  return BY_LANGUAGE[locale].find((term) => term.at(lower, written) !== null)?.key ?? null;
}

/** Words that may stand beside a disease's name without making it another disease ("measles outbreak", "influenza A", "covid omicron variant"). */
const QUALIFIERS = new Set([
  "the", "a", "b", "type", "virus", "viruses", "disease", "diseases", "infection", "infections", "outbreak", "outbreaks", "epidemic", "epidemics",
  "pandemic", "fever", "seasonal", "human", "hemorrhagic", "haemorrhagic", "variant", "strain", "omicron", "delta", "alpha", "beta", "gamma",
  "original", "ancestral", "wild", ...OTHER_QUALIFIERS,
]);
const squash = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
/** The French elisions d' and l' taken off the words they stand before ("épidémie d'Ebola", "l’hépatite A"). */
const withoutElisions = (s: string): string => s.replace(/(?<!\p{L})[dl]['’](?=\p{L})/giu, "");
/** As squash, for a name in any language: accents, case, spaces and punctuation aside. */
const folded = (s: string): string => unaccented(lowered(s)).replace(/[^\p{L}\p{N}]+/gu, "");
/**
 * Every name of every language, a word of one language's included: a name is no conversation, so it is read in any; on a page in
 * another language than English, that language's words in the place of the English names they are written as, as detectDisease.
 */
const ANY_NAME = Object.fromEntries(LOCALES.map((locale) => [locale, [...ENGLISH.map(ownOr(locale)), ...longestFirst(OTHERS.map((other) => other.term))]])) as Record<Locale, Term[]>;

export type ResolvedName = { key: string | null; near: string | null };

/**
 * The database disease a NAME stands for (disease scope, 2026-12-04). detectDisease finds a term anywhere in a text, which is right
 * for a conversation and wrong for a name: "avian influenza" is not the database's influenza, "viral meningitis" not its
 * meningococcal disease. A name resolves when it is a key or an alias (ignoring case, spaces and punctuation: "SARS-CoV2"), or a
 * name in another language (accents aside too: "Sarampion"), or one of them with only qualifiers beside it ("brote de sarampión",
 * "麻疹疫情"). Otherwise key is null and near names the entry whose term the name contains ("gripe aviar", 禽流感), for the
 * assistant to tell apart. On a page in another language than English, that language's words come before the English names they
 * are written as, as in detectDisease: "rubeola" is rubella on a Spanish page and measles on the others.
 */
export function resolveDisease(name: string, locale: Locale = "en"): ResolvedName {
  const bare = withoutElisions(name);
  const plain = folded(bare);
  const own = plain && locale !== "en" ? OTHERS.find((other) => other.only === locale && folded(other.form) === plain) : undefined;
  if (own) return { key: own.key, near: null };
  const exact = lookup(name);
  if (exact) return { key: exact.key, near: null };
  const squashed = squash(name);
  if (squashed) {
    for (const entry of ENTRIES) if (squash(entry.key) === squashed || entry.aliases.some((alias) => squash(alias) === squashed)) return { key: entry.key, near: null };
  }
  const other = plain ? OTHERS.find(({ form }) => folded(form) === plain) : undefined;
  if (other) return { key: other.key, near: null };
  const written = bare.normalize("NFC");
  const lower = lowered(written);
  for (const term of ANY_NAME[locale]) {
    const found = term.at(lower, written);
    if (!found) continue;
    const rest = `${lower.slice(0, found.index)} ${lower.slice(found.index + found.length)}`.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    return rest.every((word) => QUALIFIERS.has(word) || /^\d+$/.test(word)) ? { key: term.key, near: null } : { key: null, near: term.key };
  }
  return { key: null, near: null };
}
