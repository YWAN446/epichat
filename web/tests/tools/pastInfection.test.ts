import { describe, expect, it } from "vitest";
import { immuneAtStart } from "@/lib/sim/params";
import { configureSimulation } from "@/lib/tools/configureSimulation";
import { lookupDisease } from "@/lib/tools/lookupDisease";
import { chosenSources } from "@/lib/tools/sources";
import { deriveStage } from "@/lib/chat/stages";
import { describeField } from "@/lib/client/format";
import { parameterGroups } from "@/lib/client/parameters";
import { en } from "@/lib/i18n/catalogue/en";
import { SYSTEM_PROMPT } from "@/lib/chat/prompt";
import { makeDeps } from "./helpers";

const run = (deps: ReturnType<typeof makeDeps>, input: Record<string, unknown>) => configureSimulation(input as never, deps);
const SURVEY = { title: "Seroprevalence of SARS-CoV-2 antibodies in Kenya", url: "https://example.org/kenya-serosurvey" };

/** Immunity from past infection (the owner's decision of 2026-12-05): a share kept apart from vaccination, the two independent. */
describe("immunity from past infection", () => {
  it("the assistant is told the share comes from the user or from data, never from itself (the owner, 2026-12-05)", () => {
    expect(SYSTEM_PROMPT).toContain("The share always comes from the user or from data");
    expect(SYSTEM_PROMPT).toContain("Never set one from your own knowledge or as a guess");
  });

  it("the database marks the diseases to ask about, with the reason", async () => {
    for (const name of ["covid19", "influenza", "rsv", "pertussis", "varicella", "hepatitis_a", "dengue"]) {
      expect(JSON.parse((await lookupDisease({ disease_name: name }, makeDeps())).content).past_infection, name).toMatch(/\w+ .+\./);
    }
    expect(JSON.parse((await lookupDisease({ disease_name: "measles" }, makeDeps())).content).past_infection).toBeUndefined();
  });

  it("takes the user's share, tags it theirs, and reports the share immune at the start with vaccination", async () => {
    const deps = makeDeps();
    const out = await run(deps, { disease: "influenza", model: "sir", r0: 1.5, dur_inf_days: 5, past_infection: { share: 0.4 } });
    expect(out.isError).toBeFalsy();
    expect(deps.scenario.params?.disease).toMatchObject({ past_infection_frac: 0.4, initial_immune_frac: 0 });
    const body = JSON.parse(out.content);
    expect(body.applied.past_infection).toEqual({ share: 0.4 });
    expect(body.config.past_infection).toEqual({ share: 0.4, immune_at_start: 0.4 });
    expect((out.payload as { sources: Record<string, string> }).sources["disease.past_infection_frac"]).toBe("user");
    expect(deps.scenario.dataSources).toEqual([]);
    const both = JSON.parse((await run(deps, { vaccine_coverage: 0.5 })).content);
    expect(deps.scenario.params?.disease).toMatchObject({ past_infection_frac: 0.4, initial_immune_frac: 0.5 });
    expect(both.config.past_infection).toEqual({ share: 0.4, immune_at_start: 0.7 });
    expect(immuneAtStart(deps.scenario.params!)).toBeCloseTo(0.7, 12);
    // a share of 0 removes it
    const none = JSON.parse((await run(deps, { past_infection: { share: 0 } })).content);
    expect(none.config.past_infection).toBeUndefined();
    expect(deps.scenario.params?.disease.initial_immune_frac).toBe(0.5);
  });

  it("cites a survey the search returned, while its share stands", async () => {
    const deps = makeDeps();
    deps.scenario.webSources.push(SURVEY);
    const out = await run(deps, { disease: "covid19", model: "sir", r0: 3, dur_inf_days: 7, past_infection: { share: 0.48, source_title: SURVEY.title, source_url: SURVEY.url, year: 2021 } });
    expect(out.isError).toBeFalsy();
    expect(deps.scenario.dataSources).toEqual([expect.objectContaining({ field: "web:past_infection", value: 0.48, citation: `${SURVEY.title} (2021). ${SURVEY.url}` })]);
    expect((out.payload as { sources: Record<string, string> }).sources["disease.past_infection_frac"]).toBe("reference");
    // a confirmed web source, not fetched data: the scenario is not "grounded in real data" by it, and the Data section lists it
    expect(deriveStage(deps.scenario)).toBe("configure");
    expect(chosenSources(deps.scenario)).toHaveLength(1);
    expect(describeField(en, "web:past_infection", 0.48)).toEqual({ label: "Immune from past infection (web source)", value: "48%" });
    expect(JSON.parse(out.content).applied.past_infection).toEqual({ share: 0.48, source: SURVEY.title });
    // another change keeps it
    await run(deps, { sim_dur_years: 2 });
    expect(deps.scenario.dataSources).toHaveLength(1);
    // the user's own figure, by either way of setting it, ends the citation
    await run(deps, { advanced: { "disease.past_infection_frac": 0.3 } });
    expect(deps.scenario.dataSources).toEqual([]);
    await run(deps, { past_infection: { share: 0.48, source_title: SURVEY.title, source_url: SURVEY.url } });
    expect(deps.scenario.dataSources).toHaveLength(1);
    await run(deps, { past_infection: { share: 0.2 } });
    expect(deps.scenario.dataSources).toEqual([]);
    expect(deps.scenario.params?.disease.past_infection_frac).toBe(0.2);
  });

  it("refuses a percentage, half a source, and a page the search did not return", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "influenza", model: "sir", r0: 1.5, dur_inf_days: 5 });
    expect((await run(deps, { past_infection: { share: 40 } })).content).toContain("a fraction from 0 to 0.99");
    expect((await run(deps, { past_infection: { share: 0.4, source_title: "A survey" } })).content).toContain("both source_title and source_url");
    expect((await run(deps, { past_infection: { share: 0.4, source_title: "A survey", source_url: "https://example.org/unseen" } })).content).toContain("not a page your web searches returned");
    expect(deps.scenario.params?.disease.past_infection_frac).toBe(0);
  });

  it("works with the library model, and the Parameters section shows it there too (review)", async () => {
    const deps = makeDeps();
    const out = await run(deps, { disease: "covid19", library: "covid", r0: 3, past_infection: { share: 0.5 } });
    expect(out.isError).toBeFalsy();
    expect(deps.scenario.params?.disease).toMatchObject({ library: "covid", past_infection_frac: 0.5 });
    const rows = parameterGroups(en, deps.scenario.params!, {}).flatMap((g) => g.rows.map((r) => `${r.label}: ${r.value}`));
    expect(rows).toContain("Immune from past infection: 50%");
  });

  it("a change of disease clears the share and its survey; the same disease keeps them (review)", async () => {
    const deps = makeDeps();
    deps.scenario.webSources.push(SURVEY);
    await run(deps, { disease: "covid19", model: "sir", r0: 3, dur_inf_days: 7, past_infection: { share: 0.48, source_title: SURVEY.title, source_url: SURVEY.url } });
    await run(deps, { disease: "covid19", r0: 2.5 });
    expect(deps.scenario.params?.disease.past_infection_frac).toBe(0.48);
    const out = await run(deps, { disease: "measles", model: "sir", r0: 15, dur_inf_days: 8 });
    expect(out.isError).toBeFalsy();
    expect(JSON.parse(out.content).applied.past_infection_cleared).toBe(true);
    expect(deps.scenario.params?.disease.past_infection_frac).toBe(0);
    expect(deps.scenario.dataSources).toEqual([]);
  });

  it("refuses the share given two ways in one call (review)", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "influenza", model: "sir", r0: 1.5, dur_inf_days: 5 });
    const out = await run(deps, { past_infection: { share: 0.48 }, advanced: { "disease.past_infection_frac": 0.2 } });
    expect(out.content).toContain("pass one of past_infection and advanced");
    expect(deps.scenario.params?.disease.past_infection_frac).toBe(0);
  });

  it("the run-mode rule reads the combined share: R at the start below 1 only with the past infections counted (review)", async () => {
    const advice = async (extra: Record<string, unknown>) => {
      const deps = makeDeps();
      return JSON.parse((await run(deps, { disease: "influenza", model: "sir", r0: 1.5, dur_inf_days: 5, seed_count: 3, n_agents: 10000, ...extra })).content).solver;
    };
    const [past, vaccinated, none] = [await advice({ past_infection: { share: 0.4 } }), await advice({ vaccine_coverage: 0.4 }), await advice({})];
    expect(past).toEqual(vaccinated);
    expect(past).not.toEqual(none);
  });
});
