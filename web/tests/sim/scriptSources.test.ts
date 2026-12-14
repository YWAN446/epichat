import { describe, expect, it } from "vitest";
import { resolved } from "@/lib/data/types";
import { validateParams, withR0, type SimParams } from "@/lib/sim/params";
import { DATA, LITERATURE, WEB, databaseOf, scriptSources } from "@/lib/sim/scriptSources";

function params(body: Record<string, unknown>, r0?: number): SimParams {
  const r = validateParams({ schema_version: 2, ...body });
  if (!r.ok) throw new Error(r.error);
  return r0 === undefined ? r.params : withR0(r.params, r0);
}

const UN = "UN WPP 2024, Kenya, 2024. https://population.un.org/dataportal/";
const PREM = "Prem et al., synthetic contact matrices by setting, 2021 (177 countries) and 2017 (10 more), from Starsim's data (bundled table)";

describe("where a run's values came from, for its Starsim script", () => {
  it("lists the data the run recorded, each with its citation: public sources and bundled tables, chosen references, confirmed web sources", () => {
    const sources = scriptSources([
      resolved("birth_rate", 27.4, UN),
      resolved("contact_matrix", "prem_2021:KEN", PREM),
      resolved("mcv1_coverage", 89, "WHO/UNICEF estimates, KEN, 2023"),
      resolved("ref:infectious_days", 8, "Measles transmission in households (2019). https://example.org/paper"),
      resolved("web:past_infection", 0.3, "A serosurvey of measles in Nairobi (2022). https://example.org/survey"),
    ], null, null);
    expect(sources.map((s) => s.kind)).toEqual([DATA, DATA, DATA, LITERATURE, WEB]);
    expect(sources[0]).toMatchObject({ source: UN });
    expect(sources[0].what.toLowerCase()).toContain("birth");
    expect(sources[0].value).toContain("27.4");
    expect(sources[1].source).toBe(PREM);
    expect(sources[2].value).toBe("89%");
    expect(sources[3]).toMatchObject({ value: "8 days", source: "Measles transmission in households (2019). https://example.org/paper" });
    expect(sources[4].source).toContain("serosurvey");
  });

  it("names the disease database's source for each value of the run that is still the database's", () => {
    // measles in the database: R0 15, 12 days from infection to infectious, 8 infectious days, 1.5% of cases die
    const measles = params({ disease: { model: "seir", dur_exp: { mean_days: 12 }, dur_inf: { mean_days: 8 }, p_death: 0.015 } }, 15);
    const rows = scriptSources([], measles, "measles");
    expect(new Set(rows.map((s) => s.kind))).toEqual(new Set([databaseOf("Measles")]));
    const by = Object.fromEntries(rows.map((s) => [s.value, s.source]));
    expect(by["15"]).toBe("https://pubmed.ncbi.nlm.nih.gov/28757186/");
    expect(by["12 days"]).toBe("https://pmc.ncbi.nlm.nih.gov/articles/PMC5930806/");
    expect(by["8 days"]).toBe("https://www.cdc.gov/measles/hcp/clinical-overview/index.html");
    expect(by["1.5%"]).toBe("https://pmc.ncbi.nlm.nih.gov/articles/PMC6418190/#ceab10");
    expect(rows.find((s) => s.value === "15")!.what).toContain("R0");

    // a value the user changed is no longer the database's, and a run with no known disease claims none
    const changed = params({ disease: { model: "seir", dur_exp: { mean_days: 12 }, dur_inf: { mean_days: 5 } } }, 9);
    expect(scriptSources([], changed, "measles").map((s) => s.value)).toEqual(["12 days"]);
    expect(scriptSources([], measles, null)).toEqual([]);
    expect(scriptSources([], measles, "a disease the database does not have")).toEqual([]);
    expect(scriptSources([], null, "measles")).toEqual([]);
  });

  it("gives every text on one line, within what the service accepts, and survives a record it cannot read", () => {
    const long = `A title\nwith a line break\r\nand """ quotes ${"x".repeat(900)}`;
    const [row] = scriptSources([resolved("birth_rate", 20, long)], null, null);
    expect(row.source).not.toMatch(/[\r\n]/);
    expect(row.source.length).toBe(600);
    expect(scriptSources([resolved("birth_rate", 20, UN), resolved("birth_rate", 20, UN)], null, null)).toHaveLength(1);       // said once
    expect(scriptSources(Array.from({ length: 200 }, (_, k) => resolved("birth_rate", k, UN)), null, null)).toHaveLength(80);
    expect(scriptSources(null, null, null)).toEqual([]);
    expect(scriptSources([null, "text", { field: 3 }, { field: "birth_rate", value: 1 }], null, null)).toEqual([]);
  });
});
