/**
 * The panel's Parameters section, generated from the registry (follow-up spec, section 8): one row per parameter
 * or per natural bundle of parameters, each naming the registry paths it covers, in five groups in the registry's
 * module order. A test walks the registry and fails when a parameter that applies to a scenario is covered by no
 * row or by two, and another changes every covered path and fails when the row does not move, so the section can
 * neither fall behind the registry nor cover a value without showing it. The same rows feed the runs panel and
 * the report's appendix. The builders take the catalogue first: the screen passes the page's, the report `en`.
 */
import { en, type Catalogue } from "@/lib/i18n/catalogue/en";
import { agentsRequired } from "@/lib/sim/solver";
import { AGE_GROUPS, approxR0, immuneAtStart, deathProbabilities, type FIT_LEVERS, type SimParams } from "@/lib/sim/params";
import { flattenParams, getPath } from "@/lib/sim/paths";
import { commaInt, fmtValue } from "@/lib/sim/pyformat";
import { calibrationSetting } from "@/lib/sim/calibration";
import { appliesOn, appliesTo, specFor } from "@/lib/sim/registry";
import { libraryLabel, libraryModel, libraryValueText } from "@/lib/sim/library";
import { entryOf } from "@/lib/records";
import { ageStructure, contactsSourceLabel, countryName, durationText, fitText, formatQuantity, importsText, interventionLines, libraryModelName, networkLabel, runDuration, seedText } from "./format";

/**
 * Where a value came from (spec 8.4), as a code the section shows in plain words (t.parameters.sourceTags). chat ("set in chat")
 * is every value set in the conversation that is not the database's, a fetch's, a default or an assumption: the user's own,
 * the agent's choice, or what a tool computed to hold an R0 or keep a fitted value; the page cannot tell these apart, so it
 * does not say "you". run ("set by the run") is a value the run itself changed (a fitted lever, demographics the service
 * filled). reference arrives with the chosen references of section 9.
 */
export type SourceTag = "database" | "fetched" | "default" | "assumption" | "chat" | "run" | "reference";
/** The rows the registry's parameters make, by their id: t.parameters.rows names each, so a label missing in a language does not compile. */
export type SpecRowId =
  | "r0" | "model" | "transmission_rate" | "infectious_period" | "exposed_period" | "immunity_duration" | "death_probability" | "fatality_by_age"
  | "asymptomatic_share" | "asymptomatic_transmission" | "presymptomatic_transmission" | "susceptibility_variation" | "susceptibility_by_age"
  | "immunity_waning" | "immunity_boost" | "initial_infections" | "imported_cases" | "initially_immune" | "past_infection"
  | "contact_network" | "contacts_per_day" | "contacts_distribution" | "contact_duration" | "network_multiplier" | "contact_matrix" | "household_size"
  | "layers" | "school_and_work_ages" | "births_and_deaths" | "age_structure" | "country" | "auto_demographics" | "demographics_year"
  | "demographics_source" | "age_source" | "agents" | "duration" | "replicates" | "solver" | "random_seed" | "fitted_to" | "calibrated_to";
/** A row's id: a spec's, or a library model's own value (by its name in data/library_models.json, which the code does not know). */
export type ParameterRowId = SpecRowId | `library_${string}`;
/** A grid's column, or the head of one of its rows: the code finds it by its id, a person reads its label. */
export type GridCell = { id: string; label: string };
export type ParameterGrid = { columns: GridCell[]; rows: [GridCell, ...string[]][] };
export type ParameterRow = {
  /** Unique within the section and the report's table: what the code finds a row by. */
  id: ParameterRowId;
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
/** `about` is what the group's list is of, read by a screen reader after "Show all". */
export type ParameterGroup = { id: GroupId; title: string; about: string; rows: ParameterRow[]; lines?: string[] };

type RowSpec = {
  id: SpecRowId;
  /** Registry paths, the leading one first. */
  paths: string[];
  text: (t: Catalogue, p: SimParams) => string;
  grid?: (t: Catalogue, p: SimParams) => ParameterGrid;
  detail?: (t: Catalogue, p: SimParams) => string;
  /** A derived row's own rule for the default view; a row with paths follows the registry's tiers and defaults. */
  show?: (p: SimParams) => boolean;
  /** In the default view whatever its values: the row is the only description of something the scenario has. */
  always?: boolean;
  /** Only in the section: the formula's R0 of a run's own, possibly fitted, beta is not the R0 a list of that run should state. */
  sectionOnly?: boolean;
};

const at = (p: SimParams, path: string): unknown => getPath(p as unknown as Record<string, unknown>, path);
const num = (p: SimParams, path: string): number => at(p, path) as number;
const yesNo = (t: Catalogue, value: unknown): string => (value ? t.parameters.values.yes : t.parameters.values.no);
const times = (value: unknown): string => `×${fmtValue(value)}`;
const share = (t: Catalogue, value: number): string => formatQuantity(t, value, "fraction");
const duration = (t: Catalogue, p: SimParams, name: "dur_exp" | "dur_inf" | "dur_immune"): string => {
  const d = p.disease[name];
  return d ? durationText(t, d) : t.parameters.values.notSet;
};
/** Each age group's value, in the groups' order, joined as a list: "children ×1, adults ×1, elderly ×1". */
const perGroup = (t: Catalogue, value: (group: (typeof AGE_GROUPS)[number], index: number) => string): string =>
  t.quantities.phrases(AGE_GROUPS.map((group, index) => t.parameters.values.perGroup(t.parameters.ageGroups[group], value(group, index))));
const three = (base: string): string[] => AGE_GROUPS.map((group) => `${base}.${group}`);
const CONTACT_CELLS = AGE_GROUPS.flatMap((source) => AGE_GROUPS.map((target) => `network.contacts.${source}_${target}`));
const contact = (p: SimParams, source: string, target: string): string => fmtValue(at(p, `network.contacts.${source}_${target}`));
const LAYERS = ["school", "work", "community"] as const;
/** What a fit moved, by the lever's path: t.parameters.levers names each. */
const LEVERS: Record<(typeof FIT_LEVERS)[number], keyof Catalogue["parameters"]["levers"]> = {
  "disease.beta": "beta", "network.network_beta": "network_beta", "disease.rel_sus_cv": "rel_sus_cv", "behavior_response.scale": "behavior_response",
};

/** The disease rows a library disease keeps: the rest are EpiChat's own structures' values, which its run does not use. */
const LIBRARY_ROWS = new Set<SpecRowId>(["r0", "model", "initial_infections", "imported_cases", "initially_immune", "past_infection"]);

const DISEASE: RowSpec[] = [
  { id: "r0", paths: [], text: (_t, p) => approxR0(p).toFixed(1), show: () => true, sectionOnly: true },
  { id: "model", paths: ["disease.model", "disease.library", "disease.r0_target"], text: (t, p) => libraryModelName(t, p.disease.library) ?? p.disease.model.toUpperCase() },
  { id: "transmission_rate", paths: ["disease.beta"], text: (t, p) => formatQuantity(t, p.disease.beta, "per year") },
  { id: "infectious_period", paths: ["disease.dur_inf.mean_days", "disease.dur_inf.dist", "disease.dur_inf.sd_days"], text: (t, p) => duration(t, p, "dur_inf") },
  { id: "exposed_period", paths: ["disease.dur_exp.mean_days", "disease.dur_exp.dist", "disease.dur_exp.sd_days"], text: (t, p) => duration(t, p, "dur_exp") },
  { id: "immunity_duration", paths: ["disease.dur_immune.mean_days", "disease.dur_immune.dist", "disease.dur_immune.sd_days"], text: (t, p) => duration(t, p, "dur_immune") },
  { id: "death_probability", paths: ["disease.p_death"], text: (t, p) => share(t, p.disease.p_death) },
  {
    id: "fatality_by_age", paths: three("disease.p_death_age"),
    text: (t, p) => {
      if (!Object.values(p.disease.p_death_age).some((v) => v !== null)) return t.parameters.values.sameForEveryAge;
      const q = deathProbabilities(p.disease);
      return perGroup(t, (_group, i) => share(t, q[i]));
    },
  },
  { id: "asymptomatic_share", paths: ["disease.p_asymp"], text: (t, p) => share(t, p.disease.p_asymp) },
  { id: "asymptomatic_transmission", paths: ["disease.rel_trans_asymp"], text: (t, p) => t.parameters.values.ofSymptomatic(share(t, p.disease.rel_trans_asymp)) },
  { id: "presymptomatic_transmission", paths: ["disease.rel_trans_exposed"], text: (t, p) => (p.disease.rel_trans_exposed > 0 ? t.parameters.values.ofInfectious(share(t, p.disease.rel_trans_exposed)) : t.parameters.values.none) },
  { id: "susceptibility_variation", paths: ["disease.rel_sus_cv"], text: (t, p) => (p.disease.rel_sus_cv > 0 ? t.parameters.values.cv(p.disease.rel_sus_cv) : t.parameters.values.none) },
  { id: "susceptibility_by_age", paths: three("disease.rel_sus_age"), text: (t, p) => perGroup(t, (group) => times(p.disease.rel_sus_age[group])) },
  { id: "immunity_waning", paths: ["disease.sis_waning"], text: (t, p) => formatQuantity(t, p.disease.sis_waning, "per year") },
  { id: "immunity_boost", paths: ["disease.sis_imm_boost"], text: (_t, p) => fmtValue(p.disease.sis_imm_boost) },
  { id: "initial_infections", paths: ["disease.seed.value", "disease.seed.mode", "disease.seed.day"], text: (t, p) => seedText(t, p.disease.seed) },
  { id: "imported_cases", paths: ["disease.imports_per_day"], text: (t, p) => importsText(t, p.disease.imports_per_day) },
  {
    id: "initially_immune", paths: ["disease.initial_immune_frac", "disease.vaccinated_under_age"],
    text: (t, p) => {
      const immune = share(t, p.disease.initial_immune_frac);
      return p.disease.vaccinated_under_age !== null && p.disease.initial_immune_frac > 0 ? t.parameters.values.ofPeopleUnder(immune, p.disease.vaccinated_under_age) : immune;
    },
  },
  {
    id: "past_infection", paths: ["disease.past_infection_frac", "disease.past_infection_min_age"],
    // with vaccination too, the share the run starts with: the two taken as independent
    text: (t, p) => {
      const d = p.disease;
      const v = t.parameters.values;
      const immune = d.past_infection_min_age !== null && d.past_infection_frac > 0 ? v.ofPeopleFrom(share(t, d.past_infection_frac), d.past_infection_min_age) : share(t, d.past_infection_frac);
      if (!(d.past_infection_frac > 0 && d.initial_immune_frac > 0)) return immune;
      return d.vaccinated_under_age !== null || d.past_infection_min_age !== null
        ? v.withVaccinationAbout(immune, share(t, Math.round(immuneAtStart(p) * 100) / 100))
        : v.withVaccination(immune, share(t, immuneAtStart(p)));
    },
  },
];

const NETWORK: RowSpec[] = [
  { id: "contact_network", paths: ["network.network_type"], text: (t, p) => networkLabel(t, p.network) },
  { id: "contacts_per_day", paths: ["network.n_contacts"], text: (_t, p) => fmtValue(p.network.n_contacts) },
  { id: "contacts_distribution", paths: ["network.contacts_dist"], text: (t, p) => (p.network.contacts_dist === "poisson" ? t.parameters.contactsDistributions.poisson : t.parameters.contactsDistributions.constant) },
  { id: "contact_duration", paths: ["network.contact_duration_days"], text: (t, p) => (p.network.contact_duration_days > 0 ? formatQuantity(t, p.network.contact_duration_days, "days") : t.parameters.values.freshContacts) },
  { id: "network_multiplier", paths: ["network.network_beta"], text: (_t, p) => times(p.network.network_beta) },
  {
    id: "contact_matrix", paths: ["network.contacts_source", ...CONTACT_CELLS], always: true,
    text: (t, p) => contactsSourceLabel(t, p.network.contacts_source),
    // a person of the row's group has this many contacts a day with the column's group. The stored cell network.contacts.<s>_<t>
    // is what a person of t has with s (registry.py), so the row's own contacts are the cells that end in the row's group
    // (network audit, 2026-12-07: the grid read the other way round, an elderly person's contacts with children as a child's).
    grid: (t, p) => ({
      columns: [{ id: "person", label: t.parameters.values.matrixCorner }, ...AGE_GROUPS.map((group) => ({ id: group, label: t.parameters.ageGroups[group] }))],
      rows: AGE_GROUPS.map((person): [GridCell, ...string[]] => [{ id: person, label: t.parameters.ageGroups[person] }, ...AGE_GROUPS.map((other) => contact(p, other, person))]),
    }),
    detail: (t, p) => t.parameters.values.matrix(
      contactsSourceLabel(t, p.network.contacts_source),
      AGE_GROUPS.map((person) => t.parameters.values.perGroup(t.parameters.ageGroups[person], AGE_GROUPS.map((other) => contact(p, other, person)).join(" / "))),
      AGE_GROUPS.map((group) => t.parameters.ageGroups[group]).join(" / "),
    ),
  },
  { id: "household_size", paths: ["network.household_size"], text: (t, p) => formatQuantity(t, p.network.household_size, "people") },
  {
    id: "layers",
    paths: ["network.school_contacts", "network.work_contacts", "network.community_contacts", "network.layer_beta.household", "network.layer_beta.school", "network.layer_beta.work", "network.layer_beta.community"],
    text: (t, p) => t.parameters.values.layersContacts(num(p, "network.school_contacts"), num(p, "network.work_contacts"), num(p, "network.community_contacts")),
    grid: (t, p) => ({
      columns: (["layer", "contacts", "transmissibility"] as const).map((id) => ({ id, label: t.parameters.layerColumns[id] })),
      rows: [
        [{ id: "household", label: t.parameters.layers.household }, t.parameters.values.wholeHousehold, times(at(p, "network.layer_beta.household"))],
        ...LAYERS.map((key): [GridCell, ...string[]] => [{ id: key, label: t.parameters.layers[key] }, fmtValue(at(p, `network.${key}_contacts`)), times(at(p, `network.layer_beta.${key}`))]),
      ],
    }),
    detail: (t, p) => t.parameters.values.parts([
      t.parameters.values.layerLine.household(times(at(p, "network.layer_beta.household"))),
      ...LAYERS.map((key) => t.parameters.values.layerLine[key](num(p, `network.${key}_contacts`), times(at(p, `network.layer_beta.${key}`)))),
    ]),
  },
  {
    id: "school_and_work_ages", paths: ["network.school_age_min", "network.school_age_max", "network.work_age_min", "network.work_age_max"],
    text: (t, p) => t.parameters.values.schoolAndWorkAges(num(p, "network.school_age_min"), num(p, "network.school_age_max"), num(p, "network.work_age_min"), num(p, "network.work_age_max")),
  },
];

const DEMOGRAPHICS: RowSpec[] = [
  {
    id: "births_and_deaths", paths: ["demographics.use_demographics", "demographics.birth_rate", "demographics.death_rate"],
    text: (t, p) => (p.demographics.use_demographics ? t.parameters.values.birthsAndDeaths(p.demographics.birth_rate, formatQuantity(t, p.demographics.death_rate, "per 1,000 per year")) : t.parameters.values.notModelled),
  },
  {
    id: "age_structure", paths: ["demographics.age_pct_under18", "demographics.age_pct_18_64", "demographics.age_pct_over65"],
    text: (t, p) => {
      const g = p.demographics;
      return g.age_pct_under18 !== null && g.age_pct_18_64 !== null && g.age_pct_over65 !== null ? ageStructure(t, { "0-17": g.age_pct_under18, "18-64": g.age_pct_18_64, "65+": g.age_pct_over65 }) : t.parameters.ageSources.default;
    },
  },
  { id: "country", paths: ["demographics.country"], text: (t, p) => (p.demographics.country ? countryName(t, p.demographics.country) : t.parameters.values.notSet) },
  { id: "auto_demographics", paths: ["demographics.auto_demographics"], text: (t, p) => yesNo(t, at(p, "demographics.auto_demographics")) },
  { id: "demographics_year", paths: ["demographics.demographics_year"], text: (_t, p) => String(at(p, "demographics.demographics_year")) },
  { id: "demographics_source", paths: ["demographics.demographics_source"], text: (t, p) => String(at(p, "demographics.demographics_source") ?? t.parameters.values.none) },
  { id: "age_source", paths: ["demographics.age_source"], text: (t, p) => entryOf<string>(t.parameters.ageSources, String(at(p, "demographics.age_source"))) ?? String(at(p, "demographics.age_source")) },
];

const RUN: RowSpec[] = [
  { id: "agents", paths: ["run.n_agents"], text: (t, p) => (p.run.solver === "ode" && !agentsRequired(p) ? t.parameters.values.noAgents : commaInt(p.run.n_agents)) },
  { id: "duration", paths: ["run.sim_dur_years"], text: (t, p) => runDuration(t, p.run.sim_dur_years) },
  {
    id: "replicates", paths: ["run.n_replicates"],
    text: (t, p) => (p.run.n_replicates > 1 && p.run.solver === "ode" && !agentsRequired(p) ? t.parameters.values.replicatesUnused(p.run.n_replicates) : fmtValue(p.run.n_replicates)),
  },
  {
    id: "solver", paths: ["run.solver"],
    text: (t, p) => (agentsRequired(p) ? t.parameters.values.needed(t.parameters.solvers.abm) : p.run.solver === null ? t.parameters.values.notChosen : t.parameters.solvers[p.run.solver]),
  },
  // the service runs an unset seed as seed 1 (and 1, 2, 3… for replicates), so an unchanged scenario reruns identically
  { id: "random_seed", paths: ["run.rand_seed"], text: (t, p) => (p.run.rand_seed === null ? t.parameters.values.seedNotSet : fmtValue(p.run.rand_seed)) },
  {
    id: "fitted_to", paths: ["run.fit.target", "run.fit.value", "run.fit.lever"],
    text: (t, p) => (p.run.fit ? t.parameters.values.fittedBy(fitText(t, p.run.fit.target, p.run.fit.value), t.parameters.levers[LEVERS[p.run.fit.lever]] ?? p.run.fit.lever) : t.parameters.values.notFitted),
    show: (p) => p.run.fit !== null,
  },
  { id: "calibrated_to", paths: [], text: (t, p) => (p.run.calibration ? calibrationSetting(t, p.run.calibration) : t.parameters.values.notCalibrated), show: (p) => p.run.calibration !== null },
];

const GROUPS: { id: GroupId; specs: RowSpec[] }[] = [
  { id: "disease", specs: DISEASE },
  { id: "network", specs: NETWORK },
  { id: "demographics", specs: DEMOGRAPHICS },
  { id: "interventions", specs: [] },
  { id: "run", specs: RUN },
];
const SECTION_ONLY = new Set<string>(GROUPS.flatMap((group) => group.specs.filter((spec) => spec.sectionOnly).map((spec) => spec.id)));

/** Equal, with a relative tolerance for numbers; null and an absent value are the same. */
function same(a: unknown, b: unknown): boolean {
  if (a === null || a === undefined) return b === null || b === undefined;
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
  return a === b;
}

const TAGS: Record<string, SourceTag> = { user: "chat", database: "database", fetch: "fetched", illustrative: "assumption", default: "default", reference: "reference", run: "run" };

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
export function parameterGroups(t: Catalogue, p: SimParams, sources?: Record<string, string> | null, references?: Record<string, string> | null): ParameterGroup[] {
  const flat = flattenParams(p as unknown as Record<string, unknown>);
  const model = p.disease.model;
  const network = p.network.network_type;
  const library = libraryModel(p.disease.library);
  return GROUPS.map(({ id, specs }) => {
    const { title, about } = t.parameters.groups[id];
    const rows: ParameterRow[] = [];
    for (const spec of specs) {
      const covered = spec.paths.filter((path) => {
        const entry = specFor(path);
        return entry !== null && appliesTo(entry, model) && appliesOn(entry, network);
      });
      if (spec.paths.length > 0 && covered.length === 0) continue;                  // not a parameter of this model or network
      if (library && id === "disease" && !LIBRARY_ROWS.has(spec.id)) continue;       // a library disease keeps its own values, listed below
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
        id: spec.id, label: t.parameters.rows[spec.id], value: spec.text(t, p), paths: covered, shown, sources: tags, ...(notes.length > 0 ? { note: [...new Set(notes)].join("; ") } : {}),
        ...(spec.detail ? { detail: spec.detail(t, p) } : {}), ...(spec.grid ? { grid: spec.grid(t, p) } : {}),
      });
    }
    if (library && id === "disease") {
      // the library's own values, as the run uses them; not paths of the scenario, so they carry no tag and cannot be edited
      // (their ids are prefixed so that none can be a spec's)
      for (const par of library.parameters) rows.push({ id: `library_${par.name}`, label: libraryLabel(t, par), value: libraryValueText(t, library, par), paths: [], shown: true, sources: [] });
    }
    return id === "interventions" ? { id, title, about, rows, lines: interventionLines(t, p) } : { id, title, about, rows };
  });
}

const listed = (row: ParameterRow): boolean => !SECTION_ONLY.has(row.id);
const written = (row: ParameterRow): string => row.detail ?? row.value;

/** The default view, in group order, each row written out in full: the runs panel's list. */
export function defaultRows(t: Catalogue, p: SimParams): { id: ParameterRowId; label: string; value: string }[] {
  return parameterGroups(t, p).flatMap((group) => group.rows.filter((row) => row.shown && listed(row)).map((row) => ({ id: row.id, label: row.label, value: written(row) })));
}

/** Every registry path the scenario's rows cover (the coverage test compares it with the registry); the same in every language. */
export function coveredPaths(p: SimParams): string[] {
  return parameterGroups(en, p).flatMap((group) => group.rows.flatMap((row) => row.paths));
}

/**
 * The report's "Effective parameters" table (spec 8.5): every row at least one run shows by default, in group order, with each
 * run's own value written out in full; null where the row is not a parameter of that run's model or network. The interventions
 * are one row, when a run has any.
 */
export function parameterTable(t: Catalogue, runs: SimParams[]): { id: ParameterRowId | "interventions"; label: string; values: (string | null)[] }[] {
  const perRun = runs.map((p) => parameterGroups(t, p));
  const table: { id: ParameterRowId | "interventions"; label: string; values: (string | null)[] }[] = [];
  GROUPS.forEach((group, index) => {
    if (group.id === "interventions") {
      const lines = perRun.map((groups) => groups[index].lines ?? []);
      if (lines.some((own) => own.length > 0)) table.push({ id: "interventions", label: t.parameters.groups.interventions.title, values: lines.map((own) => (own.length > 0 ? t.parameters.values.parts(own) : t.parameters.values.none)) });
      return;
    }
    for (const spec of group.specs) {
      if (spec.sectionOnly) continue;
      const rows = perRun.map((groups) => groups[index].rows.find((row) => row.id === spec.id));
      if (rows.some((row) => row?.shown)) table.push({ id: spec.id, label: t.parameters.rows[spec.id], values: rows.map((row) => (row ? written(row) : null)) });
    }
    if (group.id === "disease") {
      // a library model's own values (rows with no spec), for the runs that used it, in the order they first appear
      const known = new Set<string>(group.specs.map((spec) => spec.id));
      const own = new Map<ParameterRowId, string>();
      for (const groups of perRun) for (const row of groups[index].rows) if (!known.has(row.id) && !own.has(row.id)) own.set(row.id, row.label);
      for (const [id, label] of own) table.push({ id, label, values: perRun.map((groups) => { const row = groups[index].rows.find((r) => r.id === id); return row ? written(row) : null; }) });
    }
  });
  return table;
}
