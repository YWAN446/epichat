/** A model split by age, as rows of a table (visualization round 2, 2026-12-08). Pure: the panel and the report share it. */
import type { Catalogue } from "@/lib/i18n/catalogue/en";
import type { ByAge } from "@/lib/sim/client";
import { commaInt } from "@/lib/sim/pyformat";

/** Each age group's share infected (or infections per person where people can be infected again) and its deaths. */
/** What the table's numbers are, for under it: `shownRun` for a run of several replicates, whose headline numbers are medians. */
export function byAgeNote(t: Catalogue, ages: ByAge, repeats: boolean, shownRun = false): string {
  const n = t.charts.byAge.note;
  const over = !repeats && ages.people.some((people, k) => people > 0 && ages.infections[k] > people);
  const note = over ? n.overHundred(n.people) : n.people;
  return shownRun ? n.ofShownReplicate(note) : note;
}

/** The table's columns, each with an id to key it by and its heading, and its rows of text. */
export function byAgeRows(t: Catalogue, ages: ByAge, repeats: boolean): { columns: { id: string; label: string }[]; rows: string[][] } {
  const c = t.charts.byAge.columns;
  const rate = (k: number) => (ages.people[k] > 0 ? ages.infections[k] / ages.people[k] : null);
  const text = (k: number) => { const r = rate(k); return r === null ? "—" : repeats ? r.toFixed(2) : t.charts.byAge.share((r * 100).toFixed(1)); };
  return {
    columns: [{ id: "age", label: c.age }, { id: "people", label: c.people }, { id: "infections", label: c.infections }, { id: "rate", label: repeats ? c.perPerson : c.attackRate }, { id: "deaths", label: c.deaths }],
    rows: ages.groups.map((group, k) => [group, commaInt(Math.round(ages.people[k] ?? 0)), commaInt(Math.round(ages.infections[k] ?? 0)), text(k), commaInt(Math.round(ages.deaths[k] ?? 0))]),
  };
}
