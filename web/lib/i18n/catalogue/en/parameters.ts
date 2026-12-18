import type { ViewRowId } from "../../../client/format";
import type { GroupId, SourceTag, SpecRowId } from "../../../client/parameters";
import type { INTERVENTION_TYPES } from "../../../sim/params";
import { commaInt, fmtValue } from "../../../sim/pyformat";
import { plural } from "../../plural";

// The Dashboard's Scenario and Parameters sections (lib/client/format.ts configurationRows, scenarioRows, populationRow;
// lib/client/parameters.ts), a run's "Effective parameters" in the Runs section, and a calibration as it is set
// (lib/sim/calibration.ts). The report and what the assistant reads take the same builders with this English catalogue. A
// share (`share`) is already written as a percentage (quantities.units.percentage), a factor (`factor`) as "×1.5".
export const parameters = {
  /** The Parameters section before any scenario. */
  empty: "The exact values a run will use appear here once a scenario is set up.",
  /** The Parameters section of a scenario stored before the payloads carried its parameters. */
  notRecorded: "This scenario's parameters were not recorded; they appear after the next change or run.",
  /** At the top of the section; `introWithTags` when the values carry tags of where they came from. */
  intro: "The values the next run uses; after a run, the values it used.",
  introWithTags: "The values the next run uses; after a run, the values it used. The tag after a value says where it came from.",
  /** The five groups: a heading each, and what the group's list is of, read by a screen reader after "Show all". */
  groups: {
    disease: { title: "Disease", about: "disease parameters" },
    network: { title: "Contact network", about: "contact network parameters" },
    demographics: { title: "Demographics", about: "demographics parameters" },
    interventions: { title: "Interventions", about: "interventions parameters" },
    run: { title: "Run", about: "run parameters" },
  } satisfies Record<GroupId, { title: string; about: string }>,
  noInterventions: "No interventions.",
  /** Under a group's rows, the button that shows the rest: how many rows the group has in all. */
  showAll: (rows: number) => `Show all (${commaInt(rows)})`,
  /** Not shown: read by a screen reader before each tag, with the space that parts it from the tag. */
  sourceOfTag: "source: ",
  /** Where a value came from, a small tag after it. */
  sourceTags: {
    database: "database",
    fetched: "fetched",
    default: "default",
    assumption: "assumption",
    chat: "set in chat",
    run: "set by the run",
    reference: "reference",
  } satisfies Record<SourceTag, string>,
  /** The rows of the Parameters section, by their id. */
  rows: {
    r0: "R₀ (approx.)",
    model: "Model",
    transmission_rate: "Transmission rate (β)",
    infectious_period: "Infectious period",
    exposed_period: "Exposed period",
    immunity_duration: "Immunity duration",
    death_probability: "Death probability",
    fatality_by_age: "Fatality by age",
    asymptomatic_share: "Asymptomatic share",
    asymptomatic_transmission: "Asymptomatic transmission",
    presymptomatic_transmission: "Presymptomatic transmission",
    susceptibility_variation: "Variation in susceptibility",
    susceptibility_by_age: "Susceptibility by age",
    immunity_waning: "Immunity waning",
    immunity_boost: "Immunity boost",
    initial_infections: "Initial infections",
    imported_cases: "Imported cases",
    initially_immune: "Initially immune",
    past_infection: "Immune from past infection",
    contact_network: "Contact network",
    contacts_per_day: "Contacts per day",
    contacts_distribution: "Contacts distribution",
    contact_duration: "Contact duration",
    network_multiplier: "Network transmission multiplier",
    contact_matrix: "Contact matrix",
    household_size: "Household size",
    layers: "Layers",
    school_and_work_ages: "School and working ages",
    births_and_deaths: "Births and deaths",
    age_structure: "Age structure",
    country: "Country",
    auto_demographics: "Fill demographics from the country",
    demographics_year: "Demographics year",
    demographics_source: "Demographics source",
    age_source: "Age source",
    agents: "Agents",
    duration: "Duration",
    replicates: "Replicates",
    solver: "Run as",
    random_seed: "Random seed",
    fitted_to: "Fitted to",
    calibrated_to: "Calibrated to",
  } satisfies Record<SpecRowId, string>,
  /** The values of a Starsim library model (data/library_models.json), by the parameter's name; one not named here keeps the file's English. */
  library: {
    rel_sus: "Susceptibility, relative to adults",
    rel_trans_asym: "Infectiousness of people without symptoms, relative to the transmission rate",
    rel_trans_sym: "Infectiousness of people with symptoms, relative to the transmission rate",
    dur_exp: "Mean time from infection to being infectious",
    dur_ins: "Mean time without symptoms",
    dur_sym: "Mean time with symptoms",
    dur_sev: "Mean time with severe disease",
    dur_crit: "Mean time with critical disease",
    p_sym: "Fraction of people without symptoms who go on to have symptoms",
    p_sev: "Fraction of symptomatic cases that become severe",
    p_crit: "Fraction of severe cases that become critical",
    p_death: "Fraction of critical cases who die",
  },
  /** A library model's name, by its key; one not named here keeps the file's English. */
  libraryModels: { covid: "COVID-19 (Starsim library)" },
  /** A library value's unit alone, after values by age group; a unit not named here is shown as it is. */
  libraryUnits: { days: "days" },
  /** One age group's value of a library model; `values` are these, joined by quantities.phrases, and `unit` is one of libraryUnits. */
  libraryByAge: (group: string, value: number) => `${group}: ${fmtValue(value)}`,
  inUnit: (values: string, unit: string) => `${values} (${unit})`,
  /** The three age groups of EpiChat's own structures, as they stand in a row's value and in the contact matrix. */
  ageGroups: { children: "children", adults: "adults", elderly: "elderly" },
  /** How Starsim ran a scenario, in plain words for every reader. */
  solvers: { ode: "a compartmental model", abm: "agents (simulated people)" },
  /** What a fit moved to reach its target, by the lever. */
  levers: { beta: "the transmission rate", network_beta: "the network multiplier", rel_sus_cv: "the variation in susceptibility", behavior_response: "the behaviour response" },
  /** Where the ages came from, by the age source. */
  ageSources: {
    default: "Starsim's default ages",
    shares: "the three shares",
    un_wpp: "UN WPP 2024 pyramid",
    /** A US state's ages, from the Census Bureau's estimates: English shows the code, as it did before it was named here (the owner may reword it). */
    us_census_state: "us_census_state",
  },
  /** How many contacts a person has each day, by the distribution's name. */
  contactsDistributions: { poisson: "Poisson", constant: "constant" },
  /** The hybrid network's layers, in the first column of its table. */
  layers: { household: "Household", school: "School", work: "Workplace", community: "Community" },
  layerColumns: { layer: "Layer", contacts: "Contacts per day", transmissibility: "Transmissibility" },
  /** The words of the rows' values. */
  values: {
    notSet: "not set",
    none: "none",
    yes: "yes",
    no: "no",
    sameForEveryAge: "same for every age",
    /** One group's value: an age group (ageGroups) with its share or factor; the groups are joined by quantities.phrases. */
    perGroup: (group: string, value: string) => `${group} ${value}`,
    ofSymptomatic: (share: string) => `${share} of symptomatic`,
    ofInfectious: (share: string) => `${share} of the infectious value`,
    /** The coefficient of variation of susceptibility. */
    cv: (cv: number) => `CV ${fmtValue(cv)}`,
    ofPeopleUnder: (share: string, age: number) => `${share} of people under ${fmtValue(age)}`,
    ofPeopleFrom: (share: string, age: number) => `${share} of people ${fmtValue(age)} and over`,
    /** `immune` is the row's value before (a share, or ofPeopleFrom); `everyone` the share of everyone immune at the start. */
    withVaccination: (immune: string, everyone: string) => `${immune} (with vaccination, ${everyone} of everyone immune at the start)`,
    withVaccinationAbout: (immune: string, everyone: string) => `${immune} (with vaccination, about ${everyone} of everyone immune at the start)`,
    freshContacts: "a fresh contact every day",
    /** The contact matrix's top left corner: its rows are people of a group, its columns the groups they meet. */
    matrixCorner: "a person among / contacts a day with",
    /** The contact matrix in one line: its source, then each group's contacts (perGroup), then the groups met, in the columns' order ("children / adults / elderly"). */
    matrix: (source: string, rows: string[], groups: string) => `${source}: ${rows.join(", ")} a day with ${groups}`,
    layersContacts: (school: number, work: number, community: number) => `school ${fmtValue(school)}, work ${fmtValue(work)}, community ${fmtValue(community)} contacts a day`,
    /** The household's contacts, in the layers' table: everyone in it. */
    wholeHousehold: "the household",
    /** Each layer in one line, its contacts a day and its transmissibility; the layers are joined by `parts`. */
    layerLine: {
      household: (factor: string) => `household ${factor}`,
      school: (contacts: number, factor: string) => `school ${fmtValue(contacts)} a day ${factor}`,
      work: (contacts: number, factor: string) => `workplace ${fmtValue(contacts)} a day ${factor}`,
      community: (contacts: number, factor: string) => `community ${fmtValue(contacts)} a day ${factor}`,
    },
    /** Parts that are lists of their own: the layers in one line, and in the report a run's interventions. */
    parts: (items: string[]) => items.join("; "),
    schoolAndWorkAges: (schoolFrom: number, schoolTo: number, workFrom: number, workTo: number) =>
      `school ${fmtValue(schoolFrom)} to ${fmtValue(schoolTo)}, work ${fmtValue(workFrom)} to ${fmtValue(workTo)}`,
    /** `deaths` is written in its unit (quantities.units["per 1,000 per year"]); the births are in the same unit. */
    birthsAndDeaths: (births: number, deaths: string) => `${fmtValue(births)} and ${deaths}`,
    notModelled: "not modelled",
    replicatesUnused: (replicates: number) => `${fmtValue(replicates)} (not used: a compartmental run has no chance in it, so it runs once)`,
    /** The agents of a compartmental run, in the Parameters and Scenario sections and the report. */
    noAgents: "not used: a compartmental run is on the whole population",
    /** `solver` is solvers.abm. */
    needed: (solver: string) => `${solver}, which this scenario needs`,
    notChosen: "not chosen yet",
    /** A run with no random seed set runs as seed 1. */
    seedNotSet: "1 (not set)",
    /** `fit` is quantities.fit's sentence; `lever` one of levers. */
    fittedBy: (fit: string, lever: string) => `${fit} by moving ${lever}`,
    notFitted: "not fitted",
    notCalibrated: "not calibrated",
  },
  /** A calibration as it is set: "20 weeks of reported cases from day 0 (4,512 in all), 30% of infections reported; also fitted: the seed". */
  calibration: {
    /** `period` is periods.weeks, periods.days or periods.ofDaysPlural; `series` one of series; `total` one of total. */
    counts: (counts: number, period: string, series: string, total: string) => `${commaInt(counts)} ${period} of ${series} (${total} in all)`,
    countsFrom: (counts: number, period: string, series: string, day: number, total: string) => `${commaInt(counts)} ${period} of ${series} from day ${day} (${total} in all)`,
    series: { cases: "reported cases", deaths: "reported deaths", both: "reported cases and deaths" },
    total: {
      cases: (cases: number) => commaInt(cases),
      deaths: (deaths: number) => `${commaInt(deaths)} deaths`,
      both: (cases: number, deaths: number) => `${commaInt(cases)} cases and ${commaInt(deaths)} deaths`,
    },
    infectionsReported: (share: string) => `${share} of infections reported`,
    caseDelay: (days: number) => `cases ${fmtValue(days)} ${plural("en", days, { one: "day", other: "days" })} after infection`,
    deathsReported: (share: string) => `${share} of deaths reported`,
    deathDelay: (days: number) => `deaths ${fmtValue(days)} ${plural("en", days, { one: "day", other: "days" })} after the infectious period`,
    /** `setting` is the calibration as it is set, its parts joined by quantities.phrases; `fitted` are items of fitted. */
    alsoFitted: (setting: string, fitted: string[]) => `${setting}; also fitted: ${fitted.join(", ")}`,
    fitted: { reporting_rate: "the reporting rate", seed: "the seed", start: "the day the counts start on", death_delay: "the delay of the reported deaths" },
  },
  /** The period a calibration's counts are of: one or several (after a number of counts). */
  periods: {
    day: "day",
    days: "days",
    week: "week",
    weeks: "weeks",
    ofDays: (days: number) => `${fmtValue(days)}-day period`,
    ofDaysPlural: (days: number) => `${fmtValue(days)}-day periods`,
  },

  /** The Scenario section before any scenario. */
  scenarioEmpty: "The outbreak you describe appears here: the disease, the place, the population and any interventions.",
  /** The rows of the Scenario section, and of the report's "What was modelled", by their id. */
  scenario: {
    disease: "Disease",
    model: "Model",
    country: "Country",
    population: "Population",
    agents: "Agents",
    duration: "Duration",
    r0: "R₀ (approx.)",
    infectious_period: "Infectious period",
    exposed_period: "Exposed period",
    interventions: "Interventions",
    fitted_to: "Fitted to",
    calibrated_to: "Calibrated to",
    ran_as: "Ran as",
  } satisfies Record<ViewRowId, string>,
  /** The kinds of intervention in the Scenario section's list; English has shown each by its name in the code. */
  interventionTypes: {
    vaccine: "vaccine",
    treatment: "treatment",
    seasonality: "seasonality",
    contact_reduction: "contact_reduction",
    transmission_reduction: "transmission_reduction",
    behavior_response: "behavior_response",
    testing: "testing",
    isolation: "isolation",
  } satisfies Record<(typeof INTERVENTION_TYPES)[number], string>,
  /** EpiChat's own words in a population's place and source (lib/tools/population.ts); a source's own title stays as it is. */
  populationView: { user: "you set it", countryTotal: "the country's total", country: "the country", source: "Source" },

  /** A run's card in the Runs section: its parameters, closed under this heading. */
  effective: "Effective parameters",
  /** In place of a run's parameters stored before today's bounds. */
  stale: "This run's parameters were stored in a form that can no longer be listed.",
  /** The last line of a run's parameters: the people the run stands for, and how many each agent stands for. */
  runPopulation: "population",
  populationAndScale: (people: number, scale: number) => `${fmtValue(people)} (scale ${fmtValue(scale)})`,
  /** Under a run's numbers in the conversation; `solver` is one of solvers. */
  ranAs: (solver: string) => `Ran as ${solver}.`,
};
