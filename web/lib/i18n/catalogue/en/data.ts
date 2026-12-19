import { plural } from "../../plural";
import type { INTERVENTION_TYPES } from "../../../sim/params";
import { commaInt, fmtValue } from "../../../sim/pyformat";
import type { DataPayload } from "../../../tools/types";

// The Dashboard's Data section (lib/client/format.ts describeField, lib/client/references.ts): the literature behind the
// disease, a table at its top whose References open a list of studies; the values from sources the person chose; and each
// fetch of real data, its fields in words with their units. The report and the downloaded script take the same builders
// with this English catalogue. A study's title, notes, country and population, a citation, and a source's stored title stay
// as they are.
export const data = {
  /** The section before the assistant has fetched any data; `nothingFetched` when values from chosen sources are listed above it. */
  empty: "Once the assistant looks up real data, each figure and its source is listed here.",
  nothingFetched: "No data has been fetched for this scenario yet.",
  /** Above the values from literature references and web sources the person chose in the conversation. */
  chosen: "Values from sources you chose",
  /** The source of a fetch of data, by its code; one not named here is shown by its code. */
  sources: {
    un_wpp: "UN World Population Prospects",
    wb_data360: "World Bank Data360",
    unicef: "WHO/UNICEF immunization estimates",
    who_gho: "WHO Global Health Observatory",
    sim_fallback: "Built-in fallback",
    cdc_nis: "CDC National Immunization Survey",
  } satisfies Record<DataPayload["source"], string>,
  /** Each field a fetch can apply, by its key; a key not named here is shown as its own name in words. */
  fields: {
    birth_rate: "Birth rate",
    death_rate: "Death rate",
    total_population: "Country population",
    age_structure_pct: "Age structure",
    network_type: "Contact network",
    beta_recalibrated_to_hold_r0: "Transmission rate recalibrated to hold R₀",
    household_size: "Household size",
    contact_matrix: "Contact matrix",
    age_source: "Age source",
    treatment_capacity: "Treatment capacity",
    applied_treatment_capacity: "Treatment capacity applied",
    uhc_coverage: "UHC service coverage index",
    applied_vaccine_coverage: "Vaccine coverage applied",
    applied_vaccine_efficacy: "Vaccine efficacy applied",
    applied_to_ages_under: "Coverage applied to people under",
    behavior_response_min_factor: "Strongest reduction by the behaviour response",
    fit: "Fit",
    calibration: "Calibration",
    interventions: "Interventions set",
    remove_interventions: "Interventions removed",
    tb_incidence: "TB incidence",
    malaria_incidence: "Malaria incidence",
    hiv_prevalence: "HIV prevalence",
    diabetes_prevalence: "Diabetes prevalence",
    hepb_prevalence: "Hepatitis B prevalence",
    // named as English showed them before they were named here, by their keys in words (the owner may reword them)
    age_distribution_pct: "Age distribution pct",
    household_size_kept: "Household size kept",
    contact_matrix_note: "Contact matrix note",
    r0_unreachable_on_new_network: "R0 unreachable on new network",
    area_cleared: "Area cleared",
    vaccine_efficacy_not_applied: "Vaccine efficacy not applied",
    /** WHO and UNICEF's share of newborns protected against tetanus at birth: not a vaccine's coverage, so it has a name of its own. */
    pab_coverage: "Tetanus, protected at birth (PAB) coverage",
  },
  /** A field's value that is yes or no (Area cleared), as English showed it before. */
  flags: { true: "True", false: "False" },
  /** A field's value in its unit, by the field's key, for the units the quantities area does not have. */
  values: {
    treatment_capacity: (n: number) => `${fmtValue(n)} per 1,000 people`,
    applied_treatment_capacity: (n: number) => `${fmtValue(n)} people a day`,
    uhc_coverage: (n: number) => `${fmtValue(n)} of 100`,
    applied_to_ages_under: (age: number) => `${fmtValue(age)} years`,
    tb_incidence: (n: number) => `${fmtValue(n)} per 100,000 per year`,
    malaria_incidence: (n: number) => `${fmtValue(n)} per 1,000 at risk per year`,
    diabetes_prevalence: (n: number) => `${fmtValue(n)}% of adults`,
  },
  /** WHO's routine-immunization indicators, by the prefix of the field ("mcv1" of "mcv1_coverage"); `vaccineCoverage` names the field. */
  vaccines: {
    bcg: "BCG",
    dtp3: "DTP3",
    polio: "Polio (Pol3)",
    hepb3: "Hepatitis B (HepB3)",
    hib3: "Hib3",
    mcv1: "Measles, first dose (MCV1)",
    mcv2: "Measles, second dose (MCV2)",
    rcv1: "Rubella, first dose (RCV1)",
    pcv3: "Pneumococcal (PCV3)",
    rotac: "Rotavirus",
    hpv: "HPV",
    menga: "Meningococcal A (MenA)",
    yfv: "Yellow fever",
  },
  /** `vaccine` is one of vaccines. */
  vaccineCoverage: (vaccine: string) => `${vaccine} coverage`,
  /** What a run's fit moved, by the lever, at the start of fittedTo. */
  levers: { beta: "Transmission rate", network_beta: "Network multiplier", rel_sus_cv: "Variation in susceptibility", behavior_response: "Behaviour response" },
  /** `lever` is one of levers; `target` one of quantities.fitTargets. */
  fittedTo: (lever: string, target: string) => `${lever} fitted to ${target}`,
  /** A value the person chose from the literature or confirmed from a web page; `parameter` is one of quantities.parameterLabels. */
  fromLiterature: (parameter: string) => `${parameter} (literature)`,
  fromWeb: (parameter: string) => `${parameter} (web source)`,
  /** The contact network a fetch set, by its type; one not named here is shown by its own name. */
  networks: { random: "random", age_structured: "age-structured", hybrid: "hybrid" },
  /** The kinds of intervention set or removed, by type; one not named here is shown by its own name. */
  interventions: {
    vaccine: "vaccine",
    treatment: "treatment",
    seasonality: "seasonality",
    contact_reduction: "contact reduction",
    transmission_reduction: "transmission reduction",
    behavior_response: "behavior response",
    testing: "testing",
    isolation: "isolation",
  } satisfies Record<(typeof INTERVENTION_TYPES)[number], string>,
  /** The setting of a contact reduction, by its layer; one not named here is shown by its own name. */
  layers: { household: "household", school: "school", work: "work", community: "community" },
  /** `intervention` is one of interventions; `layer` one of layers. */
  inLayer: (intervention: string, layer: string) => `${intervention} (${layer})`,
  /** The Fit field: a fit ended, or a peak size in people and in the agents that stand for them (inside quantities.fit's sentence). */
  fit: {
    cleared: "cleared",
    peopleAndAgents: (people: number, agents: number) => `${commaInt(people)} people (${commaInt(agents)} agents)`,
  },
  /**
   * The Calibration field: what a call set of a calibration, its parts joined by quantities.phrases; how many counts of cases
   * and of deaths, the delays, how often the counts were taken, from which day, and what is fitted. The shares reported are
   * parameters.calibration's.
   */
  calibration: {
    ended: "ended",
    set: "set",
    /** The counts given, of cases alone. */
    counts: (counts: number) => `${commaInt(counts)} counts`,
    countsOfCases: (counts: number) => `${commaInt(counts)} counts of cases`,
    countsOfDeaths: (counts: number) => `${commaInt(counts)} counts of deaths`,
    caseDelay: (days: number) => `cases reported ${fmtValue(days)} ${plural("en", days, { one: "day", other: "days" })} after infection`,
    /** `sd` is the delay's standard deviation, in days. */
    caseDelaySpread: (days: number, sd: number) => `cases reported ${fmtValue(days)} ${plural("en", days, { one: "day", other: "days" })} after infection (sd ${fmtValue(sd)})`,
    noCaseDelay: "no case delay",
    /** The delay of the deaths without its spread is parameters.calibration.deathDelay. */
    deathDelaySpread: (days: number, sd: number) => `deaths ${fmtValue(days)} ${plural("en", days, { one: "day", other: "days" })} after the infectious period (sd ${fmtValue(sd)})`,
    noDeathDelay: "no death delay",
    weekly: "weekly",
    daily: "daily",
    every: (days: number) => `every ${fmtValue(days)} days`,
    fromDay: (day: number) => `from day ${day}`,
    fitting: { reporting_rate: "fitting the reporting rate", seed: "fitting the seed", start: "fitting the start day", death_delay: "fitting the delay of the reported deaths" },
    notFitting: { reporting_rate: "not fitting the reporting rate", seed: "not fitting the seed", start: "not fitting the start day", death_delay: "not fitting the delay of the reported deaths" },
    noInterval: "no interval",
  },
  /** The table at the top of the section: the parameters of the disease database for the disease looked up last. */
  literature: {
    /** `disease` is the disease's name in the database, which stays as it is. */
    heading: (disease: string) => `${disease} in the literature`,
    columns: { parameter: "Parameter", typical: "Typical", range: "Range", references: "References" },
    /** Beside a parameter whose values are not settled; one not named here is shown by its code. */
    status: { under_review: "under review", estimates_only: "estimates only", no_source: "no source" },
  },
  /** The studies behind one parameter, opened from its button in the References column. */
  references: {
    /** The button: how many studies give an estimate; `consensus` when there is only the source of the consensus value. */
    count: (studies: number) => `${commaInt(studies)} ${plural("en", studies, { one: "source", other: "sources" })}`,
    consensus: "source",
    loading: "Loading references…",
    unavailable: "References unavailable.",
    none: "No references for this parameter.",
    /** `source` is the address of the consensus value's source (its host name), a link. */
    consensusFrom: (source: string) => `Consensus value from ${source}`,
    /** Under an estimate that is one number: the message it sends is suggestions.reference. */
    use: "Use this value",
    /** A study's estimate and its range, each already in its unit. */
    withRange: (value: string, range: string) => `${value} (${range})`,
    /** `metric` is the study's own name for what it measured (CFR, IFR), which stays as it is. */
    withMetric: (metric: string, value: string) => `${metric} ${value}`,
    /** An estimate that is not a number, by the literature's own word; one not named here is shown as the study writes it. */
    specialValues: { lifelong: "lifelong" },
    /** The kind of study, by its code in the literature data; one not named here is shown by its code in words. */
    sourceTypes: {
      systematic_review: "systematic review",
      systematic_review_meta_analysis: "systematic review meta analysis",
      living_systematic_review_meta_analysis: "living systematic review meta analysis",
      review_article: "review article",
      narrative_review: "narrative review",
      rapid_review: "rapid review",
      rapid_scoping_review: "rapid scoping review",
      rapid_scoping_review_with_meta_analysis: "rapid scoping review with meta analysis",
      research_article: "research article",
      journal_article: "journal article",
      viewpoint_article: "viewpoint article",
      modeling: "modeling",
      modeling_study: "modeling study",
      modelling_study: "modelling study",
      "Bayesian transmission modeling study": "Bayesian transmission modeling study",
      "seroepidemiological modeling study": "seroepidemiological modeling study",
      cohort_study: "cohort study",
      prospective_cohort_study: "prospective cohort study",
      cross_sectional_contact_survey: "cross sectional contact survey",
      serological_survey: "serological survey",
      seroprevalence_study: "seroprevalence study",
      serology_and_surveillance: "serology and surveillance",
      genomic_epidemiology_study: "genomic epidemiology study",
      outbreak: "outbreak",
      outbreak_investigation: "outbreak investigation",
      surveillance: "surveillance",
      surveillance_report: "surveillance report",
      government_report: "government report",
      government_guideline: "government guideline",
      government_surveillance_manual: "government surveillance manual",
      organization_report: "organization report",
      health_organization_summary: "health organization summary",
      expert_consensus: "expert consensus",
      clinical_reference: "clinical reference",
      reference_chapter: "reference chapter",
      reference_text: "reference text",
    },
  },
};
