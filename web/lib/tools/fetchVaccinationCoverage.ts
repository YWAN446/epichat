import { z } from "zod";
import indicators from "@/data/vaccine_indicators.json";
import stateCoverage from "@/data/us_state_vaccination.json";
import { detectDisease, lookup } from "@/lib/disease/db";
import { isRoutineVaccine, validateParams } from "@/lib/sim/params";
import { NEEDS_CONFIG, errorMessage, errorOutcome, recordSources } from "./shared";
import { VACCINATED_UNDER_AGE, near, pruneReferences, scenarioReferences, scenarioSources } from "./sources";
import type { ResolvedField } from "@/lib/data/types";
import type { ToolDeps, ToolOutcome } from "./types";

export const FetchVaccinationCoverageInput = z.strictObject({ country_iso3: z.string(), disease: z.string() });
export type FetchVaccinationCoverageArgs = z.infer<typeof FetchVaccinationCoverageInput>;

/** Follow-up spec 7.2: the diseases with a routine-immunization indicator, exported from epichat/params/indicators.py. The codes
 *  are the sources' own: UNICEF's WHO/UNICEF estimates (IM_), and the World Bank's Pol3 (WB_HNP_), which UNICEF does not publish. */
export const VACCINE_CODES: Record<string, string[]> = indicators.indicators;

/** A routine-immunization coverage row among the data sources (not the health system's uhc_coverage). */
export const isVaccinationCoverage = (f: { field: string }): boolean => f.field.endsWith("_coverage") && f.field !== "uhc_coverage";
/** Whether a citation is CDC's survey: the figure is a US state's own. */
export const isStateCoverage = (citation: string): boolean => citation.includes(STATE_TABLE_URL);
const STATE_TABLE_URL = "data.cdc.gov";

type StateFigure = { value: number; ci: string; sample: number };
const STATE_TABLE = stateCoverage as unknown as { source: string; url: string; cohort: string; age: string; measures: Record<string, { field: string; label: string }>; states: Record<string, Record<string, StateFigure>> };

/**
 * A US state's own coverage (the owner's decision of 2026-12-05), from CDC's National Immunization Survey-Child: the scenario's
 * area is a state of the bundled table and the survey has the disease's vaccine. Every other area keeps its country's figure.
 */
export function stateCoverageField(scenario: { area: { name: string; countryIso3: string | null } | null }, iso3: string, disease: string): ResolvedField | null {
  const area = scenario.area;
  if (!area || iso3 !== "USA" || area.countryIso3?.toUpperCase() !== "USA") return null;      // an area with no country is not taken for a US state (review)
  const figure = STATE_TABLE.states[area.name]?.[disease];
  const measure = STATE_TABLE.measures[disease];
  if (!figure || !measure) return null;
  const years = STATE_TABLE.cohort.replace("-", " to ");
  return {
    field: measure.field, value: figure.value,
    citation: `Source: CDC, National Immunization Survey-Child (ChildVaxView), ${area.name}, children born ${years}. ${STATE_TABLE.url}`,
    description: `${area.name}: ${measure.label} by the age of ${STATE_TABLE.age} (% of children born ${years}; 95% interval ${figure.ci}, ${figure.sample} children sampled)`,
    alternatives: [],
  };
}

/** One disease's codes, fetched from the source that publishes them; WHO's GHO API, the old source, was retired at the end of 2025. */
async function fetchCoverage(codes: string[], iso3: string, deps: ToolDeps): Promise<{ source: "unicef" | "wb_data360"; fields: ResolvedField[] }> {
  const unicef = codes.filter((c) => c.startsWith("IM_"));
  if (unicef.length > 0) return { source: "unicef", fields: await deps.adapters.unicef({ source: "unicef", indicatorCodes: unicef, locationCode: iso3 }) };
  const worldBank = codes.filter((c) => c.startsWith("WB_HNP_"));
  return { source: "wb_data360", fields: await deps.adapters.wbData360({ source: "wb_data360", indicatorCodes: worldBank, locationCode: iso3, databaseId: "WB_HNP", startYear: 2015 }) };
}

/**
 * Ported from epichat/agent.py fetch_vaccination_coverage. Routine coverage is pre-existing immunity at the start (spec 6.1):
 * disease.initial_immune_frac; when the database carries the vaccine's efficacy it is a day-0 campaign with that efficacy instead (Part 2, 7.4).
 */
export { VACCINATED_UNDER_AGE };

/** A vaccine given on day 0 alone: the coverage people have at the start, not a campaign over a window or from a later day. A
 *  campaign from day 0 with no end day is spread to the end of the run (sim/builder.py), so it is a measure of the run (review). */
const isAtStart = (i: { start_day: number; end_day: number | null }): boolean => i.start_day === 0 && i.end_day === 0;

export async function fetchVaccinationCoverage(input: FetchVaccinationCoverageArgs, deps: ToolDeps): Promise<ToolOutcome> {
  const scenario = deps.scenario;
  if (!scenario.params) return errorOutcome(NEEDS_CONFIG);
  const iso3 = input.country_iso3.trim().toUpperCase();
  try {
    const canonical = detectDisease(input.disease, deps.texts.locale) ?? input.disease.toLowerCase();
    const codes = VACCINE_CODES[canonical];
    if (!codes) return { content: `NO VACCINE INDICATOR: no routine-immunization coverage indicator is available for ${canonical}.` };
    const own = stateCoverageField(scenario, iso3, canonical);
    const { source, fields } = own ? { source: "cdc_nis" as const, fields: [own] } : await fetchCoverage(codes, iso3, deps);
    if (fields.length === 0) return errorOutcome(`FETCH ERROR: no vaccination data returned for ${iso3}`);
    const applied: Record<string, unknown> = Object.fromEntries(fields.map((f) => [f.field, f.value]));
    const cov = fields.find((f) => f.field.endsWith("_coverage"));
    // Review: a figure fetched earlier (the country's, or another state's before the area changed) gives way to this one while the
    // scenario still stands on it; a coverage the user set stays theirs. The earlier figure's rows leave the data sources.
    const earlier = scenario.dataSources.filter(isVaccinationCoverage);
    // The coverage at the start. A vaccine given on day 0 alone is the scenario's own figure for it (the user's, or an earlier
    // fetch's with the database's efficacy). Routine vaccination of the children born during the run, and a campaign over a window
    // or from a later day, are measures of the run: they come on top and are left alone (test run of 2026-12-11: a campaign for
    // the under-fives from day 30 kept the country's coverage out, and everyone started susceptible).
    const campaign = scenario.params.interventions.find((i) => i.type === "vaccine" && !isRoutineVaccine(i)) ?? null;
    const vaccine = campaign && isAtStart(campaign) ? campaign : null;
    const response = campaign && !vaccine ? campaign : null;
    const immune = scenario.params.disease.initial_immune_frac;
    const standsOnEarlier = earlier.some((f) => {
      const was = Math.min(0.99, Number(f.value) / 100);
      return vaccine ? vaccine.start_day === 0 && near(vaccine.coverage, was) : near(immune, was);
    });
    if (cov) scenario.dataSources = scenario.dataSources.filter((f) => !isVaccinationCoverage(f));
    if (cov && ((!vaccine && immune === 0) || standsOnEarlier)) {
      const coverage = Math.min(0.99, Number(cov.value) / 100);
      const entry = (deps.lookupDisease ?? lookup)(canonical);
      const efficacy = entry?.summaries.vaccine_efficacy?.typical;
      let next: Record<string, unknown>;
      // One campaign entry is kept beside the routine one, so with a campaign of the run in that place the coverage is plain
      // immunity at the start (full protection), and the result says the database's efficacy was left out.
      if (typeof efficacy === "number" && efficacy > 0 && efficacy <= 1 && response) applied.vaccine_efficacy_not_applied = efficacy;
      if (typeof efficacy === "number" && efficacy > 0 && efficacy <= 1 && !response && (vaccine || immune === 0)) {
        const kept = (scenario.params.interventions as unknown as Record<string, unknown>[]).filter((i) => i.type !== "vaccine" || isRoutineVaccine(i));
        const interventions = [...kept, { type: "vaccine", kind: "campaign", coverage, start_day: 0, end_day: 0, efficacy }];
        next = { ...scenario.params, interventions };
        applied.applied_vaccine_efficacy = efficacy;
      } else {
        // The figure is the coverage of recent birth cohorts, so it holds for the people under VACCINATED_UNDER_AGE (the owner,
        // 2026-12-07); older people are left to the past-infection share. A refetch keeps the age as it is (one the user changed, or
        // everyone in a scenario saved before the age limit: old scenarios are not migrated); a library
        // disease takes the share for everyone.
        const first = !standsOnEarlier;
        const under = scenario.params.disease.library !== null ? null : first ? VACCINATED_UNDER_AGE : scenario.params.disease.vaccinated_under_age;
        next = { ...scenario.params, disease: { ...scenario.params.disease, initial_immune_frac: coverage, vaccinated_under_age: under } };
        if (under !== null) applied.applied_to_ages_under = under;
      }
      const validated = validateParams(next);
      if (!validated.ok) throw new Error(validated.error);
      scenario.params = validated.params;
      applied.applied_vaccine_coverage = coverage;
    }
    const citations = recordSources(scenario, fields);
    pruneReferences(scenario);                                        // a fetch can change what a chosen reference stood on (the network, say)
    return { content: JSON.stringify({ applied, citations }), payload: { kind: "data", source, iso3, applied, citations, params: scenario.params, sources: scenarioSources(scenario, deps), ...(scenarioReferences(scenario) ? { references: scenarioReferences(scenario) } : {}) } };
  } catch (error) {
    return errorOutcome(`FETCH ERROR: ${errorMessage(error)}`);
  }
}
