/**
 * Who uses EpiChat, for the researcher page: the institutions and organizations people named in their profiles, the countries
 * they are based in and the languages they prefer, each with how many people gave it.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { countryName } from "@/lib/client/format";
import { en } from "@/lib/i18n/catalogue/en";
import { languageLabel } from "@/lib/languages";

const PAGE = 1000;

export type AffiliationRow = {
  userId: string;
  affiliation: string | null;
  /** ISO3 of the country the person is based in. */
  homeCountry?: string | null;
  /** A code of lib/languages.ts, or the text as typed. */
  preferredLanguage?: string | null;
  /** Whether the questionnaire was saved. */
  completed: boolean;
};

export type AffiliationSummary = {
  /** People who saved the questionnaire. Not all of them saw the question: those who saved it before the question was added have no answer either. */
  saved: number;
  /** Of those, how many named an institution or organization. */
  named: number;
  /** Each answer with the people who gave it, the most named first and then by name; answers that differ only in case or spacing are one. */
  rows: { name: string; people: number }[];
};

const same = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();

/** Researcher accounts are left out. An answer is shown as its most common spelling (the first seen, on a tie). */
export function summarizeAffiliations(profiles: AffiliationRow[], excludeUserIds: ReadonlySet<string> = new Set()): AffiliationSummary {
  return summarizeAnswers(profiles, (profile) => profile.affiliation, excludeUserIds);
}

/** The countries people are based in, by name. */
export function summarizeHomeCountries(profiles: AffiliationRow[], excludeUserIds: ReadonlySet<string> = new Set()): AffiliationSummary {
  return summarizeAnswers(profiles, (profile) => (profile.homeCountry ? countryName(en, profile.homeCountry) : null), excludeUserIds);
}

/** The languages people prefer: the list's name for one of its languages, else the answer as typed. */
export function summarizeLanguages(profiles: AffiliationRow[], excludeUserIds: ReadonlySet<string> = new Set()): AffiliationSummary {
  return summarizeAnswers(profiles, (profile) => languageLabel(profile.preferredLanguage ?? null), excludeUserIds);
}

function summarizeAnswers(profiles: AffiliationRow[], answerOf: (profile: AffiliationRow) => string | null | undefined, excludeUserIds: ReadonlySet<string>): AffiliationSummary {
  const groups = new Map<string, Map<string, number>>();
  let saved = 0;
  let named = 0;
  for (const profile of profiles) {
    if (excludeUserIds.has(profile.userId) || !profile.completed) continue;
    saved += 1;
    const typed = answerOf(profile)?.trim().replace(/\s+/g, " ") ?? "";
    if (typed.length === 0) continue;
    named += 1;
    const spellings = groups.get(same(typed)) ?? new Map<string, number>();
    spellings.set(typed, (spellings.get(typed) ?? 0) + 1);
    groups.set(same(typed), spellings);
  }
  const rows = [...groups.values()].map((spellings) => {
    let name = "";
    let most = 0;
    let people = 0;
    for (const [spelling, count] of spellings) {
      people += count;
      if (count > most) [name, most] = [spelling, count];
    }
    return { name, people };
  });
  rows.sort((a, b) => b.people - a.people || a.name.localeCompare(b.name));
  return { saved, named, rows };
}

type Row = { user_id: string; affiliation: string | null; home_country: string | null; preferred_language: string | null; profile_completed_at: string | null };

/** Every profile's answer; pages until an empty page, since the server may cap a page below what was asked for. */
export async function loadAffiliations(admin: SupabaseClient): Promise<AffiliationRow[]> {
  const out: AffiliationRow[] = [];
  for (let from = 0; ; ) {
    const { data, error } = await admin.from("profiles").select("user_id, affiliation, home_country, preferred_language, profile_completed_at").order("user_id").range(from, from + PAGE - 1);
    if (error) throw new Error(`profiles read failed: ${error.message}`);
    const rows = (data ?? []) as Row[];
    for (const row of rows) out.push({ userId: row.user_id, affiliation: row.affiliation, homeCountry: row.home_country ?? null, preferredLanguage: row.preferred_language ?? null, completed: row.profile_completed_at !== null });
    if (rows.length === 0) return out;
    from += rows.length;
  }
}
