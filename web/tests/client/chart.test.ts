import { describe, expect, it } from "vitest";

import { ageLines, bandFor, bandPath, compact, linePath, nearestIndex, niceTicks, runViews, seriesFor, thinPoints } from "@/lib/client/chart";
import { CHART_VIEWS } from "@/lib/enums";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";
import { LOCALES } from "@/lib/i18n/locales";
import { englishOf, showsText } from "../helpers/i18n";

describe("chart math", () => {
  it("maps each view to the lines the series has", () => {
    const series = { day: [0, 1, 2], n_susceptible: [9, 8, 7], n_infectious: [1, 2, 3], n_infected: [1, 2, 3], n_recovered: [0, 0, 0], new_infections: [1, 1, 1], cum_infections: [1, 2, 3], cum_deaths: [0, 0, 1] };
    expect(seriesFor(en, "infected", series).map((l) => l.key)).toEqual(["n_infected"]);
    expect(seriesFor(en, "compartments", series).map((l) => l.key)).toEqual(["n_susceptible", "n_infectious", "n_recovered"]);
    expect(seriesFor(en, "compartments", { ...series, n_exposed: [0, 1, 0] }).map((l) => l.key)).toEqual(["n_susceptible", "n_exposed", "n_infectious", "n_recovered"]);
    expect(seriesFor(en, "infected", { day: [0], n_infectious: [1] })).toEqual([{ key: "n_infected", label: "Currently infected", color: "var(--color-accent)", values: [1] }]); // stored runs keep the old key
    expect(seriesFor(en, "incidence", series)[0]).toMatchObject({ key: "new_infections", label: "New infections per day", values: [1, 1, 1] });
    expect(seriesFor(en, "cumulative", series)[0].key).toBe("cum_infections");
    expect(seriesFor(en, "deaths", series)[0]).toMatchObject({ key: "cum_deaths", label: "Cumulative disease deaths" });
    expect(seriesFor(en, "deaths", { day: [0] })).toEqual([]);
  });

  it("thins long series evenly and always keeps the last point", () => {
    const days = Array.from({ length: 1000 }, (_, i) => i);
    const values = days.map((d) => d * 2);
    const points = thinPoints(days, values, 100);
    expect(points.length).toBeLessThanOrEqual(101);
    expect(points[0]).toEqual({ x: 0, y: 0 });
    expect(points.at(-1)).toEqual({ x: 999, y: 1998 });
    expect(thinPoints([0, 1, 2], [5, 6, 7], 100)).toEqual([{ x: 0, y: 5 }, { x: 1, y: 6 }, { x: 2, y: 7 }]);
  });

  it("picks round ticks, compacts numbers, and never divides by zero", () => {
    expect(niceTicks(950, 4)).toEqual([0, 250, 500, 750, 1000]);
    expect(niceTicks(365, 5)).toEqual([0, 100, 200, 300, 400]);
    expect(niceTicks(0, 4)).toEqual([0, 1]);
    expect(compact(999)).toBe("999");
    // under ten, with its decimals (manual testing, 2026-12-15: under one new infection a day read as 0)
    expect([0, 0.37, 0.4, 2.5, 2.456, 9.999, 10.4, -0.25].map(compact)).toEqual(["0", "0.37", "0.4", "2.5", "2.46", "10", "10", "-0.25"]);
    expect(compact(1234)).toBe("1.2k");
    expect(compact(20000)).toBe("20k");
    expect(compact(3_400_000)).toBe("3.4M");
    expect(linePath([{ x: 0, y: 0 }, { x: 10, y: 5 }], 100, 50, 10, 10)).toBe("M0 50 L100 25");
    expect(linePath([{ x: 0, y: 0 }], 100, 50, 0, 0)).toBe("M0 50");
    expect(linePath([], 100, 50, 10, 10)).toBe("");
  });

  it("finds the nearest day", () => {
    expect(nearestIndex([0, 4, 8, 12], 5)).toBe(1);
    expect(nearestIndex([0, 4, 8, 12], 7)).toBe(2);
    expect(nearestIndex([0, 4, 8, 12], 99)).toBe(3);
    expect(nearestIndex([], 3)).toBe(0);
  });
});

describe("the replicate band (round-1 spec 5)", () => {
  const series = { day: [0, 1], n_infected: [5, 6], n_infected_p10: [4, 5], n_infected_p90: [7, 9], new_infections: [1, 1], cum_deaths: [0, 1], cum_deaths_p10: [0, 0], cum_deaths_p90: [0, 2] };
  it("bandFor picks the view's band, none for compartments or without keys", () => {
    expect(bandFor("infected", series)).toEqual({ lower: [4, 5], upper: [7, 9], kind: "replicates" });
    expect(bandFor("deaths", series)).toEqual({ lower: [0, 0], upper: [0, 2], kind: "replicates" });
    expect(bandFor("compartments", series)).toBeNull();
    expect(bandFor("incidence", series)).toBeNull();                // series without band keys draws no band
  });
  it("bandPath runs along p90 and back along p10", () => {
    expect(bandPath([0, 1], [0, 0], [10, 10], 100, 50, 1, 10)).toBe("M0 0 L100 0 L100 50 L0 50 Z");
  });
});

describe("a run stored before the infected curve counted the exposed (review, 2026-12-07)", () => {
  it("draws its line and its band, which are stored under the infectious", () => {
    const stored = { day: [0, 1], n_infected: [5, 6], n_infectious: [5, 6], n_infectious_p10: [4, 5], n_infectious_p90: [7, 9] };
    expect(seriesFor(en, "infected", stored).map((l) => l.values)).toEqual([[5, 6]]);
    expect(bandFor("infected", stored)).toEqual({ lower: [4, 5], upper: [7, 9], kind: "replicates" });
    const now = { ...stored, n_infected: [8, 9], n_infected_p10: [6, 7], n_infected_p90: [9, 12] };
    expect(bandFor("infected", now)).toEqual({ lower: [6, 7], upper: [9, 12], kind: "replicates" });
  });
});

describe("the band of a compartmental run fitted to counts (2026-12-09)", () => {
  const fitted = { day: [0, 1], n_infected: [5, 6], n_infected_low95: [4, 5], n_infected_high95: [7, 9], new_infections: [1, 1], new_infections_low95: [0, 1], new_infections_high95: [2, 2], cum_infections: [1, 2] };
  it("bandFor reads the fit's 95% range where the run has no replicates", () => {
    expect(bandFor("infected", fitted)).toEqual({ lower: [4, 5], upper: [7, 9], kind: "fit" });
    expect(bandFor("incidence", fitted)).toEqual({ lower: [0, 1], upper: [2, 2], kind: "fit" });
    expect(bandFor("cumulative", fitted)).toBeNull();               // a view whose range the run does not carry
    expect(bandFor("compartments", fitted)).toBeNull();
    expect(bandFor("rt", fitted)).toBeNull();
  });
  it("a replicate band comes first: a run has one kind or the other", () => {
    expect(bandFor("infected", { ...fitted, n_infected_p10: [1, 1], n_infected_p90: [8, 8] })!.kind).toBe("replicates");
  });
});

describe("each view's lines in every language (multi-language stage 2)", () => {
  const DAYS = [0, 1, 2];
  const ones = DAYS.map(() => 1);
  /** Every series a run can carry: each view has its lines, the by-age and replicates views their own. */
  const FULL = Object.fromEntries([
    ["day", DAYS],
    ...["n_infected", "n_susceptible", "n_exposed", "n_infectious", "n_recovered", "new_infections", "cum_infections", "cum_deaths", "n_hospital", "n_icu", "rt"].map((key) => [key, ones]),
    ...[0, 1, 2].flatMap((k) => [[`new_infections_age${k}`, ones], [`n_infected_rep${k}`, ones]]),
  ]) as Record<string, number[]>;
  const GROUPS = ["0-17", "18-64", "65+"];
  const shape = (lines: { key: string; color: string; values: number[] }[]) => lines.map(({ key, color, values }) => ({ key, color, values }));

  it.each(LOCALES)("in %s, names each line from the catalogue by the series it draws, with the same lines and colours as English", (locale) => {
    const t = catalogueFor(locale);
    for (const view of CHART_VIEWS) {
      expect(shape(seriesFor(t, view, FULL, GROUPS)), view).toEqual(shape(seriesFor(en, view, FULL, GROUPS)));
      if (view === "age" || view === "replicates") continue;
      for (const line of seriesFor(t, view, FULL)) expect(line.label, `${view} ${line.key}`).toBe(t.charts.lines[line.key as keyof typeof t.charts.lines]);
    }
    // by age: a group by its ages, or by its place when the run did not name the groups
    expect(seriesFor(t, "age", FULL, GROUPS).map((line) => line.label)).toEqual(GROUPS.map((group) => t.charts.age(group)));
    expect(seriesFor(t, "age", FULL).map((line) => line.label)).toEqual([1, 2, 3].map((k) => t.charts.ageGroup(k)));
    // neighbours added together: their ages joined, or their places
    const nine = Object.fromEntries([["day", DAYS], ...Array.from({ length: 9 }, (_, k) => [`new_infections_age${k}`, ones])]) as Record<string, number[]>;
    expect(ageLines(t, nine, undefined, 5).map((line) => line.label)).toEqual([t.charts.ageGroups(1, 2), t.charts.ageGroups(3, 4), t.charts.ageGroups(5, 6), t.charts.ageGroups(7, 8), t.charts.ageGroup(9)]);
    expect(ageLines(t, nine, ["0-4", "5-9", "10-14", "15-19", "20-39", "40-59", "60-69", "70-79", "80+"], 5).map((line) => line.label)).toEqual(["0-9", "10-19", "20-59", "60-79", "80+"].map((ages) => t.charts.age(ages)));
    // each replicate by its place, then the run shown: the glossary's word for a replicate, never the run's
    expect(seriesFor(t, "replicates", FULL).map((line) => line.label)).toEqual([t.charts.replicate(1), t.charts.replicate(2), t.charts.replicate(3), t.charts.replicateShown]);
  });

  it.each(["es", "fr", "zh"] as const)("in %s, writes no English words of the area in a line's name or a view's", (locale) => {
    const t = catalogueFor(locale);
    const english = englishOf(locale, { charts: en.charts });
    const labels = [
      ...CHART_VIEWS.flatMap((view) => [...seriesFor(t, view, FULL, GROUPS), ...seriesFor(t, view, FULL)].map((line) => line.label)),
      ...runViews(t, FULL, { diagram: {} } as never, CHART_VIEWS),
    ];
    expect(labels.flatMap((label) => english.filter((words) => showsText(label, words)).map((words) => `${label}: ${words}`))).toEqual([]);
  });

  it.each(LOCALES)("in %s, names a run's views as its buttons do; the assistant's list stays English", (locale) => {
    const t = catalogueFor(locale);
    expect(runViews(t, FULL, { diagram: {} } as never, CHART_VIEWS)).toEqual([...CHART_VIEWS.map((view) => t.charts.views[view]), t.charts.modelDiagram]);
    expect(runViews(en, FULL, {}, CHART_VIEWS)).toEqual(["Currently infected", "Compartments", "Incidence", "Cumulative", "Disease deaths", "Hospital", "Rt", "By age", "Replicates"]);
  });
});
