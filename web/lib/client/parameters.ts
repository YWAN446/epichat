/**
 * The panel's Parameters section, generated from the registry (follow-up spec, section 8): one row per parameter
 * or per natural bundle of parameters, each naming the registry paths it covers, in five groups in the registry's
 * module order. A test walks the registry and fails when a parameter that applies to a scenario is covered by no
 * row or by two, and another changes every covered path and fails when the row does not move, so the section can
 * neither fall behind the registry nor cover a value without showing it. The same rows feed the runs panel and
 * the report's appendix.
 */
import { NO_AGENTS } from "@/lib/client/format";
import { agentsRequired, runsAsAgents } from "@/lib/sim/solver";
import { AGE_GROUPS, approxR0, immuneAtStart, deathProbabilities, type SimParams } from "@/lib/sim/params";
import { flattenParams, getPath } from "@/lib/sim/paths";
import { commaInt, fmtValue } from "@/lib/sim/pyformat";
import { calibrationSetting } from "@/lib/sim/calibration";
import { appliesOn, appliesTo, defaultOf, specFor } from "@/lib/sim/registry";
import { COMPARTMENTAL_START_PEOPLE } from "@/lib/sim/units";
import { libraryModel, libraryValueText } from "@/lib/sim/library";
import { AGE_SOURCE_LABELS, LEVER_LABELS, SOLVER_LABELS, ageStructure, contactsSourceLabel, countryName, durationText, fitText, formatQuantity, interventionLines, networkLabel, seedText } from "./format";

/**
 * Where a value came from, in plain words (spec 8.4). "set in chat" is every value set in the conversation that is not
 * the database's, a fetch's, a default or an assumption: the user's own, the agent's choice, or what a tool computed to
 * hold an R0 or keep a fitted value; the page cannot tell these apart, so it does not say "you". "set by the run" is a
 * value the run itself changed (a fitted lever, demographics the service filled). reference arrives
 * with the chosen references of section 9.
 */
export type SourceTag = "database" | "fetched" | "default" | "assumption" | "set in chat" | "set by the run" | "reference";
export type ParameterGrid = { columns: string[]; rows: string[][] };
export type ParameterRow = {
  label: string;
  value: string;
  /** The row in full for a flat list (the runs panel, the report): what the section shows as a grid, written out. */
  detail?: string;
  /** The registry paths the row covers on this scenario; empty for a derived row. */
  paths: string[];
  /** In the default view: a derived row, a core parameter, or a value that is not the registry default. */
  shown: boolean;
  /** Every source its values have; only the ones that are not a default when there is one. Empty without sources. */
  sources: SourceTag[];
  /** For a row tagged reference: the chosen reference's title and year (follow-up spec 9.4). */
  note?: string;
  grid?: ParameterGrid;
};
export type GroupId = "disease" | "network" | "demographics" | "interventions" | "run";
export type ParameterGroup = { id: GroupId; title: string; rows: ParameterRow[]; lines?: string[] };

type RowSpec = {
  label: string;
  /** Registry paths, the leading one first. */
  paths: string[];
  text: (p: SimParams) => string;
  grid?: (p: SimParams) => ParameterGrid;
  detail?: (p: SimParams) => string;
  /** A derived row's own rule for the default view; a row with paths follows the registry's tiers and defaults. */
  show?: (p: SimParams) => boolean;
  /** In the default view whatever its values: the row is the only description of something the scenario has. */
  always?: boolean;
  /** Only in the section: the formula's R0 of a run's own, possibly fitted, beta is not the R0 a list of that run should state. */
  sectionOnly?: boolean;
};

const at = (p: SimParams, path: string): unknown => getPath(p as unknown as Record<string, unknown>, path);
const yesNo = (value: unknown): string => (value ? "yes" : "no");
const times = (value: unknown): string => `×${fmtValue(value)}`;
const duration = (p: SimParams, name: "dur_exp" | "dur_inf" | "dur_immune"): string => {
  const d = p.disease[name];
  return d ? durationText(d) : "not set";
};
const three = (base: string): string[] => ["children", "adults", "elderly"].map((group) => `${base}.${group}`);
const CONTACT_GROUPS = ["children", "adults", "elderly"] as const;
const CONTACT_CELLS = CONTACT_GROUPS.flatMap((source) => CONTACT_GROUPS.map((target) => `network.contacts.${source}_${target}`));
const contact = (p: SimParams, source: string, target: string): string => fmtValue(at(p, `network.contacts.${source}_${target}`));
const LAYERS = [["School", "school"], ["Workplace", "work"], ["Community", "community"]] as const;

/** The disease rows a library disease keeps: the rest are EpiChat's own structures' values, which its run does not use. */
const LIBRARY_ROWS = new Set(["R₀ (approx.)", "Model", "Initial infections", "Initially immune", "Immune from past infection"]);

const DISEASE: RowSpec[] = [
  { label: "R₀ (approx.)", paths: [], text: (p) => approxR0(p).toFixed(1), show: () => true, sectionOnly: true },
  { label: "Model", paths: ["disease.model", "disease.library", "disease.r0_target"], text: (p) => libraryModel(p.disease.library)?.label ?? p.disease.model.toUpperCase() },
  { label: "Transmission rate (β)", paths: ["disease.beta"], text: (p) => `${fmtValue(p.disease.beta)} per year` },
  { label: "Infectious period", paths: ["disease.dur_inf.mean_days", "disease.dur_inf.dist", "disease.dur_inf.sd_days"], text: (p) => duration(p, "dur_inf") },
  { label: "Exposed period", paths: ["disease.dur_exp.mean_days", "disease.dur_exp.dist", "disease.dur_exp.sd_days"], text: (p) => duration(p, "dur_exp") },
  { label: "Immunity duration", paths: ["disease.dur_immune.mean_days", "disease.dur_immune.dist", "disease.dur_immune.sd_days"], text: (p) => duration(p, "dur_immune") },
  { label: "Death probability", paths: ["disease.p_death"], text: (p) => formatQuantity(p.disease.p_death, "fraction") },
  {
    label: "Fatality by age", paths: three("disease.p_death_age"),
    text: (p) => (Object.values(p.disease.p_death_age).some((v) => v !== null) ? deathProbabilities(p.disease).map((q, i) => `${AGE_GROUPS[i]} ${formatQuantity(q, "fraction")}`).join(", ") : "same for every age"),
  },
  { label: "Asymptomatic share", paths: ["disease.p_asymp"], text: (p) => formatQuantity(p.disease.p_asymp, "fraction") },
  { label: "Asymptomatic transmission", paths: ["disease.rel_trans_asymp"], text: (p) => `${formatQuantity(p.disease.rel_trans_asymp, "fraction")} of symptomatic` },
  { label: "Presymptomatic transmission", paths: ["disease.rel_trans_exposed"], text: (p) => (p.disease.rel_trans_exposed > 0 ? `${formatQuantity(p.disease.rel_trans_exposed, "fraction")} of the infectious value` : "none") },
  { label: "Variation in susceptibility", paths: ["disease.rel_sus_cv"], text: (p) => (p.disease.rel_sus_cv > 0 ? `CV ${fmtValue(p.disease.rel_sus_cv)}` : "none") },
  { label: "Susceptibility by age", paths: three("disease.rel_sus_age"), text: (p) => `children ${times(p.disease.rel_sus_age.children)}, adults ${times(p.disease.rel_sus_age.adults)}, elderly ${times(p.disease.rel_sus_age.elderly)}` },
  { label: "Immunity waning", paths: ["disease.sis_waning"], text: (p) => `${fmtValue(p.disease.sis_waning)} per year` },
  { label: "Immunity boost", paths: ["disease.sis_imm_boost"], text: (p) => fmtValue(p.disease.sis_imm_boost) },
  {
    label: "Initial infections", paths: ["disease.seed.value", "disease.seed.mode", "disease.seed.day"],
    // the default share is a compartmental run's only up to a number of people (units.ts compartmentalStart); after such a run the row shows the people
    text: (p) => seedText(p.disease.seed) + (p.disease.seed.mode === "fraction" && p.disease.seed.value === defaultOf<number>("disease.seed.value") && !p.run.calibration && !runsAsAgents(p) ? `, at most ${COMPARTMENTAL_START_PEOPLE} people in a compartmental run` : ""),
  },
  { label: "Initially immune", paths: ["disease.initial_immune_frac", "disease.vaccinated_under_age"], text: (p) => formatQuantity(p.disease.initial_immune_frac, "fraction") + (p.disease.vaccinated_under_age !== null && p.disease.initial_immune_frac > 0 ? ` of people under ${p.disease.vaccinated_under_age}` : "") },
  {
    label: "Immune from past infection", paths: ["disease.past_infection_frac", "disease.past_infection_min_age"],
    // with vaccination too, the share the run starts with: the two taken as independent
    text: (p) => formatQuantity(p.disease.past_infection_frac, "fraction")
      + (p.disease.past_infection_min_age !== null && p.disease.past_infection_frac > 0 ? ` of people ${p.disease.past_infection_min_age} and over` : "")
      + (p.disease.past_infection_frac > 0 && p.disease.initial_immune_frac > 0 ? ` (with vaccination, ${p.disease.vaccinated_under_age !== null || p.disease.past_infection_min_age !== null ? `about ${formatQuantity(Math.round(immuneAtStart(p) * 100) / 100, "fraction")}` : formatQuantity(immuneAtStart(p), "fraction")} of everyone immune at the start)` : ""),
  },
];

const NETWORK: RowSpec[] = [
  { label: "Contact network", paths: ["network.network_type"], text: (p) => networkLabel(p.network) },
  { label: "Contacts per day", paths: ["network.n_contacts"], text: (p) => fmtValue(p.network.n_contacts) },
  { label: "Contacts distribution", paths: ["network.contacts_dist"], text: (p) => (p.network.contacts_dist === "poisson" ? "Poisson" : "constant") },
  { label: "Contact duration", paths: ["network.contact_duration_days"], text: (p) => (p.network.contact_duration_days > 0 ? formatQuantity(p.network.contact_duration_days, "days") : "a fresh contact every day") },
  { label: "Network transmission multiplier", paths: ["network.network_beta"], text: (p) => times(p.network.network_beta) },
  {
    label: "Contact matrix", paths: ["network.contacts_source", ...CONTACT_CELLS], always: true,
    text: (p) => contactsSourceLabel(p.network.contacts_source),
    // a person of the row's group has this many contacts a day with the column's group. The stored cell network.contacts.<s>_<t>
    // is what a person of t has with s (registry.py), so the row's own contacts are the cells that end in the row's group
    // (network audit, 2026-12-07: the grid read the other way round, an elderly person's contacts with children as a child's).
    grid: (p) => ({ columns: ["a person among / contacts a day with", ...CONTACT_GROUPS], rows: CONTACT_GROUPS.map((person) => [person, ...CONTACT_GROUPS.map((other) => contact(p, other, person))]) }),
    detail: (p) => `${contactsSourceLabel(p.network.contacts_source)}: ${CONTACT_GROUPS.map((person) => `${person} ${CONTACT_GROUPS.map((other) => contact(p, other, person)).join(" / ")}`).join(", ")} a day with ${CONTACT_GROUPS.join(" / ")}`,
  },
  { label: "Household size", paths: ["network.household_size"], text: (p) => `${fmtValue(p.network.household_size)} people` },
  {
    label: "Layers",
    paths: ["network.school_contacts", "network.work_contacts", "network.community_contacts", "network.layer_beta.household", "network.layer_beta.school", "network.layer_beta.work", "network.layer_beta.community"],
    text: (p) => `school ${fmtValue(at(p, "network.school_contacts"))}, work ${fmtValue(at(p, "network.work_contacts"))}, community ${fmtValue(at(p, "network.community_contacts"))} contacts a day`,
    grid: (p) => ({
      columns: ["Layer", "Contacts per day", "Transmissibility"],
      rows: [["Household", "the household", times(at(p, "network.layer_beta.household"))], ...LAYERS.map(([name, key]) => [name, fmtValue(at(p, `network.${key}_contacts`)), times(at(p, `network.layer_beta.${key}`))])],
    }),
    detail: (p) => [`household ${times(at(p, "network.layer_beta.household"))}`, ...LAYERS.map(([name, key]) => `${name.toLowerCase()} ${fmtValue(at(p, `network.${key}_contacts`))} a day ${times(at(p, `network.layer_beta.${key}`))}`)].join("; "),
  },
  {
    label: "School and working ages", paths: ["network.school_age_min", "network.school_age_max", "network.work_age_min", "network.work_age_max"],
    text: (p) => `school ${fmtValue(at(p, "network.school_age_min"))} to ${fmtValue(at(p, "network.school_age_max"))}, work ${fmtValue(at(p, "network.work_age_min"))} to ${fmtValue(at(p, "network.work_age_max"))}`,
  },
];

const DEMOGRAPHICS: RowSpec[] = [
  {
    label: "Births and deaths", paths: ["demographics.use_demographics", "demographics.birth_rate", "demographics.death_rate"],
    text: (p) => (p.demographics.use_demographics ? `${fmtValue(p.demographics.birth_rate)} and ${fmtValue(p.demographics.death_rate)} per 1,000 per year` : "not modelled"),
  },
  {
    label: "Age structure", paths: ["demographics.age_pct_under18", "demographics.age_pct_18_64", "demographics.age_pct_over65"],
    text: (p) => {
      const g = p.demographics;
      return g.age_pct_under18 !== null && g.age_pct_18_64 !== null && g.age_pct_over65 !== null ? ageStructure({ "0-17": g.age_pct_under18, "18-64": g.age_pct_18_64, "65+": g.age_pct_over65 }) : "Starsim's default ages";
    },
  },
  { label: "Country", paths: ["demographics.country"], text: (p) => (p.demographics.country ? countryName(p.demographics.country) : "not set") },
  { label: "Fill demographics from the country", paths: ["demographics.auto_demographics"], text: (p) => yesNo(at(p, "demographics.auto_demographics")) },
  { label: "Demographics year", paths: ["demographics.demographics_year"], text: (p) => String(at(p, "demographics.demographics_year")) },
  { label: "Demographics source", paths: ["demographics.demographics_source"], text: (p) => String(at(p, "demographics.demographics_source") ?? "none") },
  { label: "Age source", paths: ["demographics.age_source"], text: (p) => AGE_SOURCE_LABELS[String(at(p, "demographics.age_source"))] ?? String(at(p, "demographics.age_source")) },
];

const RUN: RowSpec[] = [
  { label: "Agents", paths: ["run.n_agents"], text: (p) => (p.run.solver === "ode" && !agentsRequired(p) ? NO_AGENTS : commaInt(p.run.n_agents)) },
  { label: "Duration", paths: ["run.sim_dur_years"], text: (p) => formatQuantity(p.run.sim_dur_years, "years") },
  { label: "Replicates", paths: ["run.n_replicates"], text: (p) => (p.run.n_replicates > 1 && p.run.solver === "ode" && !agentsRequired(p) ? `${fmtValue(p.run.n_replicates)} (not used: a compartmental run has no chance in it, so it runs once)` : fmtValue(p.run.n_replicates)) },
  { label: "Run as", paths: ["run.solver"], text: (p) => (agentsRequired(p) ? `${SOLVER_LABELS.abm}, which this scenario needs` : p.run.solver === null ? "not chosen yet" : SOLVER_LABELS[p.run.solver]) },
  // the service runs an unset seed as seed 1 (and 1, 2, 3… for replicates), so an unchanged scenario reruns identically
  { label: "Random seed", paths: ["run.rand_seed"], text: (p) => (p.run.rand_seed === null ? "1 (not set)" : fmtValue(p.run.rand_seed)) },
  {
    label: "Fitted to", paths: ["run.fit.target", "run.fit.value", "run.fit.lever"],
    text: (p) => (p.run.fit ? `${fitText(p.run.fit.target, p.run.fit.value)} by moving ${LEVER_LABELS[p.run.fit.lever] ?? p.run.fit.lever}` : "not fitted"),
    show: (p) => p.run.fit !== null,
  },
  { label: "Calibrated to", paths: [], text: (p) => (p.run.calibration ? calibrationSetting(p.run.calibration) : "not calibrated"), show: (p) => p.run.calibration !== null },
];

const GROUPS: { id: GroupId; title: string; specs: RowSpec[] }[] = [
  { id: "disease", title: "Disease", specs: DISEASE },
  { id: "network", title: "Contact network", specs: NETWORK },
  { id: "demographics", title: "Demographics", specs: DEMOGRAPHICS },
  { id: "interventions", title: "Interventions", specs: [] },
  { id: "run", title: "Run", specs: RUN },
];
const SECTION_ONLY = new Set(GROUPS.flatMap((group) => group.specs.filter((spec) => spec.sectionOnly).map((spec) => spec.label)));

/** Equal, with a relative tolerance for numbers; null and an absent value are the same. */
function same(a: unknown, b: unknown): boolean {
  if (a === null || a === undefined) return b === null || b === undefined;
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
  return a === b;
}

const TAGS: Record<string, SourceTag> = { user: "set in chat", database: "database", fetch: "fetched", illustrative: "assumption", default: "default", reference: "reference", run: "set by the run" };

/**
 * A row's tags from its paths' sources (spec 8.4). The payload sends the sources that are not defaults, so with sources a
 * path that was not sent is a default. None without sources, for a derived row, or for a word that is not one of ours. A
 * row whose values have several sources shows each one, the defaults left out when there is another: a database mean
 * with an assumed spread is "database, assumption".
 */
export function sourceTags(paths: string[], sources?: Record<string, string> | null): SourceTag[] {
  if (!sources) return [];
  const tags: SourceTag[] = [];
  for (const path of paths) {
    const word = Object.hasOwn(sources, path) ? sources[path] : "default";
    const tag = Object.hasOwn(TAGS, word) ? TAGS[word] : null;
    if (tag && !tags.includes(tag)) tags.push(tag);
  }
  const named = tags.filter((tag) => tag !== "default");
  return named.length > 0 ? named : tags;
}

/** The scenario's parameters in five groups, every row that applies to its model and network. */
export function parameterGroups(p: SimParams, sources?: Record<string, string> | null, references?: Record<string, string> | null): ParameterGroup[] {
  const flat = flattenParams(p as unknown as Record<string, unknown>);
  const model = p.disease.model;
  const network = p.network.network_type;
  const library = libraryModel(p.disease.library);
  return GROUPS.map(({ id, title, specs }) => {
    const rows: ParameterRow[] = [];
    for (const spec of specs) {
      const covered = spec.paths.filter((path) => {
        const entry = specFor(path);
        return entry !== null && appliesTo(entry, model) && appliesOn(entry, network);
      });
      if (spec.paths.length > 0 && covered.length === 0) continue;                  // not a parameter of this model or network
      if (library && id === "disease" && !LIBRARY_ROWS.has(spec.label)) continue;    // a library disease keeps its own values, listed below
      const shown = spec.show
        ? spec.show(p)
        : spec.always === true || covered.some((path) => {
            const entry = specFor(path)!;
            // an absent block (no latent period set, no fit) holds its defaults
            return entry.tier === "core" || !same(path in flat ? flat[path] : entry.default, entry.default);
          });
      const tags = sourceTags(covered, sources);
      // the title of a chosen reference, only beside its tag: a note whose tag is gone is stale
      const notes = tags.includes("reference") && references ? covered.filter((path) => sources?.[path] === "reference" && Object.hasOwn(references, path)).map((path) => references[path]) : [];
      rows.push({
        label: spec.label, value: spec.text(p), paths: covered, shown, sources: tags, ...(notes.length > 0 ? { note: [...new Set(notes)].join("; ") } : {}),
        ...(spec.detail ? { detail: spec.detail(p) } : {}), ...(spec.grid ? { grid: spec.grid(p) } : {}),
      });
    }
    if (library && id === "disease") {
      // the library's own values, as the run uses them; not paths of the scenario, so they carry no tag and cannot be edited
      for (const par of library.parameters) rows.push({ label: par.label, value: libraryValueText(library, par), paths: [], shown: true, sources: [] });
    }
    return id === "interventions" ? { id, title, rows, lines: interventionLines(p) } : { id, title, rows };
  });
}

const listed = (row: ParameterRow): boolean => !SECTION_ONLY.has(row.label);
const written = (row: ParameterRow): string => row.detail ?? row.value;

/** The default view as label and value pairs, in group order, each row written out in full: the runs panel's list. */
export function defaultRows(p: SimParams): [string, string][] {
  return parameterGroups(p).flatMap((group) => group.rows.filter((row) => row.shown && listed(row)).map((row) => [row.label, written(row)] as [string, string]));
}

/** Every registry path the scenario's rows cover (the coverage test compares it with the registry). */
export function coveredPaths(p: SimParams): string[] {
  return parameterGroups(p).flatMap((group) => group.rows.flatMap((row) => row.paths));
}

/**
 * The report's "Effective parameters" table (spec 8.5): every row at least one run shows by default, in group order, with each
 * run's own value written out in full; null where the row is not a parameter of that run's model or network. The interventions
 * are one row, when a run has any.
 */
export function parameterTable(runs: SimParams[]): { label: string; values: (string | null)[] }[] {
  const perRun = runs.map((p) => parameterGroups(p));
  const table: { label: string; values: (string | null)[] }[] = [];
  GROUPS.forEach((group, index) => {
    if (group.id === "interventions") {
      const lines = perRun.map((groups) => groups[index].lines ?? []);
      if (lines.some((own) => own.length > 0)) table.push({ label: "Interventions", values: lines.map((own) => (own.length > 0 ? own.join("; ") : "none")) });
      return;
    }
    for (const spec of group.specs) {
      if (spec.sectionOnly) continue;
      const rows = perRun.map((groups) => groups[index].rows.find((row) => row.label === spec.label));
      if (rows.some((row) => row?.shown)) table.push({ label: spec.label, values: rows.map((row) => (row ? written(row) : null)) });
    }
    if (group.id === "disease") {
      // a library model's own values (rows with no spec), for the runs that used it
      const known = new Set(group.specs.map((spec) => spec.label));
      const own = [...new Set(perRun.flatMap((groups) => groups[index].rows.filter((row) => !known.has(row.label)).map((row) => row.label)))];
      for (const label of own) table.push({ label, values: perRun.map((groups) => { const row = groups[index].rows.find((r) => r.label === label); return row ? written(row) : null; }) });
    }
  });
  return table;
}
