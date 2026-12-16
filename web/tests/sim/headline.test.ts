import { describe, expect, it } from "vitest";
import type { SimStats } from "@/lib/sim/client";
import { bandRuns, headline, headlineStats, isUnfinished, posteriorBrackets, posteriorNote, replicateNote, runScale, summarizeReplicates } from "@/lib/sim/headline";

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
    expect(headline(EACH[0], 20)).toEqual({
      replicates: null,
      cells: [{ id: "peak_day", label: "Peak day", value: "Day 10", range: null }, { id: "peak_infected", label: "Peak infected", value: "1,000", range: null }, { id: "attack_rate", label: "Attack rate", value: "20.0%", range: null }, { id: "deaths", label: "Disease deaths", value: "2", range: null }],
    });
    const summary = summarizeReplicates(EACH, 100_000)!;
    const averaged = headline({ ...EACH[1], replicate_summary: summary }, 30);
    expect(averaged.replicates).toBe(3);
    expect(averaged.cells).toEqual([
      { id: "peak_day", label: "Peak day", value: "Day 20", range: "10 to 33" },
      { id: "peak_infected", label: "Peak infected", value: "3,000", range: "1,000 to 5,000" },
      { id: "attack_rate", label: "Attack rate", value: "30.0%", range: "20.0% to 46.0%" },
      { id: "deaths", label: "Disease deaths", value: "4", range: "2 to 9" },
    ]);
    // a run stored before the summary was: from the replicates its payload keeps
    expect(headline(EACH[1], 30, { stats: EACH, population: 100_000 })).toEqual(averaged);
    expect(headline(EACH[1], 30, { stats: undefined, population: 100_000 }).replicates).toBeNull();
    // replicates that agree show no range
    expect(headline({ ...EACH[0], replicate_summary: summarizeReplicates([EACH[0], EACH[0]], 100_000)! }, 20).cells[0]).toEqual({ id: "peak_day", label: "Peak day", value: "Day 10", range: null });
    expect(replicateNote(3)).toBe("Mean of 3 replicates, with the lowest and highest. The chart draws the middle replicate.");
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
    const cells = headline({ ...(stats as object), repeat_infections: true } as never, 349.6).cells;
    expect(cells[2]).toEqual({ id: "infections_per_person", label: "Infections per person", value: "3.50", range: null });
    expect(headline(stats, 58.6).cells[2]).toEqual({ id: "attack_rate", label: "Attack rate", value: "58.6%", range: null });
  });
  it("marks a count of under 20 agents on a run as agents", () => {
    const cells = headline(stats, 58.6, undefined, 5900).cells;
    expect(cells[1].range).toBe("in steps of 5,900");            // 4 agents
    expect(cells[3].range).toBe("in steps of 5,900");
    expect(headline({ ...(stats as object), peak_infections: 590000 } as never, 58.6, undefined, 5900).cells[1].range).toBeNull();     // 100 agents
    expect(headline({ ...(stats as object), solver: "ode" } as never, 58.6, undefined, 5900).cells[3].range).toBeNull();
    expect(headline(stats, 58.6, undefined, 1).cells[3].range).toBeNull();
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
    expect(runScale("abm", 1.5)).toBe("1 agent = 1.5 people, so counts move in steps of 1.5.");
    expect(runScale("abm", 5900)).toBe("1 agent = 5,900 people, so counts move in steps of 5,900.");
    expect(runScale("ode", 5900)).toBe("");
    expect(runScale("abm", 1)).toBe("");
    expect(headline(stats, 30, undefined, 5900).cells[3]).toEqual({ id: "deaths", label: "Disease deaths", value: "0", range: "in steps of 5,900" });
    // an unfinished run renames the tiles after the steps are added: the coarse tile is still found, and keeps its note
    expect(headline(stats, 30, undefined, 5900, "rising").cells[3]).toEqual({ id: "deaths", label: "Disease deaths so far", value: "0", range: "in steps of 5,900" });
  });
});

describe("a run that ended before the epidemic did (run audit, 2026-12-07)", () => {
  it("gives every tile an id, and marks the unfinished ones by id", () => {
    const stats = { peak_day: 365, peak_infections: 900, total_infected: 5000, total_deaths: 3, n_agents: 1000000, sim_days: 366, solver: "ode" } as never;
    const h = headline(stats, 0.5, undefined, 1, "tail");
    expect(h.cells.map((c) => c.id)).toEqual(["peak_day", "peak_infected", "attack_rate", "deaths"]);
    // after the peak, the peak tiles are final; the totals are "so far"
    expect(h.cells.map((c) => c.label)).toEqual(["Peak day", "Peak infected", "Attack rate so far", "Disease deaths so far"]);
  });

  it("labels the tiles as so far", () => {
    const stats = { peak_day: 365, peak_infections: 900, total_infected: 5000, total_deaths: 3, n_agents: 1000000, sim_days: 366, solver: "ode" } as never;
    expect(headline(stats, 0.5, undefined, 1, "rising").cells.map((c) => c.label)).toEqual(["Peak day so far", "Peak infected so far", "Attack rate so far", "Disease deaths so far"]);
    // after the peak only the totals are not final (review)
    expect(headline(stats, 0.5, undefined, 1, "tail").cells.map((c) => c.label)).toEqual(["Peak day", "Peak infected", "Attack rate so far", "Disease deaths so far"]);
    expect(headline(stats, 0.5, undefined, 1, false).cells.map((c) => c.label)).toEqual(["Peak day", "Peak infected", "Attack rate", "Disease deaths"]);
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
    const shown = headline({ ...all[0], replicate_summary: s }, 72);
    expect(shown.cells[2]).toEqual({ id: "attack_rate", label: "Attack rate", value: "73.0%", range: "72.0% to 74.0%" });
    expect(shown.note).toBe("2 of 5 replicates died out early. The numbers are the median of the 3 that took off, with the lowest and highest, and the chart draws the middle one of them.");
  });
  it("says so when every replicate died out, and keeps the old note for a stored summary", () => {
    const s = summarizeReplicates([died, died], 100_000)!;
    expect(s).toMatchObject({ n: 2, died_out: 2, total_infected: { median: 2 } });
    expect(replicateNote(s)).toBe("All 2 replicates died out early: the numbers are their median, with the lowest and highest.");
    expect(replicateNote(summarizeReplicates([took(1), took(2)], 100)!)).toBe("Median of 2 replicates, with the lowest and highest. The chart draws the middle replicate.");
    const stored = { n: 3, peak_day: { mean: 21, min: 10, max: 33 }, peak_infections: { mean: 3000, min: 1000, max: 5000 }, total_infected: { mean: 32_000, min: 20_000, max: 46_000 }, total_deaths: { mean: 5, min: 2, max: 9 }, attack_rate_pct: { mean: 32, min: 20, max: 46 } };
    expect(replicateNote(stored)).toBe("Mean of 3 replicates, with the lowest and highest. The chart draws the middle replicate.");
    expect(headline({ ...took(1), replicate_summary: stored }, 30).cells[0].value).toBe("Day 21");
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
    expect(replicateNote(summarizeReplicates([took, died, died], 100_000)!)).toBe("2 of 3 replicates died out early. The numbers and the chart are of the one that took off.");
  });
});

describe("a compartmental run fitted to counts shows the ranges of its fit (2026-12-09)", () => {
  const posterior = { n: 100, level: 95, of: ["r0"], peak_day: [68, 73] as [number, number], peak_infections: [31_267, 35_245] as [number, number], total_infected: [142_873, 148_827] as [number, number], total_deaths: [0, 0] as [number, number] };
  const stats: SimStats = { peak_day: 71, peak_infections: 33_066, total_infected: 145_647, total_deaths: 0, n_agents: 200_000, sim_days: 366, solver: "ode", posterior };
  it("puts each range under its number, the attack rate on the run's own denominator, and says what the ranges are", () => {
    const h = headline(stats, 72.8);
    expect(h.replicates).toBeNull();
    expect(h.cells).toEqual([
      { id: "peak_day", label: "Peak day", value: "Day 71", range: "68 to 73" },
      { id: "peak_infected", label: "Peak infected", value: "33,066", range: "31,267 to 35,245" },
      { id: "attack_rate", label: "Attack rate", value: "72.8%", range: "71.4% to 74.4%" },
      { id: "deaths", label: "Disease deaths", value: "0", range: null },                 // both ends the same: no range to show
    ]);
    expect(h.note).toBe("The ranges and the chart's band hold 95% of 100 runs at values of R0 the fit allows. Every other value is held fixed, so the real uncertainty is wider.");
    expect(posteriorNote({ ...posterior, of: ["r0", "seed"] })).toContain("values of R0 and the initial infections the fit allows");
    // (review) an unsettled sampler and a start day found by the search are said with the ranges
    expect(posteriorNote({ ...posterior, approximate: true, held: ["start_day"] })).toBe(
      "The ranges and the chart's band hold 95% of 100 runs at values of R0 the fit allows (approximate: the fit's sampler had not settled). Every other value is held fixed, the fitted start day too, so the real uncertainty is wider.");
    expect(posteriorBrackets(posterior)).toBe("the brackets and the shaded band hold 95% of 100 runs at values of R0 the fit to the counts allows, every other value held fixed, so the real uncertainty is wider");
  });
  it("takes the attack rate of each end over the people of the run when they are given, not from the rounded attack rate (review)", () => {
    // 2,980 infected of 2,000,000 is 0.149%, shown as 0.1%; a high end of 5,100 is 0.255%, which the rounded ratio would show as 0.2%
    const small: SimStats = { ...stats, total_infected: 2_980, posterior: { ...posterior, total_infected: [2_000, 5_100] } };
    expect(headline(small, 0.1, { population: 2_000_000 }).cells[2]).toEqual({ id: "attack_rate", label: "Attack rate", value: "0.1%", range: "0.1% to 0.3%" });
    expect(headline(small, 0.1).cells[2].range).toBe("0.1% to 0.2%");                    // without the people: the ratio, with its rounding
    expect(headline(stats, 72.8, { population: 200_000 }).cells[2].range).toBe("71.4% to 74.4%");
  });
  it("gives infections per person a range where people can be infected again, and none to a run without a fit's ranges", () => {
    expect(headline({ ...stats, repeat_infections: true }, 72.8).cells[2]).toEqual({ id: "infections_per_person", label: "Infections per person", value: "0.73", range: "0.71 to 0.74" });
    const plain = headline({ ...stats, posterior: undefined }, 72.8);
    expect(plain.note).toBeUndefined();
    expect(plain.cells.every((cell) => cell.range === null)).toBe(true);
  });
});
