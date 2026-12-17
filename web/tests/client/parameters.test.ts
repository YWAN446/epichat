import { describe, expect, it } from "vitest";

import { interventionLines } from "@/lib/client/format";
import { coveredPaths, defaultRows, parameterGroups, parameterTable, sourceTags, type ParameterGroup, type ParameterRow } from "@/lib/client/parameters";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { approxR0, validateParams, type SimParams } from "@/lib/sim/params";
import { getPath, setPath } from "@/lib/sim/paths";
import { PARAM_REGISTRY, appliesOn, appliesTo, specFor } from "@/lib/sim/registry";
import { calibrationSetting, periodWord } from "@/lib/sim/calibration";
import { libraryLabel, libraryModel, libraryValueText } from "@/lib/sim/library";
import { params } from "../tools/helpers";
import { en } from "@/lib/i18n/catalogue/en";
import library from "@/data/library_models.json";
import { SAME_AS_ENGLISH, englishOf, englishShown } from "../helpers/i18n";

const MODELS = ["sir", "seir", "sirs", "seirs", "seiar", "sis"] as const;
const NETWORKS = ["random", "age_structured", "hybrid"] as const;
const OTHERS = ["es", "fr", "zh"] as const;
const scenario = (model: string, network: string) => params({
  schema_version: 2,
  disease: { model, ...(["seir", "seirs", "seiar"].includes(model) ? { dur_exp: { mean_days: 5 } } : {}), ...(["sirs", "seirs"].includes(model) ? { dur_immune: { mean_days: 180 } } : {}) },
  network: { network_type: network },
});
/** What a person reads of a row list: label and value. */
const words = (rows: { label: string; value: string }[]): [string, string][] => rows.map((row) => [row.label, row.value]);

describe("the Parameters section's rows come from the registry (follow-up spec 8.3)", () => {
  it("covers every parameter that applies to a scenario exactly once, on every model and network", () => {
    for (const model of MODELS) {
      for (const network of NETWORKS) {
        const expected = PARAM_REGISTRY.filter((s) => s.module !== "interventions" && appliesTo(s, model) && appliesOn(s, network)).map((s) => s.path).sort();
        const covered = coveredPaths(scenario(model, network));
        expect([...covered].sort(), `${model} on ${network}`).toEqual(expected);
        expect(new Set(covered).size, `${model} on ${network}: a path covered twice`).toBe(covered.length);
      }
    }
  });

  it("has five groups in the registry's module order, the interventions as lines", () => {
    const groups = parameterGroups(en, params({ interventions: [{ type: "seasonality", scale: 0.3 }] }));
    expect(groups.map((g) => [g.id, g.title, g.about])).toEqual([
      ["disease", "Disease", "disease parameters"], ["network", "Contact network", "contact network parameters"], ["demographics", "Demographics", "demographics parameters"],
      ["interventions", "Interventions", "interventions parameters"], ["run", "Run", "run parameters"],
    ]);
    expect(groups[3].rows).toEqual([]);
    expect(groups[3].lines).toEqual(["Seasonality: amplitude 0.3, shift 0"]);
    expect(groups[0].rows[0]).toMatchObject({ label: "R₀ (approx.)", paths: [], shown: true });
    expect(groups.filter((g) => g.id !== "interventions").every((g) => g.lines === undefined)).toBe(true);
  });

  it("shows the core rows and the rows that differ from the default, and keeps the rest for Show all", () => {
    const p = params({ disease_type: "seir", beta: 171.09375, n_contacts: 4, init_prev: 0.01, dur_inf: 8, dur_exp: 11, p_death: 0.001, n_agents: 10000, sim_dur_years: 1 });
    expect(parameterGroups(en, p)[0].rows[0]).toMatchObject({ label: "R₀ (approx.)", value: approxR0(p).toFixed(1), shown: true });
    expect(words(defaultRows(en, p))).toEqual([                                              // the flat list of a run has no derived R₀: that is the formula on the run's own beta
      ["Model", "SEIR"],
      ["Transmission rate (β)", "171.1 per year"],
      ["Infectious period", "8 days"],
      ["Exposed period", "11 days"],
      ["Death probability", "0.1%"],
      ["Initial infections", "1%"],
      ["Contact network", "random"],
      ["Contacts per day", "4"],
      ["Births and deaths", "not modelled"],
      ["Country", "not set"],
      ["Agents", "10,000"],
      ["Duration", "1 year"],
    ]);
    expect(defaultRows(en, p).map((row) => row.id)).toEqual(["model", "transmission_rate", "infectious_period", "exposed_period", "death_probability", "initial_infections", "contact_network", "contacts_per_day", "births_and_deaths", "country", "agents", "duration"]);
    const disease = parameterGroups(en, p)[0];
    const hidden = disease.rows.filter((r) => !r.shown).map((r) => r.label);
    expect(hidden).toEqual(expect.arrayContaining(["Variation in susceptibility", "Susceptibility by age", "Fatality by age", "Presymptomatic transmission", "Initially immune"]));
    expect(parameterGroups(en, params({})).flatMap((g) => g.rows).find((r) => r.label === "Transmission rate (β)")?.shown).toBe(false);   // the default beta is not core
  });

  it("writes a bundle of parameters as one row", () => {
    const v2 = params({ schema_version: 2, disease: { dur_inf: { mean_days: 8, dist: "gamma", sd_days: 2.4 }, seed: { mode: "count", value: 20, day: 5 }, initial_immune_frac: 0.4, rel_sus_cv: 1 }, run: { n_replicates: 3, rand_seed: 42 } });
    const rows = parameterGroups(en, v2).flatMap((g) => g.rows);
    const row = (label: string) => rows.find((r) => r.label === label)!;
    expect(row("Infectious period")).toMatchObject({ value: "8 days, gamma (sd 2.4)", paths: ["disease.dur_inf.mean_days", "disease.dur_inf.dist", "disease.dur_inf.sd_days"], shown: true });
    expect(row("Initial infections")).toMatchObject({ value: "20 people on day 5", paths: ["disease.seed.value", "disease.seed.mode", "disease.seed.day"] });
    expect(row("Imported cases")).toMatchObject({ value: "none", paths: ["disease.imports_per_day"] });
    expect(row("Initially immune")).toMatchObject({ value: "40%", shown: true });
    expect(row("Variation in susceptibility")).toMatchObject({ value: "CV 1", shown: true });
    expect(row("Replicates")).toMatchObject({ value: "3", shown: true });
    expect(row("Random seed")).toMatchObject({ value: "42", shown: true });
    expect(row("Fitted to")).toMatchObject({ value: "not fitted", shown: false, paths: ["run.fit.target", "run.fit.value", "run.fit.lever"] });
    const fitted = params({ schema_version: 2, run: { fit: { target: "attack_rate", value: 0.3 } } });
    expect(words(defaultRows(en, fitted))).toContainEqual(["Fitted to", "attack rate 30% by moving the transmission rate"]);
    const plain = Object.fromEntries(parameterGroups(en, params({})).flatMap((g) => g.rows).map((r) => [r.label, r.value]));
    expect(plain).toMatchObject({ "Variation in susceptibility": "none", "Fatality by age": "same for every age", "Random seed": "1 (not set)", "Age structure": "Starsim's default ages", "Contact duration": "a fresh contact every day", "Network transmission multiplier": "×1" });
  });

  it("shows the contact matrix as a grid on the age-structured network and the layers as a table on the hybrid one", () => {
    const aged = parameterGroups(en, params({ schema_version: 2, network: { network_type: "age_structured" } }))[1];
    const matrix = aged.rows.find((r) => r.label === "Contact matrix")!;
    expect(matrix.value).toBe("illustrative default (not a country's)");
    expect(matrix.paths).toHaveLength(10);
    const group = (id: string) => ({ id, label: id });
    expect(matrix.grid).toEqual({
      columns: [{ id: "person", label: "a person among / contacts a day with" }, group("children"), group("adults"), group("elderly")],
      rows: [[group("children"), "7", "2.5", "0.5"], [group("adults"), "2.5", "9", "1.5"], [group("elderly"), "0.5", "1.5", "3.5"]],
    });
    // each row is a person's own contacts: the stored cell <s>_<t> is what a person of t has with s (network audit, 2026-12-07)
    const kenya = parameterGroups(en, params({ schema_version: 2, network: { network_type: "age_structured", contacts: { children_elderly: 2.36, elderly_children: 0.47 } } }))[1].rows.find((r) => r.label === "Contact matrix")!;
    expect(kenya.grid!.rows[0][3]).toBe("0.47");                  // a child's contacts with the elderly
    expect(kenya.grid!.rows[2][1]).toBe("2.36");                  // an elderly person's contacts with children
    expect(kenya.detail).toMatch(/children 7 \/ 2\.5 \/ 0\.47, .* elderly 2\.36 \/ 1\.5 \/ 3\.5 a day with/);
    const forced = parameterGroups(en, params({ schema_version: 2, network: { network_type: "hybrid" }, run: { solver: "ode" } })).flatMap((g) => g.rows).find((r) => r.id === "solver")!;
    expect(forced).toMatchObject({ label: "Run as", value: "agents (simulated people), which this scenario needs" });
    expect(matrix.shown).toBe(true);                                                         // the only description of the contacts on this network, default or not
    expect(matrix.detail).toBe("illustrative default (not a country's): children 7 / 2.5 / 0.5, adults 2.5 / 9 / 1.5, elderly 0.5 / 1.5 / 3.5 a day with children / adults / elderly");
    expect(aged.rows.map((r) => r.label)).not.toContain("Contacts per day");
    const hybrid = parameterGroups(en, params({ schema_version: 2, network: { network_type: "hybrid", household_size: 4.9, school_contacts: 30 } }))[1];
    expect(hybrid.rows.find((r) => r.label === "Household size")).toMatchObject({ value: "4.9 people", shown: true });
    const layers = hybrid.rows.find((r) => r.label === "Layers")!;
    expect(layers.shown).toBe(true);                                                         // the school contacts were changed
    expect(layers.value).toBe("school 30, work 16, community 20 contacts a day");
    expect(layers.detail).toBe("household ×3; school 30 a day ×0.6; workplace 16 a day ×0.6; community 20 a day ×0.3");
    expect(words(defaultRows(en, params({ schema_version: 2, network: { network_type: "hybrid", layer_beta: { household: 1.5 } } })))).toContainEqual(["Layers", "household ×1.5; school 20 a day ×0.6; workplace 16 a day ×0.6; community 20 a day ×0.3"]);
    expect(layers.grid).toEqual({
      columns: [{ id: "layer", label: "Layer" }, { id: "contacts", label: "Contacts per day" }, { id: "transmissibility", label: "Transmissibility" }],
      rows: [[{ id: "household", label: "Household" }, "the household", "×3"], [{ id: "school", label: "School" }, "30", "×0.6"], [{ id: "work", label: "Workplace" }, "16", "×0.6"], [{ id: "community", label: "Community" }, "20", "×0.3"]],
    });
    expect(hybrid.rows.find((r) => r.label === "School and working ages")).toMatchObject({ value: "school 6 to 22, work 22 to 65", shown: false });
    expect(hybrid.rows.map((r) => r.label)).not.toContain("Contact matrix");
    expect(hybrid.rows.map((r) => r.label)).not.toContain("Contacts per day");
  });
});

describe("where each value came from (follow-up spec 8.4)", () => {
  const p = params({ schema_version: 2, disease: { dur_inf: { mean_days: 8, dist: "gamma", sd_days: 2.4 }, rel_sus_cv: 1 } });
  const rows = (sources?: Record<string, string> | null) => Object.fromEntries(parameterGroups(en, p, sources).flatMap((g) => g.rows).map((r) => [r.label, r.sources]));

  it("tags a row with every source its values have, as codes the section shows in plain words; a path that was not sent is a default", () => {
    const tagged = rows({ "disease.dur_inf.mean_days": "database", "disease.dur_inf.dist": "illustrative", "disease.dur_inf.sd_days": "illustrative", "disease.beta": "user",
      "disease.rel_sus_cv": "illustrative", "demographics.birth_rate": "fetch", "demographics.use_demographics": "fetch", "demographics.death_rate": "fetch" });
    expect(tagged["Infectious period"]).toEqual(["database", "assumption"]);                // the database's mean with an assumed spread: both are said
    expect(tagged["Transmission rate (β)"]).toEqual(["chat"]);
    expect(tagged["Variation in susceptibility"]).toEqual(["assumption"]);
    expect(tagged["Agents"]).toEqual(["default"]);
    expect(tagged["Initial infections"]).toEqual(["default"]);
    expect(tagged["Births and deaths"]).toEqual(["fetched"]);
    expect(tagged["R₀ (approx.)"]).toEqual([]);                                             // derived: no source of its own
  });

  it("says what the run set, and names a value set in the conversation beside the database's", () => {
    expect(rows({ "disease.beta": "run" })["Transmission rate (β)"]).toEqual(["run"]);
    expect(rows({ "disease.dur_inf.mean_days": "database", "disease.dur_inf.sd_days": "user" })["Infectious period"]).toEqual(["database", "chat"]);
    expect(rows({ "disease.dur_inf.sd_days": "illustrative" })["Infectious period"]).toEqual(["assumption"]);   // beside defaults, only what is not one
  });

  it("renders payloads stored before the sources, and ignores paths and sources it does not know", () => {
    expect(Object.values(rows(null)).every((tags) => tags.length === 0)).toBe(true);
    expect(Object.values(rows(undefined)).every((tags) => tags.length === 0)).toBe(true);
    expect(rows({ "disease.gone": "user", "disease.beta": "weird" })["Transmission rate (β)"]).toEqual([]);
    expect(rows({ "disease.beta": "toString" })["Transmission rate (β)"]).toEqual([]);        // not a word of ours, though every object has one
    expect(sourceTags(["a", "b"], { b: "reference" })).toEqual(["reference"]);
    expect(sourceTags([], { a: "user" })).toEqual([]);
  });

  it("gives every row a unique id and shows source tags through their labels", () => {
    const snake = /^[a-z0-9]+(_[a-z0-9]+)*$/;
    for (const model of MODELS) {
      for (const network of NETWORKS) {
        const ids = parameterGroups(en, scenario(model, network), {}).flatMap((g) => g.rows).map((r) => r.id);
        expect(new Set(ids).size, `${model} on ${network}`).toBe(ids.length);
        expect(ids.filter((id) => !snake.test(id)), `${model} on ${network}`).toEqual([]);
      }
    }
    const library = validateParams({ schema_version: 2, disease: { library: "covid", r0_target: 2.5 } });
    if (!library.ok) throw new Error(library.error);
    const own = parameterGroups(en, library.params).flatMap((g) => g.rows).map((r) => r.id);
    expect(new Set(own).size).toBe(own.length);
    expect(own.filter((id) => !snake.test(id))).toEqual([]);
    expect(own).toContain("library_p_death");                                                 // a library value, never taken for a spec's row
    const all = parameterGroups(en, p).flatMap((g) => g.rows);
    expect(all.find((r) => r.id === "r0")?.label).toBe("R₀ (approx.)");
    expect(all.find((r) => r.id === "initial_infections")?.label).toBe("Initial infections");
    expect(en.parameters.sourceTags.chat).toBe("set in chat");
    expect(en.parameters.sourceTags.run).toBe("set by the run");
    for (const tag of ["database", "fetched", "default", "assumption", "reference"] as const) expect(en.parameters.sourceTags[tag]).toBe(tag);
  });
});

describe("the same rows in the report (follow-up spec 8.5)", () => {
  it("unites the runs' rows in group order, with each run's own value and a gap where a row does not apply", () => {
    const first = params({ schema_version: 2, disease: { rel_sus_cv: 1 } });
    const second = params({ schema_version: 2, network: { network_type: "hybrid", household_size: 4.9 } });
    const table = parameterTable(en, [first, second]);
    const row = (label: string) => table.find((r) => r.label === label)?.values;
    expect(row("Variation in susceptibility")).toEqual(["CV 1", "none"]);                    // shown for one run: the other run's own value beside it
    expect(row("Contacts per day")).toEqual(["4", null]);                                    // not a parameter of the hybrid network
    expect(row("Household size")).toEqual([null, "4.9 people"]);
    expect(row("Contact network")).toEqual(["random", "hybrid (households, schools, workplaces, community)"]);
    expect(row("Agents")).toEqual(["10,000", "10,000"]);
    const labels = table.map((r) => r.label);
    expect(labels).not.toContain("R₀ (approx.)");                                            // the formula on a run's own beta is not the R0 the report states
    expect(labels.indexOf("Variation in susceptibility")).toBeLessThan(labels.indexOf("Contact network"));
    expect(labels.indexOf("Household size")).toBeLessThan(labels.indexOf("Agents"));
    for (const absent of ["Contact matrix", "Layers", "Fitted to", "Random seed", "Contact duration"]) expect(labels).not.toContain(absent);   // default or not on these networks
    expect(new Set(labels).size).toBe(labels.length);
    expect(parameterTable(en, [])).toEqual([]);
    expect(labels).not.toContain("Interventions");                                           // neither run has any
    const closed = params({ schema_version: 2, network: { network_type: "hybrid" }, interventions: [{ type: "contact_reduction", layer: "school", scale: 1, start_day: 20, end_day: 62 }] });
    const withClosure = parameterTable(en, [second, closed]);
    expect(interventionLines(en, closed)).toHaveLength(1);
    expect(interventionLines(en, closed)[0]).toContain("School contacts reduced by 100%");
    expect(withClosure.find((r) => r.label === "Interventions")?.values).toEqual(["none", interventionLines(en, closed).join("; ")]);
    expect(withClosure.find((r) => r.id === "interventions")?.label).toBe("Interventions");
    expect(withClosure.find((r) => r.id === "initial_infections")?.label).toBe("Initial infections");
    expect(new Set(withClosure.map((r) => r.id)).size).toBe(withClosure.length);
    const order = withClosure.map((r) => r.label);
    expect(order.indexOf("Interventions")).toBeGreaterThan(order.indexOf("Births and deaths"));
    expect(order.indexOf("Interventions")).toBeLessThan(order.indexOf("Agents"));
  });
});

describe("a covered parameter is a displayed parameter (review of phase C)", () => {
  // A scenario per network with every bundle switched on, so each path has something to show.
  const base = (network: string): SimParams => params({
    schema_version: 2,
    disease: { model: "seiar", dur_exp: { mean_days: 5, dist: "gamma", sd_days: 2 }, dur_inf: { mean_days: 8, dist: "gamma", sd_days: 2.4 }, p_death: 0.01, p_death_age: { children: 0.001, adults: 0.01, elderly: 0.1 }, seed: { mode: "count", value: 20, day: 3 } },
    network: { network_type: network },
    demographics: { use_demographics: true, age_pct_under18: 40, age_pct_18_64: 50, age_pct_over65: 10, country: "KEN", demographics_source: "UN WPP" },
    run: { rand_seed: 4, fit: { target: "attack_rate", value: 0.3, lever: "disease.beta" } },
  });
  const OTHER: Record<string, unknown> = {
    "disease.model": null,                                                                   // changes which rows exist; its own row is checked below
    "disease.library": null, "disease.r0_target": null,                                      // set together, and change which rows exist: tests/tools/libraryModel.test.ts
    "disease.dur_exp.dist": "lognormal", "disease.dur_inf.dist": "lognormal",
    "disease.seed.mode": null,                                                               // a count of 20 is no fraction: the two move together, below
    "network.network_type": null, "network.contacts_dist": "poisson", "network.contacts_source": "user", "run.solver": "ode",
    "demographics.country": "BRA", "demographics.demographics_source": "another source", "demographics.age_source": "shares",
    "demographics.age_pct_under18": null, "demographics.age_pct_18_64": null, "demographics.age_pct_over65": null,   // the three move together, below
    "disease.vaccinated_under_age": null, "disease.past_infection_min_age": null,   // shown with their shares only (tests/tools/immuneByAge.test.ts)
    "run.fit.target": "peak_infections", "run.fit.lever": "network.network_beta", "run.fit.value": 0.4, "run.n_agents": 20000,
    "network.school_age_max": 20, "network.work_age_min": 25, "network.school_age_min": 5, "network.work_age_max": 60,
  };
  const shown = (row: ParameterRow | undefined) => JSON.stringify([row?.value, row?.detail, row?.grid]);
  /** Another valid number for the path: the next whole number for an integer, else half the value, or a value toward the upper bound when half would leave the bounds. */
  const another = (path: string, current: number): number => {
    const spec = specFor(path)!;
    if (spec.kind === "integer") return current + 1;
    const [low, high] = spec.bounds ?? [-Infinity, Infinity];
    const half = current === 0 ? Math.min(0.25, high) : current * 0.5;
    return half >= low && half !== current ? half : (current + Math.min(high, current * 2 + 1)) / 2;
  };

  it("changes the row's text, detail or grid when any path it covers changes", () => {
    const unmoved: string[] = [];
    for (const network of ["random", "age_structured", "hybrid"]) {
      const before = base(network);
      for (const group of parameterGroups(en, before)) {
        for (const row of group.rows) {
          for (const path of row.paths) {
            if (OTHER[path] === null) continue;
            if (path === "run.solver" && network === "hybrid") continue;          // the hybrid network runs as agents whatever was chosen, and the row says so
            const current = getPath(before as unknown as Record<string, unknown>, path);
            const next = path in OTHER ? OTHER[path] : typeof current === "boolean" ? !current : typeof current === "number" ? another(path, current) : undefined;
            expect(next, `no perturbation for ${path}`).not.toBeUndefined();
            const body = structuredClone(before) as unknown as Record<string, unknown>;
            setPath(body, path, next);
            const validated = validateParams(body);
            expect(validated.ok, `${path} = ${JSON.stringify(next)}: ${validated.ok ? "" : validated.error}`).toBe(true);
            if (!validated.ok) continue;
            const after = parameterGroups(en, validated.params).flatMap((g) => g.rows).find((r) => r.id === row.id);
            if (shown(after) === shown(row)) unmoved.push(`${network}: ${path} in "${row.label}"`);
          }
        }
      }
    }
    expect(unmoved).toEqual([]);
  });

  it("shows the model, the network and a changed age structure", () => {
    const rows = (p: SimParams) => Object.fromEntries(parameterGroups(en, p).flatMap((g) => g.rows).map((r) => [r.label, r.value]));
    expect(rows(base("random"))["Model"]).toBe("SEIAR");
    expect(rows(base("hybrid"))["Contact network"]).not.toBe(rows(base("random"))["Contact network"]);
    const older = structuredClone(base("random"));
    older.demographics = { ...older.demographics, age_pct_under18: 20, age_pct_18_64: 60, age_pct_over65: 20 };
    expect(rows(older)["Age structure"]).not.toBe(rows(base("random"))["Age structure"]);
    const share = structuredClone(base("random"));
    share.disease.seed = { mode: "fraction", value: 0.05, day: 3 };
    expect(rows(share)["Initial infections"]).toBe("5% on day 3");
    expect(rows(base("random"))["Initial infections"]).toBe("20 people on day 3");
  });
});

describe("a chosen reference in the section (follow-up spec 9.4)", () => {
  it("names the reference on the row it set, and nowhere else", () => {
    const p = params({ schema_version: 2, disease: { dur_inf: { mean_days: 8 } } });
    const sources = { "disease.dur_inf.mean_days": "reference", "disease.beta": "user" };
    const notes = { "disease.dur_inf.mean_days": "Clinical Overview of Measles (2026)" };
    const rows = Object.fromEntries(parameterGroups(en, p, sources, notes).flatMap((g) => g.rows).map((r) => [r.label, r]));
    expect(rows["Infectious period"]).toMatchObject({ sources: ["reference"], note: "Clinical Overview of Measles (2026)" });
    expect(rows["Transmission rate (β)"].note).toBeUndefined();
    expect(parameterGroups(en, p, sources).flatMap((g) => g.rows).every((r) => r.note === undefined)).toBe(true);    // a payload without the notes
    expect(parameterGroups(en, p, { "disease.beta": "user" }, notes).flatMap((g) => g.rows).every((r) => r.note === undefined)).toBe(true);   // a note without the tag is stale
  });
});

/** Every word of the groups a person can read, shown at first or behind Show all: titles, rows, details, grids and lines. */
const readable = (groups: ParameterGroup[]): string[] =>
  groups.flatMap((g) => [g.title, g.about, ...(g.lines ?? []), ...g.rows.flatMap((r) => [r.label, r.value, r.detail ?? "", ...(r.grid ? [...r.grid.columns.map((c) => c.label), ...r.grid.rows.flatMap(([head, ...cells]) => [head.label, ...cells])] : [])])]);
/** Every row switched on, for a model on a network: each bundle with values, a fit, a compartmental run with replicates where it can be one. */
const everyRow = (model: string, network: string): SimParams => params({
  schema_version: 2,
  disease: {
    model, ...(["seir", "seirs", "seiar"].includes(model) ? { dur_exp: { mean_days: 5, dist: "gamma", sd_days: 2 } } : {}), ...(["sirs", "seirs"].includes(model) ? { dur_immune: { mean_days: 180 } } : {}),
    dur_inf: { mean_days: 8, dist: "lognormal", sd_days: 2.4 }, p_death: 0.01, p_death_age: { elderly: 0.1 }, rel_sus_age: { children: 1.5 }, rel_sus_cv: 0.5, rel_trans_exposed: 0.3,
    seed: { mode: "count", value: 20, day: 3 }, imports_per_day: 0.5, initial_immune_frac: 0.4, vaccinated_under_age: 5, past_infection_frac: 0.2, past_infection_min_age: 30,
  },
  network: { network_type: network, contact_duration_days: network === "random" ? 7 : 0, contacts_dist: network === "random" ? "poisson" : "constant", household_size: 4.9 },
  demographics: { use_demographics: true, birth_rate: 28.1, death_rate: 7.9, age_pct_under18: 40, age_pct_18_64: 50, age_pct_over65: 10, country: "KEN", demographics_source: "UN WPP", age_source: "shares" },
  interventions: [{ type: "contact_reduction", layer: network === "hybrid" ? "school" : "all", scale: 1, start_day: 30, end_day: 72 }, { type: "seasonality", scale: 0.3 }],
  run: { n_replicates: 3, solver: "ode", rand_seed: 4, fit: { target: "attack_rate", value: 0.3, lever: "network.network_beta" } },
});
const CALIBRATED = params({ schema_version: 2, disease: { p_death: 0.01 }, run: { calibration: { cases: [3, 9, 20, 41, 60], deaths: [0, 1, 1, 2, 4], death_reporting_rate: 0.8, death_delay_days: 10, case_delay_days: 3, reporting_rate: 0.3, start_day: 14, fit_seed: true } } });
const LIBRARY = params({ schema_version: 2, disease: { library: "covid", r0_target: 2.5 } });
const AREAS = { parameters: en.parameters, quantities: en.quantities, interventions: en.interventions };
/** Words a language writes as English does, where they are a part of an entry of the areas: each with why. */
const SAME_WORDS: Partial<Record<(typeof OTHERS)[number], string[]>> = {
  es: ["gamma"], // "distribución gamma": the distribution's name, which English writes alone (quantities.distributions.gamma)
  fr: [
    "contacts", // "Contacts par jour": the French word, which English writes in "Market contacts" (interventions.otherContacts)
    "gamma", // "loi gamma": the distribution's name, which English writes alone (quantities.distributions.gamma)
  ],
};
/** The English of the areas a page in `locale` must not show. */
const englishOfAreas = (locale: (typeof OTHERS)[number]) => englishOf(locale, AREAS).filter((words) => !SAME_WORDS[locale]?.includes(words));
/** The dotted key of a row's label: a library value's by its name, any other row's by its id. */
const labelKey = (id: string) => (id.startsWith("library_") ? `parameters.library.${id.slice("library_".length)}` : `parameters.rows.${id}`);

/** A compartmental run with replicates it does not use. */
const COMPARTMENTAL = params({ schema_version: 2, run: { n_replicates: 3, solver: "ode" } });

describe("the rows in every language (multi-language stage 2)", () => {
  it.each(OTHERS)("in %s, every row of every model and network, shown or not, has no English sentence of the areas it is built from", (locale) => {
    const t = catalogueFor(locale);
    const english = englishOfAreas(locale);
    for (const model of MODELS) {
      for (const network of NETWORKS) {
        const p = everyRow(model, network);
        const groups = parameterGroups(t, p, { "disease.beta": "user", "disease.dur_inf.mean_days": "reference" }, { "disease.dur_inf.mean_days": "Clinical Overview of Measles (2026)" });
        const text = readable(groups).join("\n");
        expect(englishShown(text, english), `${model} on ${network}\n\n${text}`).toEqual([]);
        expect(text, `${model} on ${network}`).not.toMatch(/undefined|NaN|null|\[object/);
        // the same rows as in English, each under its own label in this language, unless the language may keep the English
        const own = groups.flatMap((g) => g.rows);
        const theirs = parameterGroups(en, p).flatMap((g) => g.rows);
        expect(own.map((row) => row.id)).toEqual(theirs.map((row) => row.id));
        for (const row of own.filter((row) => !SAME_AS_ENGLISH[locale]?.includes(labelKey(row.id)))) expect(row.label, row.id).not.toBe(theirs.find((r) => r.id === row.id)!.label);
      }
    }
  });

  it.each(OTHERS)("in %s, writes a calibration, a fit's lever, an unused number of replicates and the run's solver in the language", (locale) => {
    const t = catalogueFor(locale);
    const english = englishOfAreas(locale);
    const value = (p: SimParams, id: string) => parameterGroups(t, p).flatMap((g) => g.rows).find((row) => row.id === id)!.value;
    const calibrated = value(CALIBRATED, "calibrated_to");
    expect(calibrated).toContain(t.parameters.calibration.series.both);
    expect(calibrated).toContain(t.parameters.calibration.fitted.seed);
    expect(englishShown(calibrated, english), calibrated).toEqual([]);
    expect(value(COMPARTMENTAL, "replicates")).toBe(t.parameters.values.replicatesUnused(3));
    expect(value(COMPARTMENTAL, "agents")).toBe(t.parameters.values.noAgents);
    expect(value(everyRow("sir", "random"), "fitted_to")).toContain(t.parameters.levers.network_beta);
    expect(value(COMPARTMENTAL, "solver")).toBe(t.parameters.solvers.ode);
    expect(value(everyRow("sir", "hybrid"), "solver")).toBe(t.parameters.values.needed(t.parameters.solvers.abm));
    expect(value(params({}), "solver")).toBe(t.parameters.values.notChosen);
    for (const id of ["fitted_to", "calibrated_to"]) expect(englishShown(value(params({}), id), english)).toEqual([]);
  });

  it.each(OTHERS)("in %s, names a library model's own values by their names, in the language's units", (locale) => {
    const t = catalogueFor(locale);
    const rows = parameterGroups(t, LIBRARY)[0].rows;
    const model = libraryModel("covid")!;
    for (const par of model.parameters) expect(rows.find((row) => row.id === `library_${par.name}`)).toMatchObject({ label: t.parameters.library[par.name as keyof typeof t.parameters.library], value: libraryValueText(t, model, par) });
    expect(rows.find((row) => row.id === "model")?.value).toBe(t.parameters.libraryModels.covid);
    const text = readable(parameterGroups(t, LIBRARY)).join("\n");
    expect(englishShown(text, englishOfAreas(locale)), text).toEqual([]);
    expect(libraryValueText(t, model, model.parameters.find((par) => par.name === "dur_exp")!)).toBe(t.quantities.units.days(3.3));
    expect(libraryValueText(t, model, model.parameters.find((par) => par.name === "dur_sym")!)).toContain(t.parameters.libraryUnits.days);
  });

  it("names a library value the catalogue does not know by the file's English label, and a unit it does not know as it is", () => {
    const model = libraryModel("covid")!;
    const unknown = { name: "rel_new", label: "Something new", unit: "weeks", by_age: false, values: [2] };
    for (const locale of OTHERS) {
      expect(libraryLabel(catalogueFor(locale), unknown)).toBe("Something new");
      expect(libraryValueText(catalogueFor(locale), model, unknown)).toBe("2 weeks");
      const t = catalogueFor(locale);
      const byAge = t.quantities.list(model.age_groups.map((group, i) => t.parameters.libraryByAge(group, i + 1)));
      expect(libraryValueText(t, model, { ...unknown, by_age: true, values: [1, 2, 3, 4, 5, 6] })).toBe(t.parameters.inUnit(byAge, "weeks"));
    }
    expect(libraryLabel(en, model.parameters[0])).toBe(model.parameters[0].label);
    expect(libraryValueText(en, model, model.parameters.find((par) => par.name === "dur_sym")!)).toBe("0-4: 7, 5-14: 7, 15-34: 7.1, 35-59: 6.9, 60-79: 6.8, 80+: 6.8 (days)");
  });

  it("names the library model and its values in English as the file does, so that the file and the catalogue cannot drift apart", () => {
    const models = library.models as Record<string, { label: string; parameters: { name: string; label: string }[] }>;
    expect(Object.keys(en.parameters.libraryModels).sort()).toEqual(Object.keys(models).sort());
    for (const [key, model] of Object.entries(models)) {
      expect(en.parameters.libraryModels[key as keyof typeof en.parameters.libraryModels], key).toBe(model.label);
      expect(Object.keys(en.parameters.library).sort(), key).toEqual(model.parameters.map((par) => par.name).sort());
      for (const par of model.parameters) expect(en.parameters.library[par.name as keyof typeof en.parameters.library], par.name).toBe(par.label);
    }
  });

  it("keeps a row by its id when two labels are the same in a language", () => {
    const t = { ...en, parameters: { ...en.parameters, rows: { ...en.parameters.rows, model: "Same", agents: "Same" } } };
    const rows = defaultRows(t, params({ disease_type: "seir", dur_exp: 5 }));
    expect(rows.filter((row) => row.label === "Same").map((row) => row.id)).toEqual(["model", "agents"]);
  });
});

describe("a calibration as it is set, and its period", () => {
  it("writes the English as before, for the assistant and the report", () => {
    const c = { cases: [3, 9, 20, 41, 60], deaths: [0, 1, 1, 2, 4], death_reporting_rate: 0.8, death_delay_days: 10, case_delay_days: 3, period_days: 7, start_day: 14, reporting_rate: 0.3, fit_reporting_rate: false, fit_seed: true, fit_start: false };
    expect(calibrationSetting(en, c)).toBe("5 weeks of reported cases and deaths from day 14 (133 cases and 8 deaths in all), 30% of infections reported, cases 3 days after infection, 80% of deaths reported, deaths 10 days after the infectious period; also fitted: the seed");
    expect(calibrationSetting(en, { ...c, deaths: null, fit_start: true, fit_seed: false, fit_reporting_rate: true, period_days: 3 })).toBe("5 3-day periods of reported cases (133 in all), cases 3 days after infection; also fitted: the reporting rate, the day the counts start on");
    expect([periodWord(en, 1, false), periodWord(en, 1, true), periodWord(en, 7, false), periodWord(en, 7, true), periodWord(en, 3, false), periodWord(en, 3, true)]).toEqual(["day", "days", "week", "weeks", "3-day period", "3-day periods"]);
  });

  it.each(OTHERS)("in %s, writes it in the language", (locale) => {
    const t = catalogueFor(locale);
    const c = { cases: null, deaths: [0, 1, 1, 2, 4], death_reporting_rate: 1, death_delay_days: 12, period_days: 3, start_day: 0, reporting_rate: 1, fit_reporting_rate: false, fit_seed: false, fit_start: false, fit_death_delay: false };
    const text = calibrationSetting(t, c);
    expect(text).toBe(t.quantities.list([t.parameters.calibration.countsFrom(5, t.parameters.periods.ofDaysPlural(3), t.parameters.calibration.series.deaths, 0, t.parameters.calibration.total.deaths(8)), t.parameters.calibration.deathDelay(12)]));
    expect(englishShown(text, englishOfAreas(locale)), text).toEqual([]);
    expect(periodWord(t, 7, true)).toBe(t.parameters.periods.weeks);
    expect(periodWord(t, 1, false)).toBe(t.parameters.periods.day);
  });
});
