import { describe, expect, it } from "vitest";
import type { SimStats } from "@/lib/sim/client";
import { bandRuns, headline, headlineStats, isUnfinished, posteriorBrackets, posteriorNote, replicateNote, runScale, summarizeReplicates } from "@/lib/sim/headline";
import { en } from "@/lib/i18n/catalogue/en";
import { catalogueFor } from "@/lib/i18n/catalogue";

const one = (peak_day: number, peak_infections: number, total_infected: number, total_deaths: number): SimStats => ({ peak_day, peak_infections, total_infected, total_deaths, n_agents: 1000, sim_days: 365 });
const EACH = [one(10, 1000, 20_000, 2), one(20, 3000, 30_000, 4), one(33, 5000, 46_000, 9)];

describe("a run's headline numbers (owner's test 2026-12-04)", () => {
  it("summarises the replicates as mean, lowest and highest, the attack rate as a share of the population", () => {
    expect(summarizeReplicates(EACH, 100_000)).toEqual({
      n: 3,
      died_out: 0,
      peak_day: { mean: 21, median: 20, min: 10, max: 33 },
      peak_infections: { mean: 3000, median: 3000, min: 1000, max: 5000 },
      total_infected: { mean: 32_000, median: 30_000, min: 20_000, max: 46_000 },
      total_deaths: { mean: 5, median: 4, min: 2, max: 9 },
      attack_rate_pct: { mean: 32, median: 30, min: 20, max: 46 },
    });
    expect(summarizeReplicates([EACH[0]], 100_000)).toBeNull();
    expect(summarizeReplicates(undefined, 100_000)).toBeNull();
  });

  it("shows a single run as it is, and a run with replicates by its means and ranges", () => {
    expect(headline(en, EACH[0], 20)).toEqual({
      replicates: null,
      cells: [{ id: "peak_day", label: "Peak day", value: "Day 10", range: null }, { id: "peak_infected", label: "Peak infected", value: "1,000", range: null }, { id: "attack_rate", label: "Attack rate", value: "20.0%", range: null }, { id: "deaths", label: "Disease deaths", value: "2", range: null }],
    });
    const summary = summarizeReplicates(EACH, 100_000)!;
    const averaged = headline(en, { ...EACH[1], replicate_summary: summary }, 30);
    expect(averaged.replicates).toBe(3);
    expect(averaged.cells).toEqual([
      { id: "peak_day", label: "Peak day", value: "Day 20", range: "10 to 33" },
      { id: "peak_infected", label: "Peak infected", value: "3,000", range: "1,000 to 5,000" },
      { id: "attack_rate", label: "Attack rate", value: "30.0%", range: "20.0% to 46.0%" },
      { id: "deaths", label: "Disease deaths", value: "4", range: "2 to 9" },
    ]);
    // a run stored before the summary was: from the replicates its payload keeps
    expect(headline(en, EACH[1], 30, { stats: EACH, population: 100_000 })).toEqual(averaged);
    expect(headline(en, EACH[1], 30, { stats: undefined, population: 100_000 }).replicates).toBeNull();
    // replicates that agree show no range
    expect(headline(en, { ...EACH[0], replicate_summary: summarizeReplicates([EACH[0], EACH[0]], 100_000)! }, 20).cells[0]).toEqual({ id: "peak_day", label: "Peak day", value: "Day 10", range: null });
    expect(replicateNote(en, 3)).toBe("Mean of 3 replicates, with the lowest and highest. The chart draws the middle replicate.");
  });

  it("gives the assistant and the comparison the means in place of the drawn replicate's numbers", () => {
    const summary = summarizeReplicates(EACH, 100_000)!;
    expect(headlineStats({ ...EACH[1], replicate_summary: summary })).toMatchObject({ peak_day: 20, peak_infections: 3000, total_infected: 30_000, total_deaths: 4, n_agents: 1000 });
    expect(headlineStats(EACH[0])).toBe(EACH[0]);
  });
});

describe("what the tiles count (run audit, 2026-12-07)", () => {
  const stats = { peak_day: 10, peak_infections: 23600, total_infected: 300000, total_deaths: 23600, n_agents: 10000, sim_days: 365, solver: "abm" } as never;
  it("names infections per person where people can be infected again", () => {
    const cells = headline(en, { ...(stats as object), repeat_infections: true } as never, 349.6).cells;
    expect(cells[2]).toEqual({ id: "infections_per_person", label: "Infections per person", value: "3.50", range: null });
    expect(headline(en, stats, 58.6).cells[2]).toEqual({ id: "attack_rate", label: "Attack rate", value: "58.6%", range: null });
  });
  it("marks a count of under 20 agents on a run as agents", () => {
    const cells = headline(en, stats, 58.6, undefined, 5900).cells;
    expect(cells[1].range).toBe("in steps of 5,900");            // 4 agents
    expect(cells[3].range).toBe("in steps of 5,900");
    expect(headline(en, { ...(stats as object), peak_infections: 590000 } as never, 58.6, undefined, 5900).cells[1].range).toBeNull();     // 100 agents
    expect(headline(en, { ...(stats as object), solver: "ode" } as never, 58.6, undefined, 5900).cells[3].range).toBeNull();
    expect(headline(en, stats, 58.6, undefined, 1).cells[3].range).toBeNull();
  });
});

describe("review of the results labels (2026-12-07)", () => {
  it("does not send the shown replicate's infectious peak beside the means", () => {
    const one = (peak: number) => ({ peak_day: 10, peak_infections: peak, peak_infectious: peak, total_infected: 100, total_deaths: 0, n_agents: 1000, sim_days: 50 }) as never;
    const stats = { ...(one(5000) as object), replicate_summary: summarizeReplicates([one(1000), one(5000), one(6000)], 10000)! } as never;
    const told = headlineStats(stats);
    expect(told.peak_infections).toBe(5000);          // the median
    expect(told.peak_infectious).toBeUndefined();
  });
  it("writes people per agent with a decimal when small, and marks a count of zero", () => {
    const stats = { peak_day: 10, peak_infections: 900, total_infected: 3000, total_deaths: 0, n_agents: 10000, sim_days: 365, solver: "abm" } as never;
    expect(runScale(en, "abm", 1.5)).toBe("1 agent = 1.5 people, so counts move in steps of 1.5.");
    expect(runScale(en, "abm", 5900)).toBe("1 agent = 5,900 people, so counts move in steps of 5,900.");
    expect(runScale(en, "ode", 5900)).toBe("");
    expect(runScale(en, "abm", 1)).toBe("");
    expect(headline(en, stats, 30, undefined, 5900).cells[3]).toEqual({ id: "deaths", label: "Disease deaths", value: "0", range: "in steps of 5,900" });
    // an unfinished run renames the tiles after the steps are added: the coarse tile is still found, and keeps its note
    expect(headline(en, stats, 30, undefined, 5900, "rising").cells[3]).toEqual({ id: "deaths", label: "Disease deaths so far", value: "0", range: "in steps of 5,900" });
  });
});

describe("a run that ended before the epidemic did (run audit, 2026-12-07)", () => {
  it("gives every tile an id, and marks the unfinished ones by id", () => {
    const stats = { peak_day: 365, peak_infections: 900, total_infected: 5000, total_deaths: 3, n_agents: 1000000, sim_days: 366, solver: "ode" } as never;
    const h = headline(en, stats, 0.5, undefined, 1, "tail");
    expect(h.cells.map((c) => c.id)).toEqual(["peak_day", "peak_infected", "attack_rate", "deaths"]);
    // after the peak, the peak tiles are final; the totals are "so far"
    expect(h.cells.map((c) => c.label)).toEqual(["Peak day", "Peak infected", "Attack rate so far", "Disease deaths so far"]);
  });

  it("labels the tiles as so far", () => {
    const stats = { peak_day: 365, peak_infections: 900, total_infected: 5000, total_deaths: 3, n_agents: 1000000, sim_days: 366, solver: "ode" } as never;
    expect(headline(en, stats, 0.5, undefined, 1, "rising").cells.map((c) => c.label)).toEqual(["Peak day so far", "Peak infected so far", "Attack rate so far", "Disease deaths so far"]);
    // after the peak only the totals are not final (review)
    expect(headline(en, stats, 0.5, undefined, 1, "tail").cells.map((c) => c.label)).toEqual(["Peak day", "Peak infected", "Attack rate so far", "Disease deaths so far"]);
    expect(headline(en, stats, 0.5, undefined, 1, false).cells.map((c) => c.label)).toEqual(["Peak day", "Peak infected", "Attack rate", "Disease deaths"]);
    expect(isUnfinished([{ id: "what_if" }, { id: "unfinished", evidence: { still_rising: false } }])).toBe("tail");
    expect(isUnfinished([{ id: "unfinished", evidence: { still_rising: true } }])).toBe("rising");
    expect(isUnfinished([{ id: "what_if" }])).toBe(false);
    expect(isUnfinished(undefined)).toBe(false);
  });
});

describe("replicates that died out (run audit, 2026-12-07)", () => {
  const took = (total: number): SimStats => ({ peak_day: 70, peak_infections: 14_000, total_infected: total, total_deaths: 0, n_agents: 1000, sim_days: 365 });
  const died: SimStats = { peak_day: 6, peak_infections: 1, total_infected: 2, total_deaths: 0, n_agents: 1000, sim_days: 365, died_out: true };
  const all = [took(72_000), took(73_000), took(74_000), died, died];
  it("summarises the replicates that took off and counts the others", () => {
    const s = summarizeReplicates(all, 100_000)!;
    expect(s).toMatchObject({ n: 5, died_out: 2, attack_rate_pct: { median: 73, min: 72, max: 74 }, peak_day: { median: 70, min: 70, max: 70 } });
    const shown = headline(en, { ...all[0], replicate_summary: s }, 72);
    expect(shown.cells[2]).toEqual({ id: "attack_rate", label: "Attack rate", value: "73.0%", range: "72.0% to 74.0%" });
    expect(shown.note).toBe("2 of 5 replicates died out early. The numbers are the median of the 3 that took off, with the lowest and highest, and the chart draws the middle one of them.");
  });
  it("says so when every replicate died out, and keeps the old note for a stored summary", () => {
    const s = summarizeReplicates([died, died], 100_000)!;
    expect(s).toMatchObject({ n: 2, died_out: 2, total_infected: { median: 2 } });
    expect(replicateNote(en, s)).toBe("All 2 replicates died out early: the numbers are their median, with the lowest and highest.");
    expect(replicateNote(en, summarizeReplicates([took(1), took(2)], 100)!)).toBe("Median of 2 replicates, with the lowest and highest. The chart draws the middle replicate.");
    const stored = { n: 3, peak_day: { mean: 21, min: 10, max: 33 }, peak_infections: { mean: 3000, min: 1000, max: 5000 }, total_infected: { mean: 32_000, min: 20_000, max: 46_000 }, total_deaths: { mean: 5, min: 2, max: 9 }, attack_rate_pct: { mean: 32, min: 20, max: 46 } };
    expect(replicateNote(en, stored)).toBe("Mean of 3 replicates, with the lowest and highest. The chart draws the middle replicate.");
    expect(headline(en, { ...took(1), replicate_summary: stored }, 30).cells[0].value).toBe("Day 21");
  });
});

describe("review of the replicate summary (2026-12-07)", () => {
  const took: SimStats = { peak_day: 70, peak_infections: 14_000, total_infected: 73_000, total_deaths: 0, n_agents: 1000, sim_days: 365 };
  const died: SimStats = { ...took, total_infected: 2, died_out: true };
  it("counts the runs a band is over, and words a single take-off plainly", () => {
    expect(bandRuns({ n: 4, stats: [took, took, died, died] })).toBe(2);
    expect(bandRuns({ n: 2, stats: [died, died] })).toBe(2);
    expect(bandRuns({ n: 3, stats: [took, took, took] })).toBe(3);
    expect(bandRuns(undefined)).toBeUndefined();
    expect(replicateNote(en, summarizeReplicates([took, died, died], 100_000)!)).toBe("2 of 3 replicates died out early. The numbers and the chart are of the one that took off.");
  });
});

describe("a compartmental run fitted to counts shows the ranges of its fit (2026-12-09)", () => {
  const posterior = { n: 100, level: 95, of: ["r0"], peak_day: [68, 73] as [number, number], peak_infections: [31_267, 35_245] as [number, number], total_infected: [142_873, 148_827] as [number, number], total_deaths: [0, 0] as [number, number] };
  const stats: SimStats = { peak_day: 71, peak_infections: 33_066, total_infected: 145_647, total_deaths: 0, n_agents: 200_000, sim_days: 366, solver: "ode", posterior };
  it("puts each range under its number, the attack rate on the run's own denominator, and says what the ranges are", () => {
    const h = headline(en, stats, 72.8);
    expect(h.replicates).toBeNull();
    expect(h.cells).toEqual([
      { id: "peak_day", label: "Peak day", value: "Day 71", range: "68 to 73" },
      { id: "peak_infected", label: "Peak infected", value: "33,066", range: "31,267 to 35,245" },
      { id: "attack_rate", label: "Attack rate", value: "72.8%", range: "71.4% to 74.4%" },
      { id: "deaths", label: "Disease deaths", value: "0", range: null },                 // both ends the same: no range to show
    ]);
    expect(h.note).toBe("The ranges and the chart's band hold 95% of 100 runs at values of R0 the fit allows. Every other value is held fixed, so the real uncertainty is wider.");
    expect(posteriorNote(en, { ...posterior, of: ["r0", "seed"] })).toContain("values of R0 and the initial infections the fit allows");
    // (review) an unsettled sampler and a start day found by the search are said with the ranges
    expect(posteriorNote(en, { ...posterior, approximate: true, held: ["start_day"] })).toBe(
      "The ranges and the chart's band hold 95% of 100 runs at values of R0 the fit allows (approximate: the fit's sampler had not settled). Every other value is held fixed, the fitted start day too, so the real uncertainty is wider.");
    expect(posteriorBrackets(en, posterior)).toBe("the brackets and the shaded band hold 95% of 100 runs at values of R0 the fit to the counts allows, every other value held fixed, so the real uncertainty is wider");
  });
  it("takes the attack rate of each end over the people of the run when they are given, not from the rounded attack rate (review)", () => {
    // 2,980 infected of 2,000,000 is 0.149%, shown as 0.1%; a high end of 5,100 is 0.255%, which the rounded ratio would show as 0.2%
    const small: SimStats = { ...stats, total_infected: 2_980, posterior: { ...posterior, total_infected: [2_000, 5_100] } };
    expect(headline(en, small, 0.1, { population: 2_000_000 }).cells[2]).toEqual({ id: "attack_rate", label: "Attack rate", value: "0.1%", range: "0.1% to 0.3%" });
    expect(headline(en, small, 0.1).cells[2].range).toBe("0.1% to 0.2%");                    // without the people: the ratio, with its rounding
    expect(headline(en, stats, 72.8, { population: 200_000 }).cells[2].range).toBe("71.4% to 74.4%");
  });
  it("gives infections per person a range where people can be infected again, and none to a run without a fit's ranges", () => {
    expect(headline(en, { ...stats, repeat_infections: true }, 72.8).cells[2]).toEqual({ id: "infections_per_person", label: "Infections per person", value: "0.73", range: "0.71 to 0.74" });
    const plain = headline(en, { ...stats, posterior: undefined }, 72.8);
    expect(plain.note).toBeUndefined();
    expect(plain.cells.every((cell) => cell.range === null)).toBe(true);
  });
});

/** The tiles and their notes in the page's language (multi-language stage 2). */
describe("a run's numbers in every language", () => {
  const OTHERS = ["es", "fr", "zh"] as const;
  const LANGUAGES = ["en", ...OTHERS] as const;
  const took = (total: number): SimStats => ({ peak_day: 70, peak_infections: 14_000, total_infected: total, total_deaths: 0, n_agents: 1000, sim_days: 365 });
  const died: SimStats = { peak_day: 6, peak_infections: 1, total_infected: 2, total_deaths: 0, n_agents: 1000, sim_days: 365, died_out: true };
  const summary = (all: SimStats[]) => summarizeReplicates(all, 100_000)!;
  const posterior = { n: 100, level: 95, of: ["r0"], peak_day: [68, 73] as [number, number], peak_infections: [31_267, 35_245] as [number, number], total_infected: [142_873, 148_827] as [number, number], total_deaths: [0, 0] as [number, number] };
  const fitted: SimStats = { peak_day: 71, peak_infections: 33_066, total_infected: 145_647, total_deaths: 0, n_agents: 200_000, sim_days: 366, solver: "ode", posterior };

  it.each(LANGUAGES)("in %s, says how many replicates died out: none, some, all but one and all", (locale) => {
    const t = catalogueFor(locale);
    const r = t.results.replicates;
    expect(replicateNote(t, summary([took(72_000), took(73_000), took(74_000)]))).toBe(r.median(3));
    expect(replicateNote(t, summary([took(72_000), took(73_000), took(74_000), died, died]))).toBe(r.someDiedOut(2, 5, 3));
    expect(replicateNote(t, summary([took(72_000), died, died]))).toBe(r.oneTookOff(2, 3));
    expect(replicateNote(t, summary([took(72_000), died]))).toBe(r.oneTookOff(1, 2));
    expect(replicateNote(t, summary([died, died]))).toBe(r.allDiedOut(2));
    expect(replicateNote(t, 3)).toBe(r.mean(3));
    expect(headline(t, { ...took(73_000), replicate_summary: summary([took(72_000), took(73_000), took(74_000), died, died]) }, 73).note).toBe(r.someDiedOut(2, 5, 3));
  });

  it("writes the replicates' notes in the words of each language", () => {
    const some = summary([took(72_000), took(73_000), took(74_000), died, died]);
    expect(replicateNote(catalogueFor("es"), some)).toBe("2 de 5 réplicas se extinguieron pronto. Las cifras son la mediana de las 3 que despegaron, con el valor más bajo y el más alto, y el gráfico muestra la central de ellas.");
    expect(replicateNote(catalogueFor("es"), summary([took(72_000), died]))).toBe("1 de 2 réplicas se extinguió pronto. Las cifras y el gráfico son de la única que despegó.");
    expect(replicateNote(catalogueFor("fr"), summary([took(72_000), died]))).toBe("1 répétition sur 2 s'est éteinte tôt. Les chiffres et le graphique sont ceux de la seule qui a pris de l'ampleur.");
    expect(replicateNote(catalogueFor("fr"), some)).toContain("2 répétitions sur 5 se sont éteintes tôt.");
    expect(replicateNote(catalogueFor("zh"), some)).toBe("5 次重复中有 2 次过早消亡。数字是暴发起来的 3 次重复的中位数，并附最低值和最高值；图中绘制的是其中居中的那次。");
  });

  it.each(LANGUAGES)("in %s, labels the tiles of an unfinished run as so far: all of them while rising, the totals in its tail", (locale) => {
    const t = catalogueFor(locale);
    const tiles = t.results.tiles;
    const stats = { peak_day: 365, peak_infections: 900, total_infected: 5000, total_deaths: 3, n_agents: 1_000_000, sim_days: 366, solver: "ode", peak_hospital: 40, peak_hospital_day: 300, peak_icu: 9, peak_icu_day: 310 } as never;
    expect(headline(t, stats, 0.5, undefined, 1, "rising").cells.map((c) => c.label)).toEqual([tiles.peak_day.soFar, tiles.peak_infected.soFar, tiles.attack_rate.soFar, tiles.deaths.soFar, tiles.peak_hospital.label, tiles.peak_icu.label]);
    expect(headline(t, stats, 0.5, undefined, 1, "tail").cells.map((c) => c.label)).toEqual([tiles.peak_day.label, tiles.peak_infected.label, tiles.attack_rate.soFar, tiles.deaths.soFar, tiles.peak_hospital.label, tiles.peak_icu.label]);
    expect(headline(t, { ...(stats as object), repeat_infections: true } as never, 349.6, undefined, 1, "tail").cells[2]).toEqual({ id: "infections_per_person", label: tiles.infections_per_person.soFar, value: "3.50", range: null });
    // the peaks in hospital and in intensive care are the run's own, with their day
    expect(headline(t, stats, 0.5).cells.slice(4).map((c) => c.range)).toEqual([t.results.onDay(300), t.results.onDay(310)]);
  });

  it("names the tiles in the words of each language", () => {
    const stats = { peak_day: 365, peak_infections: 900, total_infected: 5000, total_deaths: 3, n_agents: 1_000_000, sim_days: 366, solver: "ode" } as never;
    expect(headline(catalogueFor("es"), stats, 0.5, undefined, 1, "rising").cells.map((c) => c.label)).toEqual(["Día del pico hasta ahora", "Pico de infectados hasta ahora", "Tasa de ataque hasta ahora", "Defunciones hasta ahora"]);
    expect(headline(catalogueFor("fr"), stats, 0.5, undefined, 1, "tail").cells.map((c) => c.label)).toEqual(["Jour du pic", "Pic d'infectés", "Taux d'attaque jusqu'ici", "Décès jusqu'ici"]);
    expect(headline(catalogueFor("zh"), stats, 0.5).cells.map((c) => c.label)).toEqual(["高峰日", "高峰感染人数", "罹患率", "因病死亡"]);
  });

  it.each(LANGUAGES)("in %s, writes the tiles' values and ranges, and the steps of a run as agents", (locale) => {
    const t = catalogueFor(locale);
    const h = headline(t, fitted, 72.8);
    expect(h.cells.map(({ value, range }) => [value, range])).toEqual([
      [t.charts.day(71), t.results.range("68", "73")],
      ["33,066", t.results.range("31,267", "35,245")],
      [t.charts.byAge.share("72.8"), t.results.range(t.charts.byAge.share("71.4"), t.charts.byAge.share("74.4"))],
      ["0", null],
    ]);
    const agents = { peak_day: 10, peak_infections: 23_600, total_infected: 300_000, total_deaths: 23_600, n_agents: 10_000, sim_days: 365, solver: "abm" } as never;
    expect(headline(t, agents, 58.6, undefined, 5900).cells[1].range).toBe(t.results.steps(5900));
    expect(runScale(t, "abm", 5900)).toBe(t.results.scale(5900));
    expect(runScale(t, "abm", 1.53)).toBe(t.results.scale(1.5));
    expect(runScale(t, "abm", 12.4)).toBe(t.results.scale(12));
    expect(runScale(t, "ode", 5900)).toBe("");
  });

  it("writes the numbers one way in every language, and each language's own words around them", () => {
    const es = headline(catalogueFor("es"), fitted, 72.8);
    expect(es.cells[0]).toMatchObject({ value: "Día 71", range: "68 a 73" });
    expect(es.cells[2]).toMatchObject({ value: "72.8\u00A0%", range: "71.4\u00A0% a 74.4\u00A0%" });
    expect(headline(catalogueFor("zh"), fitted, 72.8).cells[2]).toMatchObject({ value: "72.8%", range: "71.4% 至 74.4%" });
    expect(runScale(catalogueFor("fr"), "abm", 5900)).toBe("1 agent = 5,900 personnes, donc les nombres varient par pas de 5,900.");
    expect(runScale(catalogueFor("zh"), "abm", 1.5)).toBe("1 个模拟个体 = 1.5 人，因此数字以 1.5 为步长变化。");
  });

  it.each(LANGUAGES)("in %s, says what a fit's band holds for each combination of the values fitted and held", (locale) => {
    const t = catalogueFor(locale);
    const p = t.results.posterior;
    for (const of of [["r0"], ["r0", "seed"]]) {
      const ofWords = of.includes("seed") ? p.of.r0AndSeed : p.of.r0;
      for (const approximate of [false, true]) {
        for (const [held, heldWords] of [[undefined, null], [["start_day"], p.held.start_day], [["death_delay"], p.held.death_delay], [["start_day", "death_delay"], p.held.both]] as const) {
          const band = { ...posterior, n: 200, of, approximate, ...(held ? { held: [...held] } : {}) };
          const [note, brackets] = heldWords === null
            ? approximate ? [p.note.approximate(95, 200, ofWords), p.brackets.approximate(95, 200, ofWords)] : [p.note.plain(95, 200, ofWords), p.brackets.plain(95, 200, ofWords)]
            : approximate ? [p.note.approximateHeld(95, 200, ofWords, heldWords), p.brackets.approximateHeld(95, 200, ofWords, heldWords)] : [p.note.held(95, 200, ofWords, heldWords), p.brackets.held(95, 200, ofWords, heldWords)];
          expect(posteriorNote(t, band), JSON.stringify(band)).toBe(note);
          expect(posteriorBrackets(t, band), JSON.stringify(band)).toBe(brackets);
          expect(headline(t, { ...fitted, posterior: band }, 72.8).note).toBe(note);
        }
      }
    }
  });

  it("counts a fit's band in simulations, not replicates, in the words of each language", () => {
    const band = { ...posterior, of: ["r0", "seed"], held: ["start_day"] };
    expect(posteriorNote(catalogueFor("es"), band)).toBe("Los rangos y la banda del gráfico contienen el 95\u00A0% de 100 simulaciones con valores de R₀ y de las infecciones iniciales que el ajuste admite. Todos los demás valores se mantienen fijos, también el día ajustado en que empiezan los recuentos, así que la incertidumbre real es mayor.");
    expect(posteriorNote(catalogueFor("fr"), band)).toContain("95\u00A0% de 100 simulations à des valeurs de R₀ et des infections initiales");
    expect(posteriorNote(catalogueFor("zh"), band)).toBe("各范围和图中的带状区域涵盖 100 次模拟中的 95%，这些模拟采用拟合所允许的 R₀ 和初始感染的值。其他各值均保持不变（包括拟合得到的计数起始日），因此实际的不确定性更大。");
  });
});
