/** Who uses EpiChat, for the researcher page: the institutions and organizations people named in their profiles, with how many named each. */
import type { SupabaseClient } from "@supabase/supabase-js";

const PAGE = 1000;

export type AffiliationRow = { userId: string; affiliation: string | null; /** Whether the questionnaire was saved. */ completed: boolean };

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
  const groups = new Map<string, Map<string, number>>();
  let saved = 0;
  let named = 0;
  for (const profile of profiles) {
    if (excludeUserIds.has(profile.userId) || !profile.completed) continue;
    saved += 1;
    const typed = profile.affiliation?.trim().replace(/\s+/g, " ") ?? "";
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

type Row = { user_id: string; affiliation: string | null; profile_completed_at: string | null };

/** Every profile's answer; pages until an empty page, since the server may cap a page below what was asked for. */
export async function loadAffiliations(admin: SupabaseClient): Promise<AffiliationRow[]> {
  const out: AffiliationRow[] = [];
  for (let from = 0; ; ) {
    const { data, error } = await admin.from("profiles").select("user_id, affiliation, profile_completed_at").order("user_id").range(from, from + PAGE - 1);
    if (error) throw new Error(`profiles read failed: ${error.message}`);
    const rows = (data ?? []) as Row[];
    for (const row of rows) out.push({ userId: row.user_id, affiliation: row.affiliation, completed: row.profile_completed_at !== null });
    if (rows.length === 0) return out;
    from += rows.length;
  }
}
