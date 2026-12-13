import type Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod";
import { MEMORY_KINDS } from "@/lib/enums";
import { ConfigureSimulationInput, configureSimulation } from "./configureSimulation";
import { DescribeParametersInput, MODULES, TIERS, describeParameters } from "./describeParameters";
import { FetchDemographicsInput, fetchDemographics } from "./fetchDemographics";
import { FetchHealthSystemInput, fetchHealthSystem } from "./fetchHealthSystem";
import { FetchVaccinationCoverageInput, fetchVaccinationCoverage } from "./fetchVaccinationCoverage";
import { LookupDiseaseInput, lookupDisease } from "./lookupDisease";
import { RememberInput, remember } from "./remember";
import { RunSimulationInput, runSimulation } from "./runSimulation";
import { WriteReportInput, writeReport } from "./writeReport";
import { errorMessage } from "./shared";
import type { ToolDeps, ToolOutcome } from "./types";

const num = (description: string) => ({ type: ["number", "null"], description });
const int = (description: string) => ({ type: ["integer", "null"], description });
const str = (description: string) => ({ type: ["string", "null"], description });

/**
 * Tool definitions sent to the model, in the Python agent's order. Part of the
 * cached prompt prefix: keep the order fixed and never put per-request values
 * in it. Descriptions are the Python docstrings verbatim.
 */
export const TOOLS: Anthropic.Beta.BetaTool[] = [
  {
    name: "configure_simulation",
    description:
      "Create or update the validated simulation configuration.\n\nCall this whenever the user specifies or changes any setting, passing\nonly the fields that changed — earlier settings are preserved. Pass\nr0 to have beta calibrated deterministically to that R0. Any other\nparameter goes in advanced, keyed by its registry path (call\ndescribe_parameters for the paths, bounds and units); the fields and\nthe patch are applied together and validated once. The result reports\nthe validated configuration, what changed, and any literature-range\nwarnings; a CONFIG ERROR result names what to fix.",
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: {
        disease: str('Disease name as the user said it (e.g. "dengue").'),
        country_iso3: str('ISO3 country code (e.g. "BRA").'),
        model: str("Model type: sir, seir, sis, sirs, seirs, or seiar. Leave it out for a database disease unless the user asked for a model: a new scenario then takes the disease's default_model (lookup_disease gives it, with the values it needs)."),
        disease_type: str("Alias of model."),
        library: { type: "string", enum: ["covid", "none"], description: "Run Starsim's library disease in place of EpiChat's model: covid (COVID-19 by age with hospital and intensive care; needs disease covid19 and an r0, in this call or already set). It keeps its own durations and severity, so pass none of model, the durations, fatality_rate or p_asymp with it. none goes back to EpiChat's model. Set it only when the user chose it." },
        n_agents: int("Number of simulated agents. For a run as agents, n_agents × sim_dur_years × n_replicates must stay within the service's cap of 5,000,000 agent-years; a compartmental run is not counted, and uses the whole population itself, not n_agents. At most 1,000,000."),
        sim_dur_years: num("Simulation duration in years."),
        r0: num("Target basic reproduction number; beta is calibrated to it."),
        dur_inf_days: num("Infectious period in days (the mean; a new scenario gets a gamma spread around it)."),
        dur_exp_days: num("Latent (incubation) period in days (seir, seirs, seiar)."),
        dur_immune_days: num("Immunity duration in days (sirs, seirs)."),
        p_death: num("Case fatality ratio as a fraction of 1 (symptomatic cases only in seiar)."),
        p_asymp: num("Asymptomatic fraction (seiar), fraction of 1."),
        seed_fraction: num("Share of agents infected at the start, 0 to 1. Exclusive with seed_count."),
        seed_count: int("Number of people infected at the start (converted to agents at the run's scale). Exclusive with seed_fraction."),
        vaccine_coverage: num("Vaccine coverage fraction, for people of all ages; adds/updates the\nvaccine intervention."),
        past_infection: {
          type: ["object", "null"],
          description: "The share of people already immune from a past infection at the start, kept apart from vaccination (the two combine as independent: 1 - (1 - vaccinated) x (1 - infected before)). share is a fraction of 1, and is always the user's own figure or a survey's: never your own estimate. For a figure the user gave, pass share alone. For one you found with web_search (a serosurvey) and the user confirmed, pass source_title and source_url too, the address exactly as your search returned it: the Data section then lists it, the Parameters section tags the share with it, and the report cites it. A share of 0 removes it. A change of disease clears the share (the result says past_infection_cleared).",
          properties: { share: { type: "number" }, min_age: { type: ["integer", "null"], description: "The share holds for people of this age and over only (older adults, when a fetched vaccination coverage covers the people under 40); leave out for everyone." }, source_title: { type: ["string", "null"] }, source_url: { type: ["string", "null"] }, year: { type: ["integer", "null"], description: "The year of the survey or its publication." } },
          required: ["share"],
          additionalProperties: false,
        },
        vaccine_start_day: int("Day the vaccination campaign begins. 0 (the\ndefault) means pre-existing immunity at the start rather than\na campaign. Requires vaccine_coverage."),
        treatment_capacity: int("People who can be treated per day; sets it on the treatment intervention, adding one (all cases, at the assumed delay) when there is none."),
        seasonality_scale: num("Seasonal forcing amplitude 0-1; adds/updates\nthe seasonality intervention."),
        network_type: str("Contact network: random (fresh contacts daily), age_structured (three age groups by a contact matrix) or hybrid (households, schools, workplaces, community, with illustrative contacts; agents only). At the same R0 the final size is close on every network."),
        household_size: num("Mean household size for the hybrid network (people)."),
        interventions: {
          type: ["array", "null"],
          description: "A list of intervention entries, each with a type (vaccine, treatment, testing, isolation, seasonality, contact_reduction, transmission_reduction, behavior_response) and its fields: coverage, start_day, end_day, efficacy, kind (routine or campaign), at_age_months (routine vaccination: the age it is given at, 0 for a dose at birth; coverage is then the share of each birth cohort), leaky, age_min, age_max (a campaign's ages), protection_days, capacity (treatments a day), delay_days (treatment: days after becoming infectious before treatment can start; when left out, the earlier treatment's, or else assumed), rel_trans_treated, symptomatic_only (treatment: coverage is the share of cases treated), every_days, sensitivity, specificity (testing: coverage is the share of everyone tested in each round, a round every every_days; the positives are treated, cured with the chance efficacy; isolation: coverage is the share of cases isolated until they recover, from delay_days after becoming infectious, 0 when left out, and efficacy how much isolation cuts what they pass on, 1 for all of it; nobody is cured, and it can stand beside a treatment), scale (seasonality: the amplitude; reductions: the fraction removed, 1 closes a layer), shift or peak_day, layer (household, school, work, community or all; one setting needs the age-structured network with the country's own matrix from fetch_demographics, or the hybrid network). A behavior_response entry (people being careful as cases rise) takes scale (its largest reduction), half_prevalence and memory_days. Each entry replaces the one of the same type (and layer); a routine vaccine and a campaign are kept side by side.",
          items: { type: "object", additionalProperties: true },
        },
        remove_interventions: { type: ["array", "null"], description: "Intervention types to drop, or type:layer for one contact reduction, or vaccine:routine / vaccine:campaign for one of the two vaccine entries.", items: { type: "string" } },
        fit: {
          type: ["object", "null"],
          description: "Fit the run to one outcome the user knows: {target: attack_rate | peak_day | peak_infections (the peak of everyone infected at once, the exposed included, and its day), value, lever?: disease.beta | network.network_beta | disease.rel_sus_cv | behavior_response.scale}; the last two keep R0 and fit an attack rate or a peak size, not a peak day (behavior_response.scale needs a behavior_response entry); attack_rate is a fraction, peak_day a day, peak_infections people when a population is known (else agents). null clears the fit.",
          additionalProperties: true,
        },
        calibration: {
          type: ["object", "null"],
          description: "Fit R0 to reported cases over time before the run (Starsim's own fitting, on a compartmental model: usually a second or two, about 15 more with the 95% interval, up to a minute or two with a country's ages, births and deaths, a behavior response, a treatment capacity, testing or seasonality): {cases: the counts in order, in people, one per period, with 0 for a period with none (4 to 400 of them); period_days (7 for weekly, 1 for daily; default 7); start_day (the day of the run the first period starts on; default 0); reporting_rate (the share of infections that were reported, 0 to 1; default 1); deaths (reported deaths from the disease over the same periods, as many as the cases, beside them or alone; needs p_death above 0, the share of infections that die, which the fit takes as known); death_reporting_rate (the share of the disease's deaths that were reported; default 1); case_delay_days (the model counts a case on the day of infection: the days from infection to the case as reported, 0 to 120, default 0; e.g. the incubation period plus the time from symptoms to a report) and case_delay_sd_days (its spread, optional: a gamma delay; 0 removes it); death_delay_days (the model's deaths fall at the end of the infectious period: the days from then to the death as reported, 0 to 120, default 0; e.g. onset-to-death time minus the infectious period) and death_delay_sd_days (its spread, optional: a gamma delay; 0 removes it); fit_death_delay (true: the mean of that delay is fitted with the R0 from the gap between the cases and the deaths, so it needs both series; its spread stays the share of the mean that death_delay_sd_days over death_delay_days give, or half; death_delay_days passed in the same call is where the search starts, while death_delay_days passed alone later sets the delay and ends its fitting; not beside fit_seed: for counts that begin mid-outbreak fit the start day with it (fit_start), since the first deaths then come from infections before the run; the fit takes about three times as long with the delay fitted); with a delay and a fixed start day, the first periods within the delay of the run's start are left out of the fit (the result says how many), so for counts that begin mid-outbreak fit the start day (fit_start) rather than the seed; fit_reporting_rate (needs cases; for counts that cover the outbreak's fall, or beside deaths: with the seed or the start day fitted too, counts still near their peak cannot tell the rate, and a warning says so), fit_seed (the share infected on day 0), fit_start (the day the counts start on; the run then starts with the seed, which must be the outbreak's first cases in people: seed_count, 1 when not known; a default share that is more people than the first count stands for is set to 1 for you, unless the scenario runs as agents): true to fit that with R0, the seed or the start but not both; interval (default true)}. The run must be long enough to cover the counts. A warning says when the counts rise and come down faster than the model can with nothing in the scenario to turn them (too few of the susceptible people infected by the peak, no intervention within the counts): the fit will be poor, so settle what is missing first. Passing some fields keeps the others (to drop one of two series, end the calibration and set it again); null ends the calibration.",
          additionalProperties: true,
        },
        use_reference: {
          type: ["object", "null"],
          description: "Apply one literature estimate from the Data section's reference list: {parameter, index}, the parameter's database name (r0, incubation_days, infectious_days, fatality_rate, average_contacts_daily, immunity_duration, asymptomatic_fraction) and the number shown in the list. The tool reads the value and the citation from the reference data itself, converts the unit, and records the reference as the value's source; a CONFIG ERROR says what to change first.",
          properties: { parameter: { type: "string" }, index: { type: "integer" }, disease: { type: ["string", "null"], description: "The disease whose list the number came from, as a check: the tool refuses a number from another disease's list." }, value: { type: ["number", "null"], description: "The value that list shows at that number, as a check only; the tool applies the data's own value." } },
          required: ["parameter", "index"],
          additionalProperties: false,
        },
        web_values: {
          type: ["array", "null"],
          description: "Only for a disease the database does not cover, and only after the user confirmed the values you found with web_search: each value with its source. parameter is the database name (r0, incubation_days, infectious_days, fatality_rate, average_contacts_daily, immunity_duration, asymptomatic_fraction); value is in the simulation's unit (days; a fraction of 1 for fatality_rate and asymptomatic_fraction). Pass disease and the model in the same call. source_url is the address of a page your web search returned or you fetched in this conversation, exactly as given. The tool applies each value and records its source: the Dashboard's Data section lists it, the Parameters section tags the value with it, and the report cites it; a CONFIG ERROR says what to change.",
          items: {
            type: "object",
            properties: { parameter: { type: "string" }, value: { type: "number" }, source_title: { type: "string", description: "The title of the page or paper." }, source_url: { type: "string", description: "Its address." }, year: { type: ["integer", "null"], description: "The year it was published." } },
            required: ["parameter", "value", "source_title", "source_url"],
            additionalProperties: false,
          },
        },
        advanced: {
          type: ["object", "null"],
          description: 'Any other parameter by its registry path, for example {"disease.dur_inf.dist": "gamma", "disease.dur_inf.sd_days": 2.4} or {"run.n_replicates": 5}. Applied with the fields above and validated once; a CONFIG ERROR names the path. Interventions are not set here.',
          additionalProperties: true,
        },
        start_new_scenario: { type: ["boolean", "null"], description: "True to begin a new scenario from scratch (a different disease or country) instead of editing the current one. Earlier scenarios are kept for comparison. A change of area does this by itself." },
        solver: { type: ["string", "null"], enum: ["abm", "ode", null], description: "How the scenario runs: abm (agents, simulated individual people) or ode (a compartmental model). Set it when the user picks a mode; a scenario that needs agents runs as agents whatever is set. The result's solver block says what is recommended and why." },
        area: {
          type: ["object", "null"],
          description: "An area smaller than the country (a county, state or city). Pass the name alone first, with country_iso3: a first-level unit (a state, county or province) takes its population, with its source and year, from the bundled place data, and a US state its own ages too. A CONFIG ERROR says when the area is not in the table (a city, a district): then give the population the user stated, or one you found with web_search together with source_title and source_url. A population the user stated always stays theirs. Contacts stay the country's, and so do the ages and the vaccination coverage outside the US states (a US state has its own coverage for measles, rubella, pertussis and polio). After a run, setting or changing the area starts a new scenario with the same settings.",
          properties: {
            name: { type: "string", description: "The area's name, e.g. \"Nairobi County\"." },
            population: { type: ["integer", "null"], description: "The area's population in people." },
            source_title: { type: ["string", "null"], description: "The title of the source you found the population in." },
            source_url: { type: ["string", "null"], description: "The address of that source." },
          },
          required: ["name"],
          additionalProperties: false,
        },
        clear_area: { type: ["boolean", "null"], description: "True to go back to the whole country. After a run, this starts a new scenario with the same settings." },
      },
      required: [],
      additionalProperties: false,
    },
  },
  {
    name: "lookup_disease",
    description:
      'Look up a disease in the curated, citation-backed parameter database.\n\nCall this before configuring a known disease. Each parameter comes\nback with a status: "ok" (a usable consensus value, with\nestimate_range showing how far published estimates spread and\nestimate_extremes naming where each bound came from), "under_review"\n(held back — cite review_note, never invent a number),\n"estimates_only" (citations exist but the database has adopted no\nconsensus value — report the estimates and say there is no agreed\nvalue), or "no_source" (nothing at all in the database). Pass only\n"ok" values to configure_simulation. Covers 16 diseases. A\nmodel_note in the result says how the model only approximates the\ndisease\'s spread; state it to the user.',
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: { disease_name: { type: "string", description: 'Disease name or alias (e.g. "whooping cough").' } },
      required: ["disease_name"],
      additionalProperties: false,
    },
  },
  {
    name: "fetch_demographics",
    description:
      "Fetch real demographics for a country and apply them deterministically.\n\nUses the UN World Population Prospects (live API, offline CSV\nfallback). Automatically applies age structure (switching to an\nage-structured contact network), birth/death rates, and records the\ntotal population for result scaling — you never copy these numbers\nyourself. Switching the network changes the R0 a given beta implies, so\nbeta is back-solved to hold the configured R0; the result reports\napprox_r0 and any literature warnings it now triggers. Call after\nconfigure_simulation, before running.",
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: { country_iso3: { type: "string", description: 'ISO3 country code (e.g. "BRA", "KEN").' } },
      required: ["country_iso3"],
      additionalProperties: false,
    },
  },
  {
    name: "fetch_health_system",
    description:
      "Fetch health-system indicators (World Bank WDI) for a country.\n\nReturns hospital beds, physicians, nurses per 1,000, and UHC\ncoverage. If the simulation has a treatment intervention, its daily\ncapacity is set deterministically from hospital beds scaled to the\nsimulated population. Call after configure_simulation.",
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: { country_iso3: { type: "string", description: 'ISO3 country code (e.g. "BRA").' } },
      required: ["country_iso3"],
      additionalProperties: false,
    },
  },
  {
    name: "fetch_vaccination_coverage",
    description:
      "Fetch reported vaccination coverage (the WHO/UNICEF estimates; polio's Pol3 from the World Bank) for a disease/country. When the scenario's area is a US state, the state's own coverage from CDC's National Immunization Survey-Child is used instead (measles, rubella, pertussis, polio): say that it is the state's figure and name the source.\n\nThe coverage is applied as the immunity people have at the start (the result's applied.applied_vaccine_coverage), unless the scenario already has its own figure for the start (a vaccine_coverage, or a vaccine on day 0). Routine vaccination and a campaign over a window or from a later day are measures of the run and do not stand in for it: fetch the coverage beside them. Only some diseases have\nroutine-immunization indicators; the result says when none exists.",
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: {
        country_iso3: { type: "string", description: 'ISO3 country code (e.g. "BRA").' },
        disease: { type: "string", description: 'Disease name (e.g. "measles").' },
      },
      required: ["country_iso3", "disease"],
      additionalProperties: false,
    },
  },
  {
    name: "run_simulation",
    description:
      "Run the configured Starsim simulation and return the results.\n\nOnly call this after the configuration is complete and the user has\nconfirmed they want to run. Results are scaled to the real\npopulation when demographics were fetched. The result plot is shown\nto the user automatically. The result's diagnostics carry levers: a patch of\nparameter paths, or interventions (entries for configure_simulation's\ninterventions field), or both, often with a label, a ready reply.\n\nWhen the initial cases are fewer than one agent stands for and the run would be as agents, the result is not_run with small_seed: ask the user as it says.",
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: { accept_one_agent_seed: { type: "boolean", description: "True once the user has chosen to keep agents and start with one agent, in answer to a not_run result; pass it on later runs too while configure_simulation still reports small_seed." } },
      required: [],
      additionalProperties: false,
    },
  },
  {
    name: "write_report",
    description:
      "Write the report for the current scenario. Call this when the user asks for a report, or when they accept your offer after interpreting a run. Give the narrative sections only; the report's tables and figures are filled from the stored results, so only the summary states numbers (the headline ones). Name runs by the Runs section's numbers (run_number).\n\nsummary: five to eight sentences for a decision-maker. meaning: what the results show, comparing runs when there are several. limitations: the model's limits and every assumption that came from neither a tool nor the user. next_steps: scenarios worth running and data worth checking. Call it again, with the full text of every section, to produce a new version after changes. Pass runs (the Runs section's numbers) to cover only those runs; omit it for all of this scenario's runs.",
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string", description: "Optional title; the default names the disease, the area or country, the model, and the duration." },
        runs: { type: "array", items: { type: "integer", minimum: 1 }, description: "The Runs section's numbers of the runs to cover, e.g. [3, 5]; omit for every run of this scenario." },
        decisions: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 12, description: "The choices made for this scenario, one per item: the model, the values and where each came from, the run mode, the interventions. Not results, other scenarios or the user's preferences." },
        summary: { type: "string", description: "Five to eight sentences a decision-maker can act on, with the headline numbers." },
        meaning: { type: "string", description: "What the results show; compare runs when there are several. Blank lines separate paragraphs; lines starting with '- ' are bullets." },
        limitations: { type: "string", description: "The model's limits and every illustrative assumption." },
        next_steps: { type: "string", description: "Scenarios worth running and data worth checking." },
      },
      required: ["summary", "meaning", "limitations", "next_steps"],
      additionalProperties: false,
    },
  },
  {
    name: "remember",
    description:
      "Remember something about this participant for future conversations: a role, their situation, a preference about how they like results, a decision they can make, a solution they already use. One short line, in the third person, without their name. Use it when they state such a thing, not for facts about the disease or the scenario. Pass replaces with the exact text of an earlier memory from the About block to update it.",
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: [...MEMORY_KINDS], description: "What kind of thing this is." },
        text: { type: "string", description: "One line, 3 to 200 characters, in the third person." },
        replaces: { type: ["string", "null"], description: "The exact text of the memory this one supersedes, as the About block shows it." },
      },
      required: ["kind", "text"],
      additionalProperties: false,
    },
  },
  {
    name: "describe_parameters",
    description:
      "List the simulation parameters of the current model and contact network (or the defaults before a scenario exists): for each one its path, label, meaning, unit, bounds, current value and where that value came from (user, database, fetch, default, illustrative), what it affects, and the literature range when the disease is known. Call it when the user asks what can be changed or what a parameter means, or when a diagnostic names a parameter, instead of answering from memory. Every path it lists can be set through configure_simulation's fields or its advanced patch; the fields of an intervention entry go in its interventions field. The listing is for the scenario's network: another network's parameters appear once network_type is changed.",
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: {
        module: { type: ["string", "null"], enum: [...MODULES, null], description: "Only this module: disease, network, demographics, run, or interventions (the fields of an intervention entry, which are listed only on request)." },
        tier: { type: ["string", "null"], enum: [...TIERS, null], description: "Only this tier: core, advanced, or expert." },
      },
      required: [],
      additionalProperties: false,
    },
  },
];

type Entry = { schema: z.ZodType; run: (input: never, deps: ToolDeps) => Promise<ToolOutcome> };

const REGISTRY: Record<string, Entry> = {
  configure_simulation: { schema: ConfigureSimulationInput, run: configureSimulation },
  lookup_disease: { schema: LookupDiseaseInput, run: lookupDisease },
  fetch_demographics: { schema: FetchDemographicsInput, run: fetchDemographics },
  fetch_health_system: { schema: FetchHealthSystemInput, run: fetchHealthSystem },
  fetch_vaccination_coverage: { schema: FetchVaccinationCoverageInput, run: fetchVaccinationCoverage },
  run_simulation: { schema: RunSimulationInput, run: runSimulation },
  write_report: { schema: WriteReportInput, run: writeReport },
  remember: { schema: RememberInput, run: remember },
  describe_parameters: { schema: DescribeParametersInput, run: describeParameters },
};

const FAILED = "This tool failed. Tell the user this part is temporarily unavailable.";

/** Validate a tool call from the model and run it, timing it. Never throws. */
export async function executeTool(name: string, input: unknown, deps: ToolDeps, now: () => number = Date.now): Promise<ToolOutcome> {
  const entry = Object.hasOwn(REGISTRY, name) ? REGISTRY[name] : undefined;
  if (!entry) return { content: `Unknown tool "${name}".`, isError: true, payload: { kind: "tool_error", message: `Unknown tool "${name}".` } };
  const parsed = entry.schema.safeParse(input ?? {});
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`);
    return { content: JSON.stringify({ INVALID_INPUT: problems }), isError: true, payload: { kind: "tool_error", message: problems.join("; ") } };
  }
  const started = now();
  let outcome: ToolOutcome;
  try {
    outcome = await entry.run(parsed.data as never, deps);
  } catch (error) {
    // The model gets the generic line; the stored payload and the function log keep the cause.
    console.error(`tool ${name} threw`, error);
    outcome = { content: FAILED, isError: true, payload: { kind: "tool_error", message: errorMessage(error) } };
  }
  const duration_ms = Math.max(0, now() - started);
  return outcome.payload ? { ...outcome, payload: { ...outcome.payload, duration_ms } } : outcome;
}
