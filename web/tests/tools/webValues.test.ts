import { describe, expect, it } from "vitest";

import { describeField } from "@/lib/client/format";
import { approxR0 } from "@/lib/sim/params";
import { SYSTEM_PROMPT } from "@/lib/chat/prompt";
import { TOOLS } from "@/lib/tools";
import { WEB_VALUE_DESCRIPTION, configureSimulation } from "@/lib/tools/configureSimulation";
import { OUTSIDE_DATABASE, lookupDisease } from "@/lib/tools/lookupDisease";
import { isChosenReference, scenarioReferences, scenarioSources } from "@/lib/tools/sources";
import { makeDeps } from "./helpers";

const run = (deps: ReturnType<typeof makeDeps>, input: Record<string, unknown>) => configureSimulation(input as never, deps);
const web = (parameter: string, value: number, more: Record<string, unknown> = {}) => ({ parameter, value, source_title: `A review of ${parameter}`, source_url: `https://example.org/${parameter}`, year: 2021, ...more });

describe("a disease outside the database (disease scope, 2026-12-04)", () => {
  it("applies the confirmed web values and records each with its source", async () => {
    const deps = makeDeps();
    const out = await run(deps, { disease: "Zika", model: "seir", web_values: [web("r0", 3), web("infectious_days", 6), web("incubation_days", 5.5), web("fatality_rate", 0.001)] });
    expect(out.isError, out.content).toBeFalsy();
    const p = deps.scenario.params!;
    expect(deps.scenario.disease).toBe("zika");
    expect(approxR0(p)).toBeCloseTo(3, 1);
    expect(p.disease.dur_inf.mean_days).toBe(6);
    expect(p.disease.dur_exp!.mean_days).toBe(5.5);
    expect(p.disease.p_death).toBe(0.001);
    const sources = deps.scenario.dataSources;
    expect(sources.map((f) => f.field)).toEqual(["web:r0", "web:infectious_days", "web:incubation_days", "web:fatality_rate"]);
    expect(sources[0]).toMatchObject({ value: 3, citation: "A review of r0 (2021). https://example.org/r0", description: WEB_VALUE_DESCRIPTION });
    expect((JSON.parse(out.content) as { applied: { web_values: unknown[] } }).applied.web_values[0]).toEqual({ parameter: "r0", value: 3, source: "A review of r0", year: 2021 });
    // the Parameters section tags the values with their source, as it does a chosen reference
    expect(scenarioSources(deps.scenario, "")["disease.beta"]).toBe("reference");
    expect(scenarioReferences(deps.scenario)!["disease.dur_inf.mean_days"]).toContain("A review of infectious_days");
  });

  it("drops the source of a value the user then changes", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "Zika", web_values: [web("r0", 3), web("infectious_days", 6)] });
    await run(deps, { dur_inf_days: 9 });
    expect(deps.scenario.dataSources.map((f) => f.field)).not.toContain("web:infectious_days");
  });

  it("refuses a disease the database covers, a missing source, a percentage, and a parameter the model lacks", async () => {
    const refused = async (input: Record<string, unknown>) => {
      const deps = makeDeps();
      const out = await run(deps, input);
      expect(out.isError).toBe(true);
      expect(deps.scenario.dataSources).toEqual([]);
      return out.content;
    };
    expect(await refused({ disease: "measles", web_values: [web("r0", 14)] })).toContain("measles is in the database");
    expect(await refused({ web_values: [web("r0", 3)] })).toContain("needs the disease");
    expect(await refused({ disease: "Zika", web_values: [web("r0", 3, { source_url: "a paper I remember" })] })).toContain("needs the source's title and its address");
    expect(await refused({ disease: "Zika", web_values: [web("fatality_rate", 2)] })).toContain("fraction of 1");
    expect(await refused({ disease: "Zika", web_values: [web("incubation_days", 5)] })).toContain("has no latent period");
    expect(await refused({ disease: "Zika", r0: 4, web_values: [web("r0", 3)] })).toContain("not both");
    expect(await refused({ disease: "Zika", web_values: [web("r0", 3), web("r0", 4)] })).toContain("twice");
  });

  it("labels a web value in the Data section and does not count it as real data", () => {
    expect(describeField("web:r0", 3)).toEqual({ label: "R₀ (web source)", value: "3" });
    expect(describeField("web:incubation_days", 5.5)).toEqual({ label: "Incubation period (web source)", value: "5.5 days" });
    expect(isChosenReference("web:r0")).toBe(true);
    expect(isChosenReference("total_population")).toBe(false);
  });

  it("tells the assistant what to do: the lookup's message, the tool's field and the prompt's section", async () => {
    const out = await lookupDisease({ disease_name: "zika" }, makeDeps());
    expect(out.content).toContain("UNKNOWN DISEASE: 'zika'");
    expect(out.content).toContain(OUTSIDE_DATABASE);
    const configure = TOOLS.find((t) => t.name === "configure_simulation")!.input_schema as { properties: Record<string, unknown> };
    expect(configure.properties).toHaveProperty("web_values");
    expect(SYSTEM_PROMPT).toContain("## A disease outside the database");
    expect(SYSTEM_PROMPT).toContain("Apply nothing in that message");
  });
});

describe("review of the disease scope (2026-12-04)", () => {
  it("warns when a later web value moves R0 and the confirmed R0's source no longer stands", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "Zika", web_values: [web("r0", 3), web("infectious_days", 6)] });
    const out = await run(deps, { web_values: [web("infectious_days", 9)] });
    const warnings = (JSON.parse(out.content) as { warnings: string[] }).warnings.join(" ");
    expect(warnings).toContain("R0 moved from 3 to 4.5");
    expect(warnings).toContain("R0 from the web source confirmed earlier (3) no longer stands");
    expect(deps.scenario.dataSources.map((f) => f.field)).toEqual(["web:infectious_days"]);
  });

  it("does not warn when the same call sets the R0", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "Zika", web_values: [web("r0", 3), web("infectious_days", 6)] });
    const out = await run(deps, { web_values: [web("infectious_days", 9), web("r0", 3)] });
    expect((JSON.parse(out.content) as { warnings: string[] }).warnings.join(" ")).not.toContain("R0 moved");
  });

  it("drops the web sources when the scenario is renamed to a disease the database covers", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "Zika", web_values: [web("r0", 3), web("infectious_days", 6)] });
    await run(deps, { disease: "measles" });
    expect(deps.scenario.dataSources.filter((f) => f.field.startsWith("web:"))).toEqual([]);
  });

  it("has the assistant look up every disease and not ask when the values are already given", () => {
    expect(SYSTEM_PROMPT).toContain("Call lookup_disease for every disease the user names");
    expect(SYSTEM_PROMPT).toContain("When the user has already given the values a run needs, configure with them");
  });
});
