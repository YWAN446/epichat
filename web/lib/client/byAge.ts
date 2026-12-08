/** A model split by age, as rows of a table (visualization round 2, 2026-12-08). Pure: the panel and the report share it. */
import type { ByAge } from "@/lib/sim/client";
import { commaInt } from "@/lib/sim/pyformat";

/** Each age group's share infected (or infections per person where people can be infected again) and its deaths. */
/** What the table's numbers are, for under it: `shownRun` for a run of several replicates, whose headline numbers are medians. */
export function byAgeNote(ages: ByAge, repeats: boolean, shownRun = false): string {
  const over = !repeats && ages.people.some((people, k) => people > 0 && ages.infections[k] > people);
  return `${shownRun ? "Of the one run shown, not the median of the runs. " : ""}The people are those in each group at the start of the run; the infections do not count the people seeded.${over ? " A share above 100%: people age or are born into a group during the run, so it had more infections than it had people at the start." : ""}`;
}

export function byAgeRows(ages: ByAge, repeats: boolean): { columns: string[]; rows: string[][] } {
  const rate = (k: number) => (ages.people[k] > 0 ? ages.infections[k] / ages.people[k] : null);
  const text = (k: number) => { const r = rate(k); return r === null ? "—" : repeats ? r.toFixed(2) : `${(r * 100).toFixed(1)}%`; };
  return {
    columns: ["Age", "People", "Infections", repeats ? "Infections per person" : "Attack rate", "Disease deaths"],
    rows: ages.groups.map((group, k) => [group, commaInt(Math.round(ages.people[k] ?? 0)), commaInt(Math.round(ages.infections[k] ?? 0)), text(k), commaInt(Math.round(ages.deaths[k] ?? 0))]),
  };
}
