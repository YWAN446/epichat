/** The researcher view's "people in the study only" setting: only what a person did while in the study may be studied or quoted. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { summarizeAffiliations } from "@/lib/admin/affiliations";
import { duringStudy, inStudyAt, inStudyNow, loadStudyAnswers, studyPeriods, type StudyAnswer } from "@/lib/admin/study";
import { weeklySuggestionUse, type UseEvent } from "@/lib/admin/suggestionUse";
import { summarizeTutorial, type TutorialEvent } from "@/lib/admin/tutorialUse";

const day = (n: number, hour = 12) => `2026-12-${String(n).padStart(2, "0")}T${String(hour).padStart(2, "0")}:00:00Z`;
const a = (userId: string, choice: StudyAnswer["choice"], n: number): StudyAnswer => ({ userId, choice, at: day(n) });

describe("when a person is in the study", () => {
  // a: joined and stayed. b: joined, left, joined again. c: declined from the start. d: joined and left.
  const ANSWERS = [a("a", "joined", 1), a("b", "joined", 2), a("b", "declined", 5), a("b", "joined", 9), a("c", "declined", 3), a("d", "joined", 4), a("d", "declined", 6)];
  const periods = studyPeriods(ANSWERS);

  it("is from each time they joined to the next time they left", () => {
    expect(inStudyAt(periods, "a", day(1))).toBe(true);
    expect(inStudyAt(periods, "a", day(1, 11))).toBe(false);
    expect(inStudyAt(periods, "a", day(20))).toBe(true);
    for (const [n, inside] of [[1, false], [2, true], [4, true], [5, false], [7, false], [9, true], [15, true]] as const) expect([n, inStudyAt(periods, "b", day(n))]).toEqual([n, inside]);
    for (const n of [1, 3, 10]) expect(inStudyAt(periods, "c", day(n))).toBe(false);
    expect(inStudyAt(periods, "d", day(5))).toBe(true);
    expect(inStudyAt(periods, "d", day(6))).toBe(false);
    // someone with no answer, and a time that cannot be read
    expect(inStudyAt(periods, "nobody", day(5))).toBe(false);
    expect(inStudyAt(periods, "a", "not a time")).toBe(false);
  });

  it("does not depend on the order the answers are read in, and survives repeated answers", () => {
    expect(studyPeriods([...ANSWERS].reverse())).toEqual(periods);
    // joining again while in (a new consent text) keeps the first day; declining twice ends once
    const repeated = studyPeriods([a("x", "joined", 1), a("x", "joined", 3), a("x", "declined", 5), a("x", "declined", 7), a("y", "joined", 2), { userId: "y", choice: "declined", at: "garbled" }]);
    expect(repeated.get("x")).toEqual([{ from: Date.parse(day(1)), to: Date.parse(day(5)) }]);
    expect(repeated.get("y")).toEqual([{ from: Date.parse(day(2)), to: null }]);
  });

  it("knows who is in the study now", () => {
    expect([...inStudyNow(periods)].sort()).toEqual(["a", "b"]);
    expect(inStudyNow(studyPeriods([]))).toEqual(new Set());
  });

  it("keeps only what people did while they were in it", () => {
    const turn = (userId: string, n: number): UseEvent => ({ userId, at: day(n), kind: "turn", source: null });
    const events = [turn("a", 2), turn("b", 3), turn("b", 6), turn("b", 10), turn("c", 4), turn("d", 5), turn("d", 8), turn("e", 5)];
    expect(duringStudy(events, periods).map((event) => `${event.userId}${event.at.slice(8, 10)}`)).toEqual(["a02", "b03", "b10", "d05"]);
    expect(duringStudy(events, studyPeriods([]))).toEqual([]);
  });

  it("the tables then count study members only", () => {
    const now = new Date(day(14));
    const turn = (userId: string, n: number): UseEvent => ({ userId, at: day(n), kind: "turn", source: null });
    const all = [turn("a", 8), turn("b", 10), turn("c", 9), turn("e", 9), turn("b", 7)];
    const weekOf = (events: UseEvent[]) => weeklySuggestionUse(events, now).reduce((sum, week) => sum + week.turns, 0);
    expect(weekOf(all)).toBe(5);
    expect(weekOf(duringStudy(all, periods))).toBe(2);
    const started = (userId: string, n: number): TutorialEvent => ({ userId, at: day(n), kind: "tutorial_started", replay: false, step: null, how: null });
    const tutorial = [started("a", 1), started("b", 2), started("c", 3), started("d", 7), started("e", 2)];
    expect(summarizeTutorial(tutorial).started).toBe(5);
    expect(summarizeTutorial(duringStudy(tutorial, periods)).started).toBe(2);
    const members = inStudyNow(periods);
    const profiles = ["a", "b", "c", "d"].map((userId) => ({ userId, affiliation: "Emory University", completed: true }));
    expect(summarizeAffiliations(profiles.filter((row) => members.has(row.userId))).rows).toEqual([{ name: "Emory University", people: 2 }]);
  });
});

describe("reading the record", () => {
  it("reads every answer, a page at a time, with only who, what and when", async () => {
    const calls: { table?: string; select?: string } = {};
    const pages: Record<number, unknown[]> = {
      0: Array.from({ length: 1000 }, (_, n) => ({ user_id: `u${n}`, choice: "joined", at: day(1) })),
      1000: [{ user_id: "x", choice: "declined", at: day(2) }],
    };
    const builder: Record<string, unknown> = {};
    builder.select = (columns: string) => ((calls.select = columns), builder);
    builder.order = () => builder;
    builder.range = async (from: number) => ({ data: pages[from] ?? [], error: null });
    const answers = await loadStudyAnswers({ from: (table: string) => ((calls.table = table), builder) } as unknown as SupabaseClient);
    expect(answers).toHaveLength(1001);
    expect(answers[1000]).toEqual({ userId: "x", choice: "declined", at: day(2) });
    expect([calls.table, calls.select]).toEqual(["study_membership", "user_id, choice, at"]);
  });

  it("fails loudly when the record cannot be read", async () => {
    const builder: Record<string, unknown> = {};
    builder.select = () => builder;
    builder.order = () => builder;
    builder.range = async () => ({ data: null, error: { message: "no such table" } });
    await expect(loadStudyAnswers({ from: () => builder } as unknown as SupabaseClient)).rejects.toThrow("study_membership read failed: no such table");
  });
});

describe("the researcher page", () => {
  const page = readFileSync("app/admin/page.tsx", "utf8");

  it("counts every account unless asked for the study only, behind the researcher check", () => {
    expect(page).toContain('const studyOnly = (await searchParams).who === "study";');
    expect(page.indexOf("notFound()")).toBeLessThan(page.indexOf("loadStudyAnswers(admin)"));
    for (const piece of ['<Link href="/admin?who=study"', '<Link href="/admin"', "people in the study only", "every account"]) expect(page).toContain(piece);
    expect(page).toContain("The tables below count every account; only people in the study may be studied or quoted.");
    expect(page).toContain("The tables below count only people in the study, and only what they did while they were in it. The cost is the exception: it is of every account.");
  });

  it("in the study's view, counts what people did while in it and the answers of those in it now", () => {
    for (const piece of [
      "const events = periods ? duringStudy(allEvents, periods) : allEvents;",
      "const tutorialEvents = periods ? duringStudy(allTutorialEvents, periods) : allTutorialEvents;",
      "members ? allAffiliationRows.filter((row) => members.has(row.userId)) : allAffiliationRows",
      "weeklySuggestionUse(events, now, researchers)", "summarizeTutorial(tutorialEvents, researchers)",
    ]) expect(page).toContain(piece);
    // the cost stays every account's: it is read and summed as before
    expect(page).toContain("summarizeCost(costRows[0], costRows[1],");
    expect(page).not.toMatch(/duringStudy\(cost|members\.has\(cost/);
  });

  it("shows no table it cannot be sure of when who is in the study cannot be read", () => {
    expect(page).toContain("const unread = studyOnly && !periods;");
    expect(page).toContain("{unread ? null : <SuggestionUseTable rows={weeks} />}");
    expect(page).toContain("{unread ? null : <TutorialTable summary={summarizeTutorial(tutorialEvents, researchers)} />}");
    expect(page).toContain("const affiliationRows = unread ? null :");
    expect(page).toContain("Who is in the study could not be read just now, so the tables below are left empty.");
  });
});
