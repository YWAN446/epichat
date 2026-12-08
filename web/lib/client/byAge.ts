/** A model split by age, as rows of a table (visualization round 2, 2026-12-08). Pure: the panel and the report share it. */
import type { ByAge } from "@/lib/sim/client";
import { commaInt } from "@/lib/sim/pyformat";

/** Each age group's share infected (or infections per person where people can be infected again) and its deaths. */
export function byAgeRows(ages: ByAge, repeats: boolean): { columns: string[]; rows: string[][] } {
  const rate = (k: number) => (ages.people[k] > 0 ? ages.infections[k] / ages.people[k] : null);
  const text = (k: number) => { const r = rate(k); return r === null ? "—" : repeats ? r.toFixed(2) : `${(Math.min(r, 1) * 100).toFixed(1)}%`; };
  return {
    columns: ["Age", "People", "Infections", repeats ? "Infections per person" : "Attack rate", "Disease deaths"],
    rows: ages.groups.map((group, k) => [group, commaInt(Math.round(ages.people[k] ?? 0)), commaInt(Math.round(ages.infections[k] ?? 0)), text(k), commaInt(Math.round(ages.deaths[k] ?? 0))]),
  };
}
