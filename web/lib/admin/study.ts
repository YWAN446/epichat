/**
 * Who is in the usability study, and when, for the researcher view's "people in the study only" setting. The study is
 * optional since 2026-12-14, and only what a person did while in it may be studied, published from or quoted (the consent
 * form). The record is `study_membership` (migration 0010): one row per answer, and a person is in the study from each
 * 'joined' to their next 'declined'.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

const PAGE = 1000;

export type StudyAnswer = { userId: string; choice: "joined" | "declined"; at: string };
/** For each person, the periods they were in the study, oldest first; `to` is null while they still are. */
export type StudyPeriods = Map<string, { from: number; to: number | null }[]>;

/** The periods the answers make, whatever order they come in. An answer whose time cannot be read is left out. */
export function studyPeriods(answers: StudyAnswer[]): StudyPeriods {
  const timed = answers.map((answer) => ({ ...answer, ms: Date.parse(answer.at) })).filter((answer) => Number.isFinite(answer.ms));
  timed.sort((a, b) => a.ms - b.ms);
  const periods: StudyPeriods = new Map();
  for (const answer of timed) {
    const own = periods.get(answer.userId) ?? [];
    const open = own.length > 0 && own[own.length - 1].to === null ? own[own.length - 1] : null;
    // joining again while in the study (a new consent text) keeps the period; declining while out changes nothing
    if (answer.choice === "joined" && !open) own.push({ from: answer.ms, to: null });
    if (answer.choice === "declined" && open) open.to = answer.ms;
    periods.set(answer.userId, own);
  }
  return periods;
}

/** True when the person was in the study at that moment. The moment they left is outside it. */
export function inStudyAt(periods: StudyPeriods, userId: string, at: string): boolean {
  const ms = Date.parse(at);
  if (!Number.isFinite(ms)) return false;
  return (periods.get(userId) ?? []).some((period) => ms >= period.from && (period.to === null || ms < period.to));
}

/** The people in the study now. */
export function inStudyNow(periods: StudyPeriods): Set<string> {
  const ids = new Set<string>();
  for (const [userId, own] of periods) if (own.length > 0 && own[own.length - 1].to === null) ids.add(userId);
  return ids;
}

/** What people did while they were in the study. */
export function duringStudy<T extends { userId: string; at: string }>(events: T[], periods: StudyPeriods): T[] {
  return events.filter((event) => inStudyAt(periods, event.userId, event.at));
}

type Row = { user_id: string; choice: StudyAnswer["choice"]; at: string };

/** Every answer about the study, up to a thousand rows at a time until an empty page. */
export async function loadStudyAnswers(admin: SupabaseClient): Promise<StudyAnswer[]> {
  const answers: StudyAnswer[] = [];
  // The server may cap a page below what was asked for, so only an empty page ends the read.
  for (let from = 0; ; ) {
    const { data, error } = await admin.from("study_membership").select("user_id, choice, at").order("id").range(from, from + PAGE - 1);
    if (error) throw new Error(`study_membership read failed: ${error.message}`);
    const rows = (data ?? []) as unknown as Row[];
    for (const row of rows) answers.push({ userId: row.user_id, choice: row.choice, at: row.at });
    if (rows.length === 0) return answers;
    from += rows.length;
  }
}
