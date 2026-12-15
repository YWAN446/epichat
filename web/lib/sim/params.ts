/**
 * Schema v2 of the simulation parameters, a port of epichat/params/schema_v2.py
 * (pydantic) with bounds and defaults read from the exported registry, the v1
 * migration (epichat/params/migrate.py) and the exact R0 math
 * (epichat/params/r0.py). The sim service validates again in Python; this
 * copy exists so the agent's tools can merge, validate, and calibrate without
 * a round trip. web/tests/fixtures/parity.json pins the two sides together.
 */
import { z } from "zod";
import { pyRound } from "./pyformat";
import COUNTRY_AGES from "@/data/country_ages.json";
import { boundsOf, defaultOf } from "./registry";

export const DEFAULT_BETA = 22.8125;
export const DISEASE_TYPES = ["sir", "seir", "sis", "sirs", "seirs", "seiar"] as const;
export type DiseaseType = (typeof DISEASE_TYPES)[number];
// A disease of Starsim's library run in place of EpiChat's own structures (the trial of 2026-12-05; epichat/params/schema_v2.py)
export const LIBRARIES = ["covid"] as const;
export const LIBRARY_R0_BOUNDS = [0.1, 30] as const;
export const LIBRARY_INTERVENTIONS: readonly string[] = ["vaccine", "seasonality", "transmission_reduction", "contact_reduction"];
export const LIBRARY_AGE_EDGES: Record<string, readonly number[]> = { covid: [0, 5, 15, 35, 60, 80] };
export const LATENT_MODELS: readonly DiseaseType[] = ["seir", "seirs", "seiar"];
export const WANING_MODELS: readonly DiseaseType[] = ["sirs", "seirs"];
export const NETWORK_TYPES = ["random", "age_structured", "hybrid"] as const;
export const CONTACTS_DISTS = ["constant", "poisson"] as const;
export const AGE_SOURCES = ["default", "shares", "un_wpp"] as const;
export const INTERVENTION_TYPES = ["vaccine", "treatment", "seasonality", "contact_reduction", "transmission_reduction", "behavior_response", "testing", "isolation"] as const;
export const LAYERS = ["all", "household", "school", "work", "community"] as const;
export const FIT_TARGETS = ["attack_rate", "peak_day", "peak_infections"] as const;
export const FIT_LEVERS = ["disease.beta", "network.network_beta", "disease.rel_sus_cv", "behavior_response.scale"] as const;
/** The two levers that set R0; the other two leave it where it was set (follow-up spec, 6). */
export const BETA_LEVERS: readonly string[] = ["disease.beta", "network.network_beta"];
export const DISTS = ["constant", "lognormal", "gamma"] as const;

const TYPE_ALIASES: Record<string, string> = {
  vaccination: "vaccine",
  vaccinate: "vaccine",
  treat: "treatment",
  treatment_intervention: "treatment",
  screening: "testing",
  test: "testing",
  mass_testing: "testing",
  test_and_treat: "testing",
  isolate: "isolation",
  case_isolation: "isolation",
  self_isolation: "isolation",
  "self-isolation": "isolation",
  seasonal: "seasonality",
  school_closure: "contact_reduction",
  distancing: "contact_reduction",
  "contact-reduction": "contact_reduction",
  masks: "transmission_reduction",
  "transmission-reduction": "transmission_reduction",
  behaviour_response: "behavior_response",
  behavior: "behavior_response",
  behaviour: "behavior_response",
  behavior_change: "behavior_response",
  behaviour_change: "behavior_response",
  awareness: "behavior_response",
};

const nullable = <T extends z.ZodTypeAny>(inner: T) => inner.nullable().default(null);
const issue = (ctx: z.RefinementCtx, message: string) => ctx.addIssue({ code: "custom", message: `Value error, ${message}`, path: [] });

/** A numeric leaf whose inclusive bounds come from the registry. */
function bounded(path: string, int = false) {
  const [lo, hi] = boundsOf(path);
  return (int ? z.number().int() : z.number()).min(lo).max(hi);
}
const withDefault = (path: string, int = false) => bounded(path, int).default(defaultOf<number>(path));

export function simDays(years: number): number {
  return Math.max(1, pyRound(365 * years, 0));
}

export const InterventionSchema = z.preprocess(
  (v) => {
    // peak_day is an input alias of shift (a day of the year)
    if (typeof v === "object" && v !== null && "peak_day" in v) {
      const { peak_day, ...rest } = v as Record<string, unknown>;
      return peak_day === null || peak_day === undefined || "shift" in rest ? rest : { ...rest, shift: (Number(peak_day) / 365) % 1 };
    }
    return v;
  },
  z
    .object({
      type: z.preprocess((v) => (typeof v === "string" ? (TYPE_ALIASES[v.toLowerCase()] ?? v) : v), z.enum(INTERVENTION_TYPES)),
      coverage: nullable(z.number().min(0).max(1)),
      start_day: z.number().int().min(0).default(0),
      end_day: nullable(z.number().int().min(0)),
      efficacy: z.number().min(0).max(1).default(1),
      // routine: this share of each birth cohort, vaccinated on reaching at_age_months; campaign: this share of the eligible over a window
      kind: z.enum(["routine", "campaign"]).default("routine"),
      at_age_months: nullable(z.number().int().min(0).max(1200)),       // 0: at birth (Starsim 4.0.0)
      leaky: z.boolean().default(true),
      age_min: nullable(z.number().int().min(0).max(120)),
      age_max: nullable(z.number().int().min(0).max(120)),
      protection_days: nullable(z.number().int().min(1)),
      capacity: nullable(
        z.preprocess((v) => (typeof v === "number" && !Number.isInteger(v) ? Math.round(v) : v), z.number().int().min(1)),
      ),
      delay_days: z.number().int().min(0).max(365).default(0),   // configure_simulation writes assumedTreatmentDelay when none is given
      rel_trans_treated: z.number().min(0).max(1).default(1),
      symptomatic_only: z.boolean().default(false),
      every_days: z.number().int().min(1).max(365).default(7),
      sensitivity: z.number().min(0).max(1).default(1),
      specificity: z.number().min(0).max(1).default(1),
      scale: z.number().min(0).max(1).default(0.2),
      shift: z.number().min(0).max(1).default(0),
      layer: z.enum(LAYERS).default("all"),
      half_prevalence: z.number().min(0.0001).max(0.5).default(0.01),
      memory_days: z.number().int().min(1).max(90).default(7),
    })
    .superRefine((i, ctx) => {
      if (i.end_day !== null && i.end_day < i.start_day) issue(ctx, "interventions[].end_day must not be before start_day");
      if (i.age_min !== null && i.age_max !== null && i.age_min >= i.age_max) issue(ctx, "interventions[].age_min must be below age_max");
      if (i.type === "behavior_response" && i.layer !== "all") issue(ctx, "interventions[].layer must be all for a behavior_response");
      if (i.type === "testing" && i.coverage === null) issue(ctx, "testing needs coverage: the share of people tested in each round");
      if (i.type === "isolation" && i.coverage === null) issue(ctx, "isolation needs coverage: the share of cases isolated");
      if (i.type === "vaccine" && i.at_age_months !== null && (i.age_min !== null || i.age_max !== null)) {
        issue(ctx, "routine vaccination is given at one age (interventions[].at_age_months); age_min and age_max are for a campaign");
      }
    })
    .transform((i) => {
      // epichat/schema.py _settle_kind: an entry with at_age_months is routine; a routine entry without one is the immunity at the
      // start (day 0, nothing else: folded below) or a campaign, on day 0 alone when it had no window, else over its window
      if (i.type !== "vaccine") return i;
      if (i.at_age_months !== null) return { ...i, kind: "routine" as const };
      if (i.kind !== "routine" || (plainVaccine(i) && i.start_day <= 0)) return i;
      return { ...i, kind: "campaign" as const, end_day: i.start_day === 0 && i.end_day === null ? 0 : i.end_day };
    }),
);
export type Intervention = z.infer<typeof InterventionSchema>;
type VaccineShape = Pick<Intervention, "type" | "kind" | "end_day" | "efficacy" | "leaky" | "age_min" | "age_max" | "protection_days" | "at_age_months">;
function plainVaccine(i: VaccineShape): boolean {
  return i.type === "vaccine" && i.kind === "routine" && i.end_day === null && i.efficacy >= 1 && i.leaky && i.age_min === null && i.age_max === null && i.protection_days === null
    && i.at_age_months === null;
}
/** Routine vaccination: a share of each birth cohort, at one age. */
export const isRoutineVaccine = (i: { type?: unknown; at_age_months?: unknown }): boolean => i.type === "vaccine" && i.at_age_months !== null && i.at_age_months !== undefined;
/** Routine vaccination's age when none is given: measles' first dose is at 9 months in most countries. */
export const routineAgeMonths = (disease: string | null | undefined): number => (disease === "measles" ? 9 : 12);
/** A vaccine entry the v1 shape can express: routine, full efficacy, leaky, no window, no ages, no waning, no age of delivery. */
export const isV1Vaccine = (i: Intervention): boolean => plainVaccine(i);
/** Part 1 section 18 and Part 2 7.1: a v1-shaped day-0 vaccine is disease.initial_immune_frac; any other day-0 entry keeps its fields (2C review, I4). */
export const isDay0Immunity = (i: Intervention): boolean => isV1Vaccine(i) && i.start_day <= 0;
/** A treatment entry the v1 SimpleTreatment can run (the parity baseline depends on it). */
/** Days from becoming infectious to treatment when the user gives none (owner, 2026-12-07: a few days): an assumption, reported as
 * one. Fewer for a short infectious period, so that the treatment still comes before most people recover. */
export const assumedTreatmentDelay = (meanInfectiousDays: number): number => (meanInfectiousDays >= 5 ? 2 : meanInfectiousDays >= 3 ? 1 : 0);
export const isV1Treatment = (i: Intervention): boolean =>
  i.type === "treatment" && i.delay_days === 0 && i.efficacy >= 1 && i.rel_trans_treated >= 1 && !i.symptomatic_only && i.end_day === null;
export const FitSchema = z
  .object({
    target: z.enum(FIT_TARGETS),
    value: z.number().gt(0),
    lever: z.enum(FIT_LEVERS).default("disease.beta"),
  })
  .superRefine((f, ctx) => {
    if (f.target === "attack_rate" && f.value > 1) issue(ctx, "run.fit.value is a fraction for attack_rate");
    if (f.target === "peak_day" && f.value < 1) issue(ctx, "run.fit.value is a day for peak_day");
    if (f.target === "peak_day" && !BETA_LEVERS.includes(f.lever)) issue(ctx, `run.fit.target peak_day can be fitted with disease.beta or network.network_beta, not with ${f.lever}`);
  });
export type Fit = z.infer<typeof FitSchema>;

/** The longest delay from the model's death to the reported one, in days (schema_v2.py). */
export const CALIBRATION_DELAY_DAYS = 120;
/** The fewest and the most counts a calibration takes, and its period in days (schema_v2.py). */
export const CALIBRATION_POINTS = [4, 400] as const;
export const CALIBRATION_PERIOD_DAYS = [1, 31] as const;
/**
 * Reported cases over time, which the run's R0 is fitted to before it runs (epichat/sim/calibrate.py). cases[i] is the count of the
 * period_days days from day start_day + i × period_days of the run; population is the people the counts are of, filled when a run
 * starts (lib/sim/units.ts).
 */
export const CalibrationSchema = z
  .object({
    cases: nullable(z.array(z.number()).min(CALIBRATION_POINTS[0]).max(CALIBRATION_POINTS[1])),
    /** Reported deaths from the disease over the same periods, beside the cases or alone (2026-12-08). */
    deaths: nullable(z.array(z.number()).min(CALIBRATION_POINTS[0]).max(CALIBRATION_POINTS[1])),
    death_reporting_rate: z.number().gt(0).max(1).default(1),
    /** The days from the end of the infectious period, where the model's deaths fall, to the death as reported; with a spread, a gamma. */
    death_delay_days: z.number().min(0).max(CALIBRATION_DELAY_DAYS).default(0),
    death_delay_sd_days: nullable(z.number().gt(0)),
    /** Fit the mean of the deaths' delay with the R0, from the gap between the cases and the deaths (2026-12-11; schema_v2.py). */
    fit_death_delay: z.boolean().default(false),
    /** The days from the infection, where the model counts a case, to the case as reported; with a spread, a gamma. */
    case_delay_days: z.number().min(0).max(CALIBRATION_DELAY_DAYS).default(0),
    case_delay_sd_days: nullable(z.number().gt(0)),
    period_days: z.number().int().min(CALIBRATION_PERIOD_DAYS[0]).max(CALIBRATION_PERIOD_DAYS[1]).default(7),
    start_day: z.number().int().min(0).default(0),
    population: nullable(z.number().int().min(1)),
    /** A seed count as the user gave it, in those people; filled with population (the run's own count is in agents). */
    seed_people: nullable(z.number().gt(0)),
    reporting_rate: z.number().gt(0).max(1).default(1),
    fit_reporting_rate: z.boolean().default(false),
    fit_seed: z.boolean().default(false),
    fit_start: z.boolean().default(false),
    interval: z.boolean().default(true),
  })
  .superRefine((c, ctx) => {
    if (c.cases === null && c.deaths === null) return issue(ctx, "run.calibration needs cases, deaths or both");
    for (const [name, counts] of [["cases", c.cases], ["deaths", c.deaths]] as const) {
      if (counts !== null && counts.some((v) => !(v >= 0) || v === Infinity)) issue(ctx, `run.calibration.${name} are counts: each must be 0 or more`);
    }
    if (c.cases !== null && c.cases.filter((v) => v > 0).length < 3) issue(ctx, "run.calibration.cases needs at least 3 periods with cases");
    if (c.cases === null && c.deaths !== null && c.deaths.filter((v) => v > 0).length < 3) issue(ctx, "run.calibration.deaths needs at least 3 periods with deaths when there are no cases beside them");
    if (c.cases !== null && c.deaths !== null && c.cases.length !== c.deaths.length) {
      issue(ctx, `run.calibration: cases (${c.cases.length} counts) and deaths (${c.deaths.length}) are of the same periods, so they must be as many; give 0 for a period without deaths`);
    }
    if (c.cases === null && c.fit_reporting_rate) issue(ctx, "run.calibration.fit_reporting_rate fits the share of infections reported as cases, so it needs cases");
    if ((c.case_delay_days > 0 || c.case_delay_sd_days !== null) && c.cases === null) issue(ctx, "run.calibration.case_delay_days is the delay of the reported cases, so it needs cases");
    if (c.case_delay_sd_days !== null && !(c.case_delay_sd_days <= 2 * c.case_delay_days)) issue(ctx, "run.calibration.case_delay_sd_days is the spread of a delay above 0, at most twice case_delay_days");
    if ((c.death_delay_days > 0 || c.death_delay_sd_days !== null) && c.deaths === null) issue(ctx, "run.calibration.death_delay_days is the delay of the reported deaths, so it needs deaths");
    if (c.death_delay_sd_days !== null && !(c.death_delay_sd_days <= 2 * c.death_delay_days)) issue(ctx, "run.calibration.death_delay_sd_days is the spread of a delay above 0, at most twice death_delay_days");
    if (c.fit_death_delay && (c.cases === null || c.deaths === null)) {
      issue(ctx, "run.calibration.fit_death_delay fits the delay of the reported deaths from the gap between the cases and the deaths, so it needs both; with deaths alone give the delay (death_delay_days), or fit the seed or the start day, which absorb it");
    }
    if (c.fit_death_delay && c.fit_seed) {
      issue(ctx, "run.calibration fits the delay of the reported deaths beside the start day, not beside the seed: for counts that begin mid-outbreak fit the start day (fit_start), which places the first deaths in the epidemic; or give the delay (death_delay_days)");
    }
    if (c.fit_seed && c.fit_start) issue(ctx, "run.calibration fits the seed or the start day, not both: an earlier start and a larger seed give the same early curve");
  });
export type Calibration = z.infer<typeof CalibrationSchema>;
/** A fitted death delay's spread over its mean when none is given (schema_v2.py DELAY_FIT_CV). */
export const DELAY_FIT_CV = 0.5;
/** The periods a calibration's counts are of. */
/** The fewest periods of a series a delay may leave to fit (schema_v2.py). */
export const CALIBRATION_FITTED = 3;
/**
 * The first periods of a series left out of the fit because of its delay (schema_v2.py Calibration.skipped): the model has no
 * infections before its seeding, so it has no reports until the delay has passed. None when the start day is fitted.
 */
export function calibrationSkipped(c: Calibration, name: "cases" | "deaths", seedDay: number): number {
  const [delay, sd] = name === "cases" ? [c.case_delay_days, c.case_delay_sd_days] : [c.death_delay_days, c.death_delay_sd_days];
  if (c.fit_start || delay <= 0 || (name === "deaths" && c.fit_death_delay)) return 0;      // a fitted delay: the early deaths are what it is read from
  const clear = seedDay + delay + 2 * (sd ?? 0);
  return Math.min(calibrationPoints(c), Math.max(0, Math.floor((clear - c.start_day) / c.period_days)));
}
export const calibrationPoints = (c: Pick<Calibration, "cases" | "deaths">): number => (c.cases ?? c.deaths ?? []).length;

export const DurationSchema = z
  .object({
    mean_days: z.number().gt(0),
    dist: z.enum(DISTS).default("constant"),
    sd_days: nullable(z.number().gt(0)),
  })
  .superRefine((d, ctx) => {
    if (d.dist !== "constant" && d.sd_days === null) issue(ctx, `sd_days is required when dist is '${d.dist}'`);
    if (d.sd_days !== null && d.sd_days > 2 * d.mean_days) issue(ctx, "sd_days must be at most 2 × mean_days");
  });
export type Duration = z.infer<typeof DurationSchema>;

export const SeedSchema = z
  .object({
    mode: z.enum(["fraction", "count"]).default("fraction"),
    value: z.number().gt(0),
    day: withDefault("disease.seed.day", true),
  })
  .superRefine((s, ctx) => {
    if (s.mode === "fraction" && !(s.value > 0 && s.value < 1)) issue(ctx, "value must be between 0 and 1 (exclusive) when mode is 'fraction'");
    if (s.mode === "count" && (s.value < 1 || !Number.isInteger(s.value))) issue(ctx, "value must be an integer count of at least 1 when mode is 'count'");
  });
export type Seed = z.infer<typeof SeedSchema>;

const DURATIONS = ["dur_exp", "dur_inf", "dur_immune"] as const;

export const AGE_GROUPS = ["children", "adults", "elderly"] as const;
export const AgeMultipliersSchema = z.object({
  children: withDefault("disease.rel_sus_age.children"),
  adults: withDefault("disease.rel_sus_age.adults"),
  elderly: withDefault("disease.rel_sus_age.elderly"),
});
export const AgeFractionsSchema = z.object({
  children: nullable(bounded("disease.p_death_age.children")),
  adults: nullable(bounded("disease.p_death_age.adults")),
  elderly: nullable(bounded("disease.p_death_age.elderly")),
});

export const DiseaseSchema = z
  .object({
    model: z.enum(DISEASE_TYPES).default("sir"),
    library: nullable(z.enum(LIBRARIES)),          // set: the library's disease runs; model and the durations are not used
    r0_target: nullable(z.number()),               // the R0 a library disease is given
    beta: withDefault("disease.beta"),
    dur_exp: nullable(DurationSchema),
    dur_inf: DurationSchema.prefault({ mean_days: 10 }),
    dur_immune: nullable(DurationSchema),
    p_death: withDefault("disease.p_death"),
    p_asymp: withDefault("disease.p_asymp"),
    rel_trans_asymp: withDefault("disease.rel_trans_asymp"),
    rel_sus_age: AgeMultipliersSchema.prefault({}),
    rel_sus_cv: withDefault("disease.rel_sus_cv"),
    p_death_age: AgeFractionsSchema.prefault({}),
    rel_trans_exposed: withDefault("disease.rel_trans_exposed"),
    sis_waning: withDefault("disease.sis_waning"),
    sis_imm_boost: withDefault("disease.sis_imm_boost"),
    seed: SeedSchema.prefault({ value: defaultOf<number>("disease.seed.value") }),
    imports_per_day: withDefault("disease.imports_per_day"),
    initial_immune_frac: withDefault("disease.initial_immune_frac"),
    past_infection_frac: withDefault("disease.past_infection_frac"),
    // the ages each share holds for (schema_v2.py): vaccination for people under an age, past infection for people of an age and over
    vaccinated_under_age: nullable(z.number().int().min(1).max(120)),
    past_infection_min_age: nullable(z.number().int().min(1).max(120)),
  })
  .superRefine((d, ctx) => {
    if (d.library !== null) {
      if (d.r0_target === null) issue(ctx, "disease.r0_target is required when disease.library is set");
      else if (d.r0_target < LIBRARY_R0_BOUNDS[0] || d.r0_target > LIBRARY_R0_BOUNDS[1]) issue(ctx, `disease.r0_target must be between ${LIBRARY_R0_BOUNDS[0]} and ${LIBRARY_R0_BOUNDS[1]}`);
      if (d.rel_sus_cv > 0) issue(ctx, "disease.rel_sus_cv is not available with disease.library");
      if (d.vaccinated_under_age !== null || d.past_infection_min_age !== null) {
        issue(ctx, "a library disease (disease.library) takes the shares immune at the start for everyone: leave disease.vaccinated_under_age and disease.past_infection_min_age unset");
      }
      return;
    }
    if (d.r0_target !== null) issue(ctx, "disease.r0_target is only for a library disease (disease.library)");
    if (LATENT_MODELS.includes(d.model) && d.dur_exp === null) issue(ctx, "disease.dur_exp is required when disease.model is 'seir', 'seirs', or 'seiar'");
    if (WANING_MODELS.includes(d.model) && d.dur_immune === null) issue(ctx, "disease.dur_immune is required when disease.model is 'sirs' or 'seirs'");
    for (const name of DURATIONS) {
      const duration = d[name];
      if (!duration) continue;
      for (const [leaf, value] of [["mean_days", duration.mean_days], ["sd_days", duration.sd_days]] as const) {
        if (value === null) continue;
        const path = `disease.${name}.${leaf}`;
        const [lo, hi] = boundsOf(path);
        if (value < lo || value > hi) issue(ctx, `${path} must be between ${lo} and ${hi} days`);
      }
    }
  });

export const ContactMatrixSchema = z.object({
  children_children: withDefault("network.contacts.children_children"),
  children_adults: withDefault("network.contacts.children_adults"),
  children_elderly: withDefault("network.contacts.children_elderly"),
  adults_children: withDefault("network.contacts.adults_children"),
  adults_adults: withDefault("network.contacts.adults_adults"),
  adults_elderly: withDefault("network.contacts.adults_elderly"),
  elderly_children: withDefault("network.contacts.elderly_children"),
  elderly_adults: withDefault("network.contacts.elderly_adults"),
  elderly_elderly: withDefault("network.contacts.elderly_elderly"),
});
export type ContactMatrix = z.infer<typeof ContactMatrixSchema>;
/** The nine matrix leaves in registry order: source group, then target group (Part 2, 5.3). */
export const CONTACT_PAIRS = AGE_GROUPS.flatMap((s) => AGE_GROUPS.map((t) => `${s}_${t}` as keyof ContactMatrix));
/** Rows source, columns target (Part 2, 5.3). */
export function contactRows(c: ContactMatrix): number[][] {
  return AGE_GROUPS.map((s) => AGE_GROUPS.map((t) => c[`${s}_${t}` as keyof ContactMatrix]));
}
export const LayerBetaSchema = z.object({
  household: withDefault("network.layer_beta.household"),
  school: withDefault("network.layer_beta.school"),
  work: withDefault("network.layer_beta.work"),
  community: withDefault("network.layer_beta.community"),
});
export const NetworkSchema = z
  .object({
    network_type: z.enum(NETWORK_TYPES).default("random"),
    n_contacts: withDefault("network.n_contacts", true),
    network_beta: withDefault("network.network_beta"),
    contacts_dist: z.enum(CONTACTS_DISTS).default("constant"),
    contact_duration_days: withDefault("network.contact_duration_days"),
    contacts: ContactMatrixSchema.prefault({}),
    contacts_source: z.string().default("polymod_default"),
    household_size: withDefault("network.household_size"),
    school_contacts: withDefault("network.school_contacts", true),
    work_contacts: withDefault("network.work_contacts", true),
    community_contacts: withDefault("network.community_contacts", true),
    layer_beta: LayerBetaSchema.prefault({}),
    school_age_min: withDefault("network.school_age_min", true),
    school_age_max: withDefault("network.school_age_max", true),
    work_age_min: withDefault("network.work_age_min", true),
    work_age_max: withDefault("network.work_age_max", true),
  })
  .superRefine((n, ctx) => {
    if (n.school_age_min >= n.school_age_max) issue(ctx, "network.school_age_min must be below network.school_age_max");
    if (n.work_age_min >= n.work_age_max) issue(ctx, "network.work_age_min must be below network.work_age_max");
  });

const country = z
  .preprocess((v) => {
    if (v === null || v === undefined) return null;
    const s = String(v).trim().toUpperCase();
    return /^[A-Z]{3}$/.test(s) ? s : null;
  }, z.string().nullable())
  .default(null);

export const DemographicsSchema = z
  .object({
    use_demographics: z.boolean().default(false),
    birth_rate: withDefault("demographics.birth_rate"),
    death_rate: withDefault("demographics.death_rate"),
    age_pct_under18: nullable(bounded("demographics.age_pct_under18")),
    age_pct_18_64: nullable(bounded("demographics.age_pct_18_64")),
    age_pct_over65: nullable(bounded("demographics.age_pct_over65")),
    country,
    auto_demographics: z.boolean().default(true),
    demographics_year: withDefault("demographics.demographics_year", true),
    demographics_source: nullable(z.string()),
    age_source: z.enum(AGE_SOURCES).default("default"),
  })
  .superRefine((d, ctx) => {
    const pcts = [d.age_pct_under18, d.age_pct_18_64, d.age_pct_over65];
    if (pcts.every((x) => x !== null)) {
      const total = (pcts as number[]).reduce((a, b) => a + b, 0);
      if (Math.abs(total - 100) > 1) issue(ctx, `age_pct fields must sum to 100 (got ${total.toFixed(1)})`);
    }
  });

export const RunSchema = z.object({
  n_agents: withDefault("run.n_agents", true),
  sim_dur_years: withDefault("run.sim_dur_years"),
  rand_seed: nullable(z.number().int()),
  fit: nullable(FitSchema),
  calibration: nullable(CalibrationSchema),
  n_replicates: withDefault("run.n_replicates", true),
  solver: nullable(z.enum(["abm", "ode"])),          // agents or a compartmental model; null: not chosen yet (lib/sim/solver.ts)
});

const isDayZeroVaccine = (i: Intervention) => isDay0Immunity(i);

/** The most simulated people in a run as agents; a compartmental run is sent the population itself (2026-12-05). */
const PYRAMID_YEARS = [2024, 2030];
/** epichat/params/r0.py share_under: the share of people younger than this age, from the country's pyramid when the scenario has one
 *  (its shares under each five-year age, straight lines between), else from the three shares with ages uniform within the bands. */
export function shareUnder(p: SimParams, age: number): number {
  const g = p.demographics;
  const country = g.age_source === "un_wpp" && g.country ? (COUNTRY_AGES.countries as Record<string, Record<string, number[] | null>>)[g.country.toUpperCase()] : undefined;
  const year = PYRAMID_YEARS.reduce((best, y) => (Math.abs(y - g.demographics_year) < Math.abs(best - g.demographics_year) ? y : best));
  const cumulative = country?.[String(year)] ?? null;
  if (cumulative) {
    if (age >= 100) return 1;
    const k = Math.floor(age / 5);
    return cumulative[k] + ((cumulative[k + 1] - cumulative[k]) * (age - 5 * k)) / 5;
  }
  return ageRangeShare(ageShares(p), 0, age);
}

/** The share of everyone immune at the start: vaccination and past infection, taken as independent, each over the ages it holds for,
 *  weighted by the people of those ages (epichat/params/r0.py immune_at_start). */
export function immuneAtStart(p: SimParams): number {
  const d = p.disease;
  const limits = [...new Set([[d.vaccinated_under_age, d.initial_immune_frac], [d.past_infection_min_age, d.past_infection_frac]]
    .filter(([age, share]) => age !== null && (share as number) > 0).map(([age]) => age as number))].sort((a, b) => a - b);
  if (limits.length === 0) return 1 - (1 - d.initial_immune_frac) * (1 - d.past_infection_frac);
  const edges = [0, ...limits, Infinity];
  let total = 0;
  for (let i = 0; i + 1 < edges.length; i += 1) {
    const [lo, hi] = [edges[i], edges[i + 1]];
    const vaccinated = d.vaccinated_under_age === null || hi <= d.vaccinated_under_age ? d.initial_immune_frac : 0;
    const infected = d.past_infection_min_age === null || lo >= d.past_infection_min_age ? d.past_infection_frac : 0;
    total += ((hi === Infinity ? 1 : shareUnder(p, hi)) - shareUnder(p, lo)) * (1 - (1 - vaccinated) * (1 - infected));
  }
  return total;
}

/** r0.py susceptible_by_group: the share of each age group susceptible at the start, with the immunity's age limits. */
function susceptibleByGroup(p: SimParams): number[] {
  const d = p.disease;
  const limits = [[d.vaccinated_under_age, d.initial_immune_frac], [d.past_infection_min_age, d.past_infection_frac]]
    .filter(([age, share]) => age !== null && (share as number) > 0).map(([age]) => age as number);
  const edges = [...new Set([0, 18, 65, ...limits])].sort((a, b) => a - b).concat([Infinity]);
  const under = (age: number) => (age === Infinity ? 1 : shareUnder(p, age));
  return [[0, 18], [18, 65], [65, Infinity]].map(([lo, hi]) => {
    let people = 0;
    let immune = 0;
    for (let i = 0; i + 1 < edges.length; i += 1) {
      const [a, b] = [edges[i], edges[i + 1]];
      if (a < lo || b > hi) continue;
      const n = under(b) - under(a);
      const vaccinated = d.vaccinated_under_age === null || b <= d.vaccinated_under_age ? d.initial_immune_frac : 0;
      const infected = d.past_infection_min_age === null || a >= d.past_infection_min_age ? d.past_infection_frac : 0;
      people += n;
      immune += n * (1 - (1 - vaccinated) * (1 - infected));
    }
    return people > 0 ? 1 - immune / people : 1;
  });
}

/** r0.py r_start: R at the start; with immunity by age on the age-structured network the next-generation value. */
export function rStart(p: SimParams): number {
  const R0 = approxR0(p);
  const d = p.disease;
  const byAge = (d.vaccinated_under_age !== null && d.initial_immune_frac > 0) || (d.past_infection_min_age !== null && d.past_infection_frac > 0);
  if (d.library !== null || !byAge) return R0 * (1 - immuneAtStart(p));
  const r = [d.rel_sus_age.children, d.rel_sus_age.adults, d.rel_sus_age.elderly];
  const sus = susceptibleByGroup(p);
  if (p.network.network_type !== "age_structured") {
    // everyone meets everyone: each group counts by its share and its susceptibility
    const w = ageShares(p).map((s, j) => s * r[j]);
    const whole = w[0] + w[1] + w[2];
    return whole > 0 ? (R0 * (w[0] * sus[0] + w[1] * sus[1] + w[2] * sus[2])) / whole : 0;
  }
  const rho = (w: number[]) => spectralRadius3(contactMatrix(p).map((row) => row.map((v, j) => v * w[j])));
  const whole = rho(r);
  return whole > 0 ? (R0 * rho(r.map((v, j) => v * sus[j]))) / whole : 0;
}

export const MAX_AGENTS = 1_000_000;
/** The largest count of people the schema takes (the registry's MAX_PEOPLE): above it a compartmental run is scaled, as before. */
export const MAX_PEOPLE = 2_000_000_000;
const structureNeedsAgents = (p: { network: { network_type: string; contact_duration_days: number; contacts_dist: string }; interventions: Intervention[] }): boolean =>
  p.network.network_type === "hybrid" || (p.network.network_type === "random" && (p.network.contact_duration_days > 0 || p.network.contacts_dist === "poisson")) || p.interventions.some((i) => (i.type === "treatment" || i.type === "isolation") && i.delay_days > 0);

export const SimParamsSchema = z
  .object({
    schema_version: z.literal(2).default(2),
    disease: DiseaseSchema.prefault({}),
    network: NetworkSchema.prefault({}),
    demographics: DemographicsSchema.prefault({}),
    interventions: z.array(InterventionSchema).default([]),
    run: RunSchema.prefault({}),
  })
  .superRefine((p, ctx) => {
    if (p.disease.library !== null) {
      const n = p.network;
      if (!(n.network_type === "random" && n.contact_duration_days === 0 && n.contacts_dist === "constant")) issue(ctx, "a library disease (disease.library) runs on the random network with fresh, fixed contacts each day");
      const unsupported = [...new Set(p.interventions.map((i) => i.type as string).filter((t) => !LIBRARY_INTERVENTIONS.includes(t)))].sort();
      if (unsupported.length > 0) issue(ctx, `a library disease (disease.library) does not take ${unsupported.join(", ")}; it takes ${LIBRARY_INTERVENTIONS.join(", ")}`);
      if (p.interventions.some((i) => i.type === "contact_reduction" && i.layer !== "all")) issue(ctx, "a library disease (disease.library) has no contact layers: contact_reduction takes layer 'all'");
      if (p.run.fit) issue(ctx, "run.fit is not available with a library disease (disease.library)");
      const edges = LIBRARY_AGE_EDGES[p.disease.library];
      for (const i of p.interventions) {
        for (const limit of [i.age_min, i.age_max]) {
          if (limit !== null && limit !== undefined && !edges.includes(limit)) issue(ctx, `a library disease (disease.library) has fixed age groups: a vaccine's age limit must be one of ${edges.join(", ")}, not ${limit}`);
        }
        const months = edges.filter((e) => e > 0).map((e) => 12 * e);
        if (isRoutineVaccine(i) && i.at_age_months !== 0 && !months.includes(i.at_age_months as number)) {
          issue(ctx, `a library disease (disease.library) has fixed age groups: routine vaccination (at_age_months) must be at birth (0) or at one of ${months.join(", ")} months, not ${i.at_age_months}`);
        }
      }
    }
    if (p.run.n_agents > MAX_AGENTS && (p.run.solver !== "ode" || structureNeedsAgents(p))) {
      issue(ctx, `run.n_agents above ${MAX_AGENTS.toLocaleString("en-US")} is only for a compartmental run (run.solver 'ode' on a scenario that does not need agents)`);
    }
    const seed = p.disease.seed;
    // round-1 spec 3: a count is people here; configure checks it against the population and sim/units.ts caps the agents
    const days = simDays(p.run.sim_dur_years);
    if (seed.day > days) issue(ctx, `disease.seed.day (${seed.day}) must be within the simulation (${days} days)`);
    const day0 = p.interventions.filter(isDayZeroVaccine);
    if (day0.length > 0) {
      const coverage = Math.min(day0[day0.length - 1].coverage ?? 0, 0.99);
      if (p.disease.initial_immune_frac > 0 && Math.abs(p.disease.initial_immune_frac - coverage) > 1e-9) {
        issue(ctx, "a vaccine with start_day 0 and disease.initial_immune_frac were both given with different values; set one of them");
      }
    }
    if (p.interventions.some(isRoutineVaccine) && !p.demographics.use_demographics) {
      issue(ctx, "routine vaccination (interventions[].at_age_months) reaches each birth cohort as it comes to the age, so the scenario needs births and deaths (demographics.use_demographics); without them use a campaign");
    }
    const responses = p.interventions.filter((i) => i.type === "behavior_response");
    if (responses.length > 1) issue(ctx, "interventions may hold one behavior_response entry");
    if (p.run.fit && p.run.fit.lever === "behavior_response.scale" && responses.length === 0) issue(ctx, "run.fit.lever behavior_response.scale needs a behavior_response entry in interventions");
    const c = p.run.calibration;
    if (c) {
      if (p.run.fit) issue(ctx, "run.calibration and run.fit were both given: fit to the reported cases or to one known outcome, not both");
      if (p.disease.library !== null) issue(ctx, "run.calibration is not available with a library disease (disease.library)");
      if (c.deaths !== null && (p.disease.model === "sis" || !(Math.max(...deathProbabilities(p.disease)) > 0))) {
        issue(ctx, "run.calibration.deaths needs a disease that kills: set disease.p_death (the share of infections that die) on a model with recovery");
      }
      for (const name of ["cases", "deaths"] as const) {
        if (c[name] !== null && calibrationPoints(c) - calibrationSkipped(c, name, seed.day) < CALIBRATION_FITTED) {
          issue(ctx, `run.calibration: the delay of the ${name} leaves fewer than ${CALIBRATION_FITTED} periods to fit (the model has no reports until the delay has passed since its start): give more counts, a shorter delay, or fit the start day (fit_start)`);
        }
      }
      if (c.fit_seed && seed.day !== 0) issue(ctx, "run.calibration.fit_seed fits the share infected on day 0, so disease.seed.day must be 0");
      const start = c.fit_start ? 0 : c.start_day;
      const covered = calibrationPoints(c) * c.period_days;
      if (start + covered > days) {
        issue(ctx, `run.calibration: the counts cover ${covered} days from day ${start}, past the end of the simulation (${days} days); lengthen run.sim_dur_years or give fewer counts`);
      }
      if (!c.fit_start && seed.day >= start + covered) {
        issue(ctx, `run.calibration: the seeding (day ${seed.day}) is after the counts end (day ${start + covered}), so the model has no cases to fit to them`);
      }
      // the fit is of a compartmental model (epichat/sim/calibrate.py), which has no clock per person and no contact layers
      if (p.interventions.some((i) => i.type === "treatment" && i.delay_days > 0)) {
        issue(ctx, "run.calibration is fitted with a compartmental model, which cannot delay a treatment: set the treatment's delay_days to 0");
      }
      if (p.interventions.some((i) => i.type === "isolation" && i.delay_days > 0)) {
        issue(ctx, "run.calibration is fitted with a compartmental model, which cannot delay an isolation: set the isolation's delay_days to 0");
      }
      if (p.network.network_type === "hybrid" && p.interventions.some((i) => i.type === "contact_reduction" && i.layer !== "all")) {
        issue(ctx, "run.calibration is fitted with a compartmental model, which has no households, schools or workplaces: a contact_reduction takes layer 'all' here");
      }
    }
    if (p.network.network_type !== "hybrid") {
      for (const i of p.interventions) {
        // the age-structured network has Prem's four settings while its matrix is a country's own (the Python package also checks the cells are unchanged)
        const layered = p.network.network_type === "age_structured" && /^prem_(2021|2017):[A-Z]{3}$/.test(p.network.contacts_source);
        if (i.type === "contact_reduction" && i.layer !== "all" && !layered) issue(ctx, `interventions[].layer ${i.layer} needs contacts by setting: ${LAYER_NEEDS}`);
      }
    }
  })
  .transform((p) => {
    const day0 = p.interventions.filter(isDayZeroVaccine);
    if (day0.length === 0) return p;
    const coverage = Math.min(day0[day0.length - 1].coverage ?? 0, 0.99);
    return { ...p, disease: { ...p.disease, initial_immune_frac: coverage }, interventions: p.interventions.filter((i) => !isDayZeroVaccine(i)) };
  });
export type SimParams = z.infer<typeof SimParamsSchema>;
export type DiseaseParams = SimParams["disease"];

export type ParamsResult = { ok: true; params: SimParams } | { ok: false; error: string };

/** A v1 row is any object without schema_version (spec 6.1). */
export function isV1(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input) && !("schema_version" in input);
}

const VACCINE_ALIASES = new Set(["vaccine", "vaccination", "vaccinate"]);
const NETWORK_KEYS = ["network_type", "n_contacts", "network_beta"];
const DEMOGRAPHICS_KEYS = ["use_demographics", "birth_rate", "death_rate", "age_pct_under18", "age_pct_18_64", "age_pct_over65", "country", "auto_demographics", "demographics_year", "demographics_source"];
const RUN_KEYS = ["n_agents", "sim_dur_years", "rand_seed"];

const constantDuration = (days: unknown) => (days === null || days === undefined ? null : { mean_days: days, dist: "constant", sd_days: null });
const isV1DayZeroVaccine = (i: Record<string, unknown>) => VACCINE_ALIASES.has(String(i.type ?? "").toLowerCase()) && Number(i.start_day ?? 0) <= 0;

/** epichat/params/migrate.py migrate_v1: a flat v1 object becomes a v2-shaped object (not yet validated). */
export function migrateV1(flat: Record<string, unknown>): Record<string, unknown> {
  const interventions = (Array.isArray(flat.interventions) ? (flat.interventions as Record<string, unknown>[]) : []).map((i) => ({ ...i }));
  const day0 = interventions.filter(isV1DayZeroVaccine);
  const pick = (keys: string[]) => Object.fromEntries(keys.filter((k) => k in flat).map((k) => [k, flat[k]]));
  return {
    schema_version: 2,
    disease: {
      model: flat.disease_type ?? "sir",
      beta: flat.beta ?? DEFAULT_BETA,
      dur_exp: constantDuration(flat.dur_exp),
      dur_inf: constantDuration(flat.dur_inf ?? 10),
      dur_immune: constantDuration(flat.dur_immune),
      p_death: flat.p_death ?? 0,
      p_asymp: flat.p_asymp ?? 0.3,
      rel_trans_asymp: flat.rel_trans_asymp ?? 0.5,
      sis_waning: 0,
      sis_imm_boost: 0,
      seed: { mode: "fraction", value: flat.init_prev ?? 0.01, day: 0 },      // v1's own default: a v1 row without init_prev meant 1% (migrate.py)
      initial_immune_frac: day0.length > 0 ? Math.min(Number(day0[day0.length - 1].coverage ?? 0), 0.99) : 0,
    },
    network: pick(NETWORK_KEYS),
    demographics: pick(DEMOGRAPHICS_KEYS),
    interventions: interventions.filter((i) => !isV1DayZeroVaccine(i)),
    run: pick(RUN_KEYS),
  };
}

/** Validate like pydantic's model_validate, migrating a v1 object first; the error text has pydantic's shape so CONFIG ERROR results read the same. */
export function validateParams(input: unknown): ParamsResult {
  const data = isV1(input) ? migrateV1(input) : input;
  const r = SimParamsSchema.safeParse(data);
  if (r.success) return { ok: true, params: r.data };
  const issues = r.error.issues;
  const lines = issues.map((i) => `${i.path.length ? i.path.join(".") : "SimParams"}\n  ${i.message}`);
  const n = issues.length;
  return { ok: false, error: `${n} validation error${n === 1 ? "" : "s"} for SimParams\n${lines.join("\n")}` };
}

/** Stored parameters of either shape, or null when they no longer validate. */
export function coerceParams(input: unknown): SimParams | null {
  if (input === null || input === undefined) return null;
  const r = validateParams(input);
  return r.ok ? r.params : null;
}

export function getVaccine(p: SimParams): Intervention | null {
  return p.interventions.find((i) => i.type === "vaccine") ?? null;
}
export function getTreatment(p: SimParams): Intervention | null {
  return p.interventions.find((i) => i.type === "treatment") ?? null;
}
export function getSeasonality(p: SimParams): Intervention | null {
  return p.interventions.find((i) => i.type === "seasonality") ?? null;
}

/** The POLYMOD-inspired three-group contact matrix shared with the builder. */
export const CONTACT_MATRIX: number[][] = [
  [7.0, 2.5, 0.5],
  [2.5, 9.0, 1.5],
  [0.5, 1.5, 3.5],
];

/** Largest eigenvalue of a non-negative 3×3 matrix (its Perron root), by power iteration with Rayleigh refinement. */
export function spectralRadius3(m: number[][]): number {
  let v = [1, 1, 1];
  let lambda = 0;
  for (let k = 0; k < 2000; k++) {
    const w = m.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]);
    const norm = Math.hypot(w[0], w[1], w[2]);
    if (norm === 0) return 0;
    const next = w.map((x) => x / norm);
    const num = next.reduce((s, x, i) => s + x * (m[i][0] * next[0] + m[i][1] * next[1] + m[i][2] * next[2]), 0);
    const den = next.reduce((s, x) => s + x * x, 0);
    const estimate = num / den;
    const converged = Math.abs(estimate - lambda) <= 1e-16 * Math.abs(estimate);
    lambda = estimate;
    v = next;
    if (converged && k > 50) break;
  }
  return lambda;
}

export const CONTACT_SPECTRAL_RADIUS = spectralRadius3(CONTACT_MATRIX);
export const RANDOM_LEVERS = ["network.n_contacts", "disease.dur_inf.mean_days"] as const;
export const AGE_LEVERS = ["network.network_beta", "disease.dur_inf.mean_days"] as const;
export const HYBRID_LEVERS = ["network.household_size", "network.community_contacts"] as const;       // its ceiling is the number of contacts
/** The shares path draws ages uniformly within these bands (the builder). */
const AGE_BANDS: [number, number][] = [[0, 18], [18, 65], [65, 95]];

export function contactMatrix(p: SimParams): number[][] {
  return contactRows(p.network.contacts);
}

/** The share of agents aged lo to hi (hi excluded) when ages are uniform within the three bands. */
export function ageRangeShare(shares: readonly [number, number, number], lo: number, hi: number): number {
  return AGE_BANDS.reduce((total, [a, b], i) => total + (shares[i] * Math.max(0, Math.min(hi, b) - Math.max(lo, a))) / (b - a), 0);
}

/** Part 2, 5.5: the sum over the layers of beta_l × c_l, c_l the agent-weighted mean daily contacts of layer l (the household size itself for households). */
export function hybridContacts(p: SimParams): number {
  const n = p.network;
  const s = ageShares(p);
  const lb = n.layer_beta;
  return lb.household * n.household_size + lb.school * n.school_contacts * ageRangeShare(s, n.school_age_min, n.school_age_max)
    + lb.work * n.work_contacts * ageRangeShare(s, n.work_age_min, n.work_age_max) + lb.community * n.community_contacts;
}

/** Starsim's own R0() is not the scenario's on a network of real contacts (the hybrid network, Poisson or lasting contacts): those run as agents.
 *  On the hybrid network and with Poisson contacts the R0 here counts each contact once; with lasting contacts no formula holds (epichat/params/r0.py). */
export function r0IsApproximate(p: SimParams): boolean {
  if (p.disease.library !== null) return false;      // the run scales the library disease's rate until Starsim's own R0() is the target
  const n = p.network;
  return n.network_type === "hybrid" || n.contact_duration_days > 0 || (n.network_type === "random" && n.contacts_dist === "poisson");
}

/** How a contact saturates on the scenario's network (r0.py saturates): "lasting" on the hybrid network, "daily" with fresh Poisson contacts, else null. */
export function saturates(p: SimParams): "lasting" | "daily" | null {
  const n = p.network;
  if (n.network_type === "hybrid") return "lasting";
  if (n.network_type === "random" && n.contacts_dist === "poisson" && n.contact_duration_days === 0) return "daily";
  return null;
}

/** Transmissions per contact per day at network_beta 1, for a per-year beta. */
export function perContactRate(beta: number): number {
  return beta / 365;
}

export function asympFactor(d: DiseaseParams): number {
  return d.model === "seiar" ? 1 - d.p_asymp * (1 - d.rel_trans_asymp) : 1;
}

/** Starsim's default ages: the world's population. */
export const DEFAULT_AGE_SHARES: [number, number, number] = [0.29, 0.61, 0.1];

/** The share of agents in each age group: the fetched shares when all three are set, else the default ages'. */
export function ageShares(p: SimParams): [number, number, number] {
  const g = p.demographics;
  if (g.age_pct_under18 !== null && g.age_pct_18_64 !== null && g.age_pct_over65 !== null) return [g.age_pct_under18 / 100, g.age_pct_18_64 / 100, g.age_pct_over65 / 100];
  return DEFAULT_AGE_SHARES;
}

/** Each group's case fatality ratio: its own value, or the scalar. */
export function deathProbabilities(d: DiseaseParams): [number, number, number] {
  return [d.p_death_age.children ?? d.p_death, d.p_death_age.adults ?? d.p_death, d.p_death_age.elderly ?? d.p_death];
}

/** The population case fatality ratio, the groups weighted by their shares. */
export function weightedCfr(p: SimParams): number {
  const s = ageShares(p);
  const q = deathProbabilities(p.disease);
  return s[0] * q[0] + s[1] * q[1] + s[2] * q[2];
}

/** The mean latent period; 0 outside the latent models. */
export function exposedDays(d: DiseaseParams): number {
  return LATENT_MODELS.includes(d.model) && d.dur_exp ? d.dur_exp.mean_days : 0;
}

/** The mean infectious period. */
export function infectiousDays(d: DiseaseParams): number {
  return d.dur_inf.mean_days;
}

/** The transmission-weighted days of one infection: the infectious days scaled by the asymptomatic factor (seiar) plus the exposed days at rel_trans_exposed, whatever the track (Part 2, 4.3 and 4.4). */
export function effectiveDays(d: DiseaseParams): number {
  return infectiousDays(d) * asympFactor(d) + d.rel_trans_exposed * exposedDays(d);
}

/** The R0 per unit of daily per-contact rate: contacts × network_beta × D_eff, with the susceptibility multipliers, on the three networks (Part 2, 4.4, 5.5). */
export function contactScale(p: SimParams): number {
  const n = p.network;
  const r = [p.disease.rel_sus_age.children, p.disease.rel_sus_age.adults, p.disease.rel_sus_age.elderly];
  const s = ageShares(p);
  const meanR = s[0] * r[0] + s[1] * r[1] + s[2] * r[2];
  let contacts: number;
  if (n.network_type === "age_structured") contacts = spectralRadius3(contactMatrix(p).map((row) => row.map((v, j) => v * r[j])));
  else if (n.network_type === "hybrid") contacts = hybridContacts(p) * meanR;
  else contacts = n.n_contacts * meanR;
  return contacts * n.network_beta * effectiveDays(p.disease);
}

// 16-point Gauss-Hermite nodes and weights (weights over sqrt(pi)), for a lognormal infectious period: r0.py's GH_X, GH_W
const GH_X = [-4.688738939305819, -3.869447904860123, -3.176999161979956, -2.5462021578474814, -1.9517879909162539, -1.3802585391988809, -0.8229514491446559, -0.27348104613815244,
  0.27348104613815244, 0.8229514491446559, 1.3802585391988809, 1.9517879909162539, 2.5462021578474814, 3.176999161979956, 3.869447904860123, 4.688738939305819];
const GH_W = [1.4978147231618314e-10, 1.3094732162868187e-07, 1.5300032162487316e-05, 0.0005259849265739094, 0.007266937601184743, 0.04728475235401403, 0.15833837275094964, 0.28656852123801213,
  0.28656852123801213, 0.15833837275094964, 0.04728475235401403, 0.007266937601184743, 0.0005259849265739094, 1.5300032162487316e-05, 1.3094732162868187e-07, 1.4978147231618314e-10];

/** E[exp(-a × T)] for the infectious period T: the chance a contact kept through it escapes at rate a a day (r0.py never_infected). */
export function neverInfected(dur: DiseaseParams["dur_inf"], a: number): number {
  const m = dur.mean_days;
  if (dur.dist === "constant" || dur.sd_days === null || dur.sd_days === undefined) return Math.exp(-a * m);
  const sd = dur.sd_days;
  if (dur.dist === "gamma") return Math.pow(1 + (a * sd * sd) / m, -(m * m) / (sd * sd));
  const sigma2 = Math.log(1 + (sd * sd) / (m * m));
  const mu = Math.log(m) - sigma2 / 2;
  let total = 0;
  for (let i = 0; i < GH_X.length; i += 1) total += GH_W[i] * Math.exp(-a * Math.exp(mu + Math.sqrt(2 * sigma2) * GH_X[i]));
  return total;
}

/** ln Γ(x) for x > 0 (Lanczos, g = 7): Python's math.lgamma to about 1e-14. */
function lgamma(x: number): number {
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
  const y = x - 1;
  let sum = c[0];
  for (let i = 1; i < 9; i += 1) sum += c[i] / (y + i);
  const t = y + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (y + 0.5) * Math.log(t) - t + Math.log(sum);
}

/** The regularized lower incomplete gamma function P(a, x): r0.py gamma_p, step for step. */
function gammaP(a: number, x: number): number {
  if (x <= 0) return 0;
  const front = Math.exp(-x + a * Math.log(x) - lgamma(a));
  if (x < a + 1) {
    let term = 1 / a;
    let total = term;
    for (let n = 1; n < 2000; n += 1) {
      term *= x / (a + n);
      total += term;
      if (term < total * 1e-16) break;
    }
    return total * front;
  }
  const tiny = 1e-300;
  let b = x + 1 - a;
  let c = 1 / tiny;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 2000; i += 1) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < tiny) d = tiny;
    c = b + an / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < 1e-16) break;
  }
  return 1 - front * h;
}

const SUS_LEVELS = 5;
const LEVELS = new Map<number, number[]>();
/** The mean of each of five equal-probability classes of a gamma with mean 1 and this coefficient of variation: the susceptibility
 *  classes the model is built with (r0.py susceptibility_levels); [1] for none. */
export function susceptibilityLevels(cv: number): number[] {
  if (cv <= 0) return [1];
  const known = LEVELS.get(cv);
  if (known) return known;
  const a = 1 / (cv * cv);
  const upper = [0];
  for (let k = 1; k < SUS_LEVELS; k += 1) {
    let lo = 0;
    let hi = a + 1;
    while (gammaP(a, hi) < k / SUS_LEVELS) hi *= 2;
    for (let i = 0; i < 200; i += 1) {
      const mid = (lo + hi) / 2;
      if (mid === lo || mid === hi) break;
      if (gammaP(a, mid) < k / SUS_LEVELS) lo = mid;
      else hi = mid;
    }
    upper.push(gammaP(a + 1, hi));
  }
  upper.push(1);
  const levels = Array.from({ length: SUS_LEVELS }, (_, k) => (upper[k + 1] - upper[k]) * SUS_LEVELS);
  if (LEVELS.size < 64) LEVELS.set(cv, levels);
  return levels;
}

/** The expected infections of one daily contact slot at per-contact rate a a day (r0.py infections_per_contact). */
function infectionsPerContact(p: SimParams, a: number, how: "lasting" | "daily"): number {
  const d = p.disease;
  const tracks: [number, number][] = d.model === "seiar" ? [[1 - d.p_asymp, 1], [d.p_asymp, d.rel_trans_asymp]] : [[1, 1]];
  const latent = exposedDays(d);
  const shares = ageShares(p);
  const byAge = [d.rel_sus_age.children, d.rel_sus_age.adults, d.rel_sus_age.elderly];
  const levels = susceptibilityLevels(d.rel_sus_cv);
  let total = 0;
  for (let g = 0; g < 3; g += 1) {
    for (const level of levels) {
      const r = byAge[g] * level;
      for (const [weight, f] of tracks) {
        const got = how === "lasting"
          ? 1 - neverInfected(d.dur_inf, a * r * f) * Math.exp(-a * r * d.rel_trans_exposed * latent)
          : infectiousDays(d) * (1 - Math.exp(-a * r * f)) + latent * (1 - Math.exp(-a * r * d.rel_trans_exposed));
        total += (shares[g] * weight * got) / levels.length;
      }
    }
  }
  return total;
}

/** The R0 a beta gives on the scenario's network (r0.py r0_at): the rate formula where contact is well mixed or by a matrix and with lasting
 *  contacts (approximate there); each contact counted once on the hybrid network and with Poisson contacts. */
export function r0At(p: SimParams, beta: number): number {
  const how = saturates(p);
  if (how === null) return contactScale(p) * perContactRate(beta);
  const n = p.network;
  const a = perContactRate(beta) * n.network_beta;
  if (how === "daily") return n.n_contacts * infectionsPerContact(p, a, how);
  const s = ageShares(p);
  const lb = n.layer_beta;
  const layers: [number, number][] = [[n.household_size, lb.household], [n.school_contacts * ageRangeShare(s, n.school_age_min, n.school_age_max), lb.school],
    [n.work_contacts * ageRangeShare(s, n.work_age_min, n.work_age_max), lb.work], [n.community_contacts, lb.community]];
  let total = 0;
  for (const [c, b] of layers) total += c * infectionsPerContact(p, a * b, how);
  return total;
}

/** schema_v2.py LAYER_NEEDS. */
const LAYER_NEEDS = "the age-structured network with a country's own contact matrix (fetch_demographics sets it, unchanged since), or the hybrid network; elsewhere use all";

/** The registry's upper bound on disease.beta. */
export const BETA_MAX = 1000;

export function approxR0(p: SimParams): number {
  if (p.disease.library !== null) return p.disease.r0_target ?? 0;
  return r0At(p, p.disease.beta);
}

/** The R0 with the per-contact rate cut by a share (r0.py r0_reduced): on a network of real contacts less than proportionally. */
export function r0Reduced(p: SimParams, scale: number): number {
  if (p.disease.library !== null) return (p.disease.r0_target ?? 0) * (1 - scale);
  return r0At(p, p.disease.beta * (1 - scale));
}

/** The R0 at the largest beta the registry allows. */
export function maxR0(p: SimParams): number {
  return r0At(p, BETA_MAX);
}

export class R0UnreachableError extends Error {
  constructor(
    public readonly target: number,
    public readonly maximum: number,
    public readonly levers: readonly string[],
  ) {
    super(`R0 ${target} is not reachable: the most the contacts and infectious period can carry is ${maximum.toFixed(2)}; raise ${levers.join(" or ")}`);
    this.name = "R0UnreachableError";
  }
}

/** The beta whose approxR0 is targetR0 on the current network; throws R0UnreachableError when none exists. Unclamped. */
export function calibrateBeta(p: SimParams, targetR0: number): number {
  const scale = contactScale(p);
  if (scale <= 0 || targetR0 > maxR0(p)) {
    const levers = p.network.network_type === "hybrid" ? HYBRID_LEVERS : p.network.network_type === "age_structured" ? AGE_LEVERS : RANDOM_LEVERS;
    throw new R0UnreachableError(targetR0, maxR0(p), levers);
  }
  if (saturates(p) === null) return (365 * targetR0) / scale;
  let lo = 0;
  let hi = BETA_MAX;          // r0At rises with beta: halve the bracket until the R0 is the target to a part in a million million, as r0.py does
  for (let i = 0; i < 200; i += 1) {
    const mid = (lo + hi) / 2;
    const value = r0At(p, mid);
    if (Math.abs(value - targetR0) <= 1e-12 * targetR0 || mid === lo || mid === hi) return mid;
    if (value < targetR0) lo = mid;
    else hi = mid;
  }
  return hi;
}

/** The agent's clamp-and-round applied to every calibrated beta. */
export function clampBeta(beta: number): number {
  return pyRound(Math.max(0.001, Math.min(BETA_MAX, beta)), 6);
}

export function withR0(p: SimParams, targetR0: number): SimParams {
  if (p.disease.library !== null) return { ...p, disease: { ...p.disease, r0_target: targetR0 } };
  return { ...p, disease: { ...p.disease, beta: clampBeta(calibrateBeta(p, targetR0)) } };
}

/** After a change, hold the R0 the user confirmed; a changed beta means a new intended R0, read on the network it was set on (so the beta comes back unchanged). Unchanged when unreachable. */
export function recalibrateBeta(p: SimParams, r0Before: number, before: SimParams): SimParams {
  if (p.disease.library !== null) return p;          // its R0 is the target itself, whatever else changes
  const target = Math.abs(p.disease.beta - before.disease.beta) > 1e-4 ? approxR0(p) : r0Before;
  try {
    return withR0(p, target);
  } catch (e) {
    if (e instanceof R0UnreachableError) return p;
    throw e;
  }
}
