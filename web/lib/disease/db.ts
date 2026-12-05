/**
 * The curated disease database as Python exports it (scripts/export_web_data.py):
 * summaries and warning range text are computed there, so this module only
 * resolves names. Mirrors epichat/disease_db.py lookup and detect_disease.
 */
import raw from "@/data/disease_db.json";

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

// Longest term first, so "german measles" wins over "measles"; the sort is stable, so file order breaks ties.
const TERMS: { pattern: RegExp; key: string }[] = ENTRIES.flatMap((entry) => [
  { term: entry.key, key: entry.key },
  ...entry.aliases.map((alias) => ({ term: alias.toLowerCase(), key: entry.key })),
])
  .sort((a, b) => b.term.length - a.term.length)
  .map(({ term, key }) => ({ pattern: new RegExp(`\\b${escapeRegExp(term)}\\b`), key }));

/** The first disease whose name or alias appears in the text as a whole word. */
export function detectDisease(text: string): string | null {
  const lower = text.toLowerCase();
  for (const { pattern, key } of TERMS) if (pattern.test(lower)) return key;
  return null;
}

/** Words that may stand beside a disease's name without making it another disease ("measles outbreak", "influenza A", "covid omicron variant"). */
const QUALIFIERS = new Set([
  "the", "a", "b", "type", "virus", "viruses", "disease", "diseases", "infection", "infections", "outbreak", "outbreaks", "epidemic", "epidemics",
  "pandemic", "fever", "seasonal", "human", "hemorrhagic", "haemorrhagic", "variant", "strain", "omicron", "delta", "alpha", "beta", "gamma",
  "original", "ancestral", "wild",
]);
const squash = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

export type ResolvedName = { key: string | null; near: string | null };

/**
 * The database disease a NAME stands for (disease scope, 2026-12-04). detectDisease finds a term anywhere in a text, which is right
 * for a conversation and wrong for a name: "avian influenza" is not the database's influenza, "viral meningitis" not its
 * meningococcal disease. A name resolves when it is a key or an alias (ignoring case, spaces and punctuation: "SARS-CoV2"), or one
 * of them with only qualifiers beside it. Otherwise key is null and near names the entry whose term the name contains, for the
 * assistant to tell apart.
 */
export function resolveDisease(name: string): ResolvedName {
  const exact = lookup(name);
  if (exact) return { key: exact.key, near: null };
  const squashed = squash(name);
  if (squashed) {
    for (const entry of ENTRIES) if (squash(entry.key) === squashed || entry.aliases.some((alias) => squash(alias) === squashed)) return { key: entry.key, near: null };
  }
  const lower = name.toLowerCase();
  for (const { pattern, key } of TERMS) {
    const match = pattern.exec(lower);
    if (!match) continue;
    const rest = `${lower.slice(0, match.index)} ${lower.slice(match.index + match[0].length)}`.split(/[^a-z0-9]+/).filter(Boolean);
    return rest.every((word) => QUALIFIERS.has(word) || /^\d+$/.test(word)) ? { key, near: null } : { key: null, near: key };
  }
  return { key: null, near: null };
}
