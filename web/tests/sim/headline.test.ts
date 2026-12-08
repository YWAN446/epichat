import { describe, expect, it } from "vitest";
import type { SimStats } from "@/lib/sim/client";
import { headline, headlineStats, isUnfinished, replicateNote, runScale, summarizeReplicates } from "@/lib/sim/headline";

const one = (peak_day: number, peak_infections: number, total_infected: number, total_deaths: number): SimStats => ({ peak_day, peak_infections, total_infected, total_deaths, n_agents: 1000, sim_days: 365 });
const EACH = [one(10, 1000, 20_000, 2), one(20, 3000, 30_000, 4), one(33, 5000, 46_000, 9)];

describe("a run's headline numbers (owner's test 2026-12-04)", () => {
  it("summarises the replicates as mean, lowest and highest, the attack rate as a share of the population", () => {
    expect(summarizeReplicates(EACH, 100_000)).toEqual({
      n: 3,
      peak_day: { mean: 21, min: 10, max: 33 },
      peak_infections: { mean: 3000, min: 1000, max: 5000 },
      total_infected: { mean: 32_000, min: 20_000, max: 46_000 },
      total_deaths: { mean: 5, min: 2, max: 9 },
      attack_rate_pct: { mean: 32, min: 20, max: 46 },
    });
    expect(summarizeReplicates([EACH[0]], 100_000)).toBeNull();
    expect(summarizeReplicates(undefined, 100_000)).toBeNull();
  });

  it("shows a single run as it is, and a run with replicates by its means and ranges", () => {
    expect(headline(EACH[0], 20)).toEqual({
      replicates: null,
      cells: [{ label: "Peak day", value: "Day 10", range: null }, { label: "Peak infected", value: "1,000", range: null }, { label: "Attack rate", value: "20.0%", range: null }, { label: "Disease deaths", value: "2", range: null }],
    });
    const summary = summarizeReplicates(EACH, 100_000)!;
    const averaged = headline({ ...EACH[1], replicate_summary: summary }, 30);
    expect(averaged.replicates).toBe(3);
    expect(averaged.cells).toEqual([
      { label: "Peak day", value: "Day 21", range: "10 to 33" },
      { label: "Peak infected", value: "3,000", range: "1,000 to 5,000" },
      { label: "Attack rate", value: "32.0%", range: "20.0% to 46.0%" },
      { label: "Disease deaths", value: "5", range: "2 to 9" },
    ]);
    // a run stored before the summary was: from the replicates its payload keeps
    expect(headline(EACH[1], 30, { stats: EACH, population: 100_000 })).toEqual(averaged);
    expect(headline(EACH[1], 30, { stats: undefined, population: 100_000 }).replicates).toBeNull();
    // replicates that agree show no range
    expect(headline({ ...EACH[0], replicate_summary: summarizeReplicates([EACH[0], EACH[0]], 100_000)! }, 20).cells[0]).toEqual({ label: "Peak day", value: "Day 10", range: null });
    expect(replicateNote(3)).toBe("Mean of 3 replicates, with the lowest and highest. The chart draws the middle replicate.");
  });

  it("gives the assistant and the comparison the means in place of the drawn replicate's numbers", () => {
    const summary = summarizeReplicates(EACH, 100_000)!;
    expect(headlineStats({ ...EACH[1], replicate_summary: summary })).toMatchObject({ peak_day: 21, peak_infections: 3000, total_infected: 32_000, total_deaths: 5, n_agents: 1000 });
    expect(headlineStats(EACH[0])).toBe(EACH[0]);
  });
});

describe("what the tiles count (run audit, 2026-12-07)", () => {
  const stats = { peak_day: 10, peak_infections: 23600, total_infected: 300000, total_deaths: 23600, n_agents: 10000, sim_days: 365, solver: "abm" } as never;
  it("names infections per person where people can be infected again", () => {
    const cells = headline({ ...(stats as object), repeat_infections: true } as never, 349.6).cells;
    expect(cells[2]).toEqual({ label: "Infections per person", value: "3.50", range: null });
    expect(headline(stats, 58.6).cells[2]).toEqual({ label: "Attack rate", value: "58.6%", range: null });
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
    expect(told.peak_infections).toBe(4000);
    expect(told.peak_infectious).toBeUndefined();
  });
  it("writes people per agent with a decimal when small, and marks a count of zero", () => {
    const stats = { peak_day: 10, peak_infections: 900, total_infected: 3000, total_deaths: 0, n_agents: 10000, sim_days: 365, solver: "abm" } as never;
    expect(runScale("abm", 1.5)).toBe("1 agent = 1.5 people, so counts move in steps of 1.5.");
    expect(runScale("abm", 5900)).toBe("1 agent = 5,900 people, so counts move in steps of 5,900.");
    expect(runScale("ode", 5900)).toBe("");
    expect(runScale("abm", 1)).toBe("");
    expect(headline(stats, 30, undefined, 5900).cells[3]).toEqual({ label: "Disease deaths", value: "0", range: "in steps of 5,900" });
  });
});

describe("a run that ended before the epidemic did (run audit, 2026-12-07)", () => {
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
