import { z } from "zod";
import { resolved, type ResolvedField } from "@/lib/data/types";
import { unLocationId } from "@/lib/data/unWpp";
import { US_STATE_AGES, stateShares } from "@/lib/data/adminUnits";
import { countryDemographics, sharesFor } from "@/lib/data/countryDemographics";
import { layerProblem } from "./contactSettings";
import { CONTACT_PAIRS, approxR0, recalibrateBeta, validateParams } from "@/lib/sim/params";
import { commaInt, pyRound } from "@/lib/sim/pyformat";
import { NEEDS_CONFIG, errorMessage, errorOutcome, inBoth, notesLanguage, paramWarnings, recordSources, scenarioDisease } from "./shared";
import { defaultStartView, scalingPopulation } from "@/lib/sim/units";
import { populationView } from "./population";
import { chosenSources, pruneReferences, scenarioReferences, scenarioSources, valueSources } from "./sources";
import { carryOverScenario, type ToolDeps, type ToolOutcome } from "./types";
import { countryName } from "@/lib/client/format";
import { en, type Catalogue } from "@/lib/i18n/catalogue/en";

export const FetchDemographicsInput = z.strictObject({ country_iso3: z.string() });
export type FetchDemographicsArgs = z.infer<typeof FetchDemographicsInput>;

const isRecord = (v: unknown): v is Record<string, number> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Citations of the bundled tables (Part 2, section 10); "bundled" marks them for the parameter sources. */
export const BUNDLED_PYRAMID = "UN World Population Prospects 2024, population by single year of age, medium variant (bundled table)";
export const BUNDLED_HOUSEHOLDS = "UN DESA Population Division, Household Size and Composition 2026 (bundled table)";
export const BUNDLED_MATRICES = "Prem et al., synthetic contact matrices by setting, 2021 (177 countries) and 2017 (10 more), from Starsim's data (bundled table)";

/** Ported from epichat/agent.py fetch_demographics; the CSV fallback is the sim service's route. */
export async function fetchDemographics(input: FetchDemographicsArgs, deps: ToolDeps): Promise<ToolOutcome> {
  const scenario = deps.scenario;
  if (!scenario.params) return errorOutcome(NEEDS_CONFIG);
  const iso3 = input.country_iso3.trim().toUpperCase();
  // a reduction on one setting runs on the country's own contacts: a place without a matrix cannot take it over (review)
  const onSetting = scenario.params.interventions.find((i) => i.type === "contact_reduction" && i.layer !== "all");
  if (onSetting && scenario.params.network.network_type !== "hybrid" && !countryDemographics(iso3)?.contacts) {
    return errorOutcome(`FETCH ERROR: nothing was applied. The scenario reduces ${onSetting.layer} contacts, which needs the country's own contact matrix, and none exists for ${iso3}. Remove that reduction or change it to layer all first, then fetch again.`);
  }
  try {
    let fields: ResolvedField[] = [];
    let source: "un_wpp" | "sim_fallback" = "un_wpp";
    const locationId = unLocationId(iso3);
    if (locationId) fields = await deps.adapters.unWpp({ source: "un_wpp", indicators: [55, 59, 71, 49], locationId });
    if (fields.length === 0) {
      const demo = await deps.sim.demographicsFallback(iso3);
      if (!demo) throw new Error(`No demographic data found for ${iso3} in UN WPP, WHO Mortality Database, or World Bank Data360`);
      fields = [resolved("birth_rate", demo.birth_rate, demo.source), resolved("death_rate", demo.death_rate, demo.source)];
      source = "sim_fallback";
    }

    const before = scenario.params;
    const r0Before = approxR0(before);
    // round-1 spec 1: a household size set in the conversation stays; the fetch says it kept it
    const userHousehold = valueSources(before, scenario, scenarioDisease(scenario, deps))["network.household_size"] === "user";
    const base = structuredClone(before) as unknown as Record<string, unknown>;
    const network = base.network as Record<string, unknown>;
    const demographics = base.demographics as Record<string, unknown>;
    const applied: Record<string, unknown> = {};
    // the note on the contact matrix, written in the language it is given: English in `applied`, the person's in the payload
    let matrixNote: ((t: Catalogue) => string) | null = null;
    // a library disease mixes with no network and takes the country's ages from its people, so the network stays random
    const library = before.disease.library !== null;
    for (const f of fields) {
      if (f.field === "age_distribution_pct" && isRecord(f.value)) {
        if (network.network_type === "random" && !library) network.network_type = "age_structured";
        demographics.age_pct_under18 = f.value["0-17"];
        demographics.age_pct_18_64 = f.value["18-64"];
        demographics.age_pct_over65 = f.value["65+"];
        applied.age_structure_pct = f.value;
      } else if (f.field === "total_population") {
        scenario.totalPopulation = Math.trunc(Number(f.value));
        applied.total_population = scenario.totalPopulation;
      } else if (f.field === "birth_rate" || f.field === "death_rate") {
        demographics[f.field] = f.value;
        demographics.use_demographics = true;
        applied[f.field] = f.value;
      }
    }
    // Part 2, 5.3, 5.4, 6.1: the bundled tables, so the panel, the R0 and the builder agree on the ages, the household size and the matrix.
    const bundled = countryDemographics(iso3);
    if (bundled) {
      const shares = sharesFor(bundled, Number(demographics.demographics_year ?? 2024));
      if (shares) {
        [demographics.age_pct_under18, demographics.age_pct_18_64, demographics.age_pct_over65] = shares;
        demographics.age_source = "un_wpp";
        if (network.network_type === "random" && !library) network.network_type = "age_structured";
        const ages = { "0-17": shares[0], "18-64": shares[1], "65+": shares[2] };
        applied.age_structure_pct = ages;
        applied.age_source = "un_wpp";
        fields = [...fields.filter((f) => f.field !== "age_distribution_pct"), resolved("age_distribution_pct", ages, BUNDLED_PYRAMID)];
      }
      if (bundled.household_size !== null && userHousehold) {
        applied.household_size_kept = network.household_size;
      } else if (bundled.household_size !== null) {
        network.household_size = bundled.household_size;
        applied.household_size = bundled.household_size;
        fields.push(resolved("household_size", bundled.household_size, BUNDLED_HOUSEHOLDS));
      }
      if (bundled.contacts) {
        network.contacts = Object.fromEntries(CONTACT_PAIRS.map((k, i) => [k, bundled.contacts![i]]));
        const tag = `${bundled.contacts_study ?? "prem_2021"}:${iso3}`;
        network.contacts_source = tag;
        applied.contact_matrix = tag;
        fields.push(resolved("contact_matrix", tag, BUNDLED_MATRICES));
      } else {
        // network audit, 2026-12-07: 50 places have no synthetic matrix, and the fetch said nothing
        // and a matrix fetched for another country does not stay under this one's name (review)
        const other = /^prem_(?:2021|2017):([A-Z]{3})$/.exec(String(network.contacts_source ?? ""));
        if (other && other[1] !== iso3) {
          delete network.contacts;
          network.contacts_source = "polymod_default";
          // English names the other country by its code, as it always has
          const was = other[1];
          matrixNote = (t) => t.notes.noMatrix.backToDefault(t.locale === "en" ? was : countryName(t, was));
        } else {
          const byHand = network.contacts_source === "user";
          matrixNote = (t) => (byHand ? t.notes.noMatrix.keptByHand : t.notes.noMatrix.keptDefault);
        }
        applied.contact_matrix_note = matrixNote(en);
      }
    }
    // Place data: a US state keeps its own ages (the Census's) when its country's data is fetched; the contacts stay national
    const own = scenario.area && (scenario.area.countryIso3 ?? iso3).toUpperCase() === iso3 ? stateShares(iso3, scenario.area.name) : null;
    if (own) {
      [demographics.age_pct_under18, demographics.age_pct_18_64, demographics.age_pct_over65] = own;
      demographics.age_source = "shares";
      const ages = { "0-17": own[0], "18-64": own[1], "65+": own[2] };
      applied.age_structure_pct = ages;
      applied.age_source = "us_census_state";
      fields = [...fields.filter((f) => f.field !== "age_distribution_pct"), resolved("age_distribution_pct", ages, US_STATE_AGES)];
    }
    demographics.country = iso3;
    const validated = validateParams(base);
    if (!validated.ok) throw new Error(validated.error);
    const unsettled = layerProblem(validated.params);
    if (unsettled) throw new Error(unsettled);
    let params = validated.params;
    if (params.network.network_type !== before.network.network_type) applied.network_type = params.network.network_type;
    if (Math.abs(approxR0(params) - r0Before) > 1e-9 * Math.max(1, r0Before)) {
      // The network, its matrix or the shares changed what R0 a beta implies; hold the R0 the user confirmed when the new network can carry it.
      const held = recalibrateBeta(params, r0Before, before);
      if (held.disease.beta !== params.disease.beta) {
        params = held;
        applied.beta_recalibrated_to_hold_r0 = pyRound(r0Before, 2);
      } else {
        applied.r0_unreachable_on_new_network = pyRound(r0Before, 2);
      }
    }
    // final review 6: an area belongs to its country; data for another country clears it (a new scenario after a run, as configure does)
    if (scenario.area?.countryIso3 && scenario.area.countryIso3.toUpperCase() !== iso3) {
      if (scenario.hasRun) {
        carryOverScenario(scenario, scenarioDisease(scenario, deps));
        deps.onScenarioStart();
      }
      scenario.area = null;
      applied.area_cleared = true;
    } else if (scenario.area && !scenario.area.countryIso3) {
      scenario.area = { ...scenario.area, countryIso3: iso3 };
    }
    scenario.params = params;
    scenario.countryIso3 = iso3;
    const larger = scenario.area && scenario.totalPopulation && scenario.area.population > scenario.totalPopulation ? { area: scenario.area, country: scenario.totalPopulation } : null;
    // the assistant reads these in English; the payload keeps the person's
    const { told: warnings, shown } = inBoth(deps, (t) => [
      ...paramWarnings(t, scenario, params, deps),
      ...(larger ? [t.notes.areaLarger(larger.area.name, larger.area.population, countryName(t, iso3), larger.country)] : []),
    ]);
    const note = matrixNote;
    const shownApplied = note && deps.texts.locale !== "en" ? { ...applied, contact_matrix_note: note(deps.texts) } : applied;
    // review of the place data: the ages have one source, the one this fetch applied (a state's entry does not outlive a fetch for another country)
    if (fields.some((f) => f.field === "age_distribution_pct")) scenario.dataSources = scenario.dataSources.filter((f) => f.field !== "age_distribution_pct");
    const citations = recordSources(scenario, fields);
    pruneReferences(scenario);                                        // a fetch can change what a chosen reference stood on (the network, say)
    const approx_r0 = pyRound(approxR0(params), 2);
    // round-1 spec 1: the country's total is recorded, and an area's population is what counts are scaled to
    const area = scenario.area ? `Area population kept: ${commaInt(scenario.area.population)} (${scenario.area.name}); counts are scaled to it, not to the country's total.` : undefined;
    return {
      // review, 2026-12-15: the population set here is what makes the default share too many people for a compartmental run
      content: JSON.stringify({ applied, approx_r0, warnings, citations, ...(area ? { area } : {}), ...defaultStartView(params, scalingPopulation(scenario)) }),
      payload: { kind: "data", source, iso3, applied: shownApplied, citations, warnings: shown, ...notesLanguage(deps), approx_r0, params, population: populationView(scenario), sources: scenarioSources(scenario, deps), ...(scenarioReferences(scenario) ? { references: scenarioReferences(scenario) } : {}), chosen: chosenSources(scenario) },
    };
  } catch (error) {
    return errorOutcome(`FETCH ERROR: ${errorMessage(error)}`);
  }
}
