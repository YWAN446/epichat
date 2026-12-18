/** The literature behind a disease's parameters comes from GET /api/diseases/[key]/references, fetched on first open. */
import type { Catalogue } from "@/lib/i18n/catalogue/en";
import { entryOf } from "@/lib/records";
import { formatQuantity, formatRange, parameterLabel } from "./format";

export type Reference = {
  title: string;
  value?: number;
  range?: [number, number];
  year?: number;
  country?: string;
  population?: string;
  source_type?: string;
  url?: string;
  doi?: string;
  notes?: string;
  special_value?: string;
  metric?: string;
};
export type ParameterReferences = { source: string | null; estimates: Reference[] };
export type DiseaseReferences = { display_name: string; parameters: Record<string, ParameterReferences> };

const cache = new Map<string, Promise<DiseaseReferences | null>>();

function isDiseaseReferences(value: unknown): value is DiseaseReferences {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Partial<DiseaseReferences>;
  return typeof candidate.display_name === "string" && typeof candidate.parameters === "object" && candidate.parameters !== null;
}

/** A disease's references, fetched once per key while the page lives; null when they cannot be had (and forgotten, so a retry can succeed). */
export function loadReferences(key: string, send: typeof fetch = fetch): Promise<DiseaseReferences | null> {
  const pending = cache.get(key);
  if (pending) return pending;
  const request = Promise.resolve()
    .then(() => send(`/api/diseases/${encodeURIComponent(key)}/references`))
    .then(async (response) => (response.ok ? ((await response.json()) as unknown) : null))
    .then((body) => (isDiseaseReferences(body) ? body : null))
    .catch(() => null)
    .then((refs) => {
      if (refs === null) cache.delete(key);
      return refs;
    });
  cache.set(key, request);
  return request;
}

export function clearReferencesCache(): void {
  cache.clear();
}

/** Where the reference links: its URL, else its DOI, else nowhere. Only http(s) links are followed. */
export function referenceHref(ref: Reference): string | null {
  if (ref.url && /^https?:\/\//i.test(ref.url)) return ref.url;
  if (ref.doi && ref.doi !== "N/A") return `https://doi.org/${ref.doi}`;
  return null;
}

/** A part of the line under a study; `english` is set for the study's own words, which stay as the literature writes them. */
export type DetailPart = { text: string; english?: true };

/**
 * The line about the study in parts: year, country, population, and the kind of source, whichever are known. The country and the
 * population are the literature's own words and stay as they are; a kind of source the catalogue does not name is shown by its
 * code in words, as English.
 */
function metaParts(t: Catalogue, ref: Reference): DetailPart[] {
  const parts: DetailPart[] = [];
  if (ref.year !== undefined) parts.push({ text: String(ref.year) });
  for (const own of [ref.country, ref.population]) if (own !== undefined && own !== "") parts.push({ text: own, english: true });
  if (ref.source_type !== undefined && ref.source_type !== "") {
    const kind = entryOf<string>(t.data.references.sourceTypes, ref.source_type);
    parts.push(kind !== undefined ? { text: kind } : { text: ref.source_type.replace(/_/g, " "), english: true });
  }
  return parts;
}

/** One line about the study: year, country, population, and the kind of source, whichever are known (metaParts). */
export function referenceMeta(t: Catalogue, ref: Reference): string {
  return metaParts(t, ref).map((part) => part.text).join(" · ");
}

/**
 * The line under a study's title in parts: its estimate (referenceValue), then the line about it (referenceMeta). Joined by
 * " · " they read as the two do; the page marks the study's own words as English.
 */
export function referenceDetail(t: Catalogue, ref: Reference, unit?: string): DetailPart[] {
  const value = referenceValue(t, ref, unit);
  const named = ref.special_value ? entryOf<string>(t.data.references.specialValues, ref.special_value) !== undefined : true;
  return [...(value ? [named ? { text: value } : { text: value, english: true as const }] : []), ...metaParts(t, ref)];
}

/**
 * The estimate in the parameter's unit: "15 (12–18)", "10 days", "0.1–0.3%", "CFR 10%" when the study names its metric, or a
 * special value such as "lifelong" (data.references.specialValues names it; one it does not name stays as the study writes it).
 * The metric is the study's own word and stays as it is.
 */
export function referenceValue(t: Catalogue, ref: Reference, unit?: string): string {
  if (ref.special_value) return entryOf<string>(t.data.references.specialValues, ref.special_value) ?? ref.special_value;
  const r = t.data.references;
  const range = ref.range ? formatRange(t, ref.range[0], ref.range[1], unit) : null;
  const estimate = ref.value !== undefined ? (range ? r.withRange(formatQuantity(t, ref.value, unit), range) : formatQuantity(t, ref.value, unit)) : range;
  if (estimate === null) return "";
  return ref.metric ? r.withMetric(ref.metric, estimate) : estimate;
}

/** What the References column's button says: the estimate count, "source" when only a consensus source exists, nothing when there is nothing to open. */
export function referenceButtonLabel(t: Catalogue, summary: { n_estimates: number; source?: string }): string | null {
  if (summary.n_estimates > 0) return t.data.references.count(summary.n_estimates);
  return summary.source ? t.data.references.consensus : null;
}

/** Follow-up spec 9.2: an estimate can be applied when it is one number; a range alone or a special value such as "lifelong" cannot. */
export function referenceUsable(ref: Reference): boolean {
  return typeof ref.value === "number" && Number.isFinite(ref.value) && !ref.special_value;
}

const TITLE_MAX = 80;
const MESSAGE_MAX = 240;

/**
 * The message a "Use this value" button sends in the participant's name, in the page's language (suggestions.reference): in
 * English "Use Measles reference 3 for R₀: 14 (title, 2017)." The assistant is told the form in each language, and passes the
 * number, the parameter's database name and the disease to configure_simulation, which reads the value itself. `disease` is the
 * name of the disease whose list this is, as a sentence of the page writes it (diseaseNameInText): the panel lists the last
 * disease looked up, which need not be the scenario's. The title is the paper's own text, kept as published: it is put on one
 * line, stripped of control characters and cut short before it goes into a message.
 */
export function referenceMessage(t: Catalogue, parameter: string, index: number, ref: Reference, unit?: string, disease?: string): string {
  const title = ref.title.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  const short = title.length > TITLE_MAX ? `${title.slice(0, TITLE_MAX - 1).trimEnd()}…` : title;
  const paper = ref.year !== undefined ? `${short}, ${ref.year}` : short;
  const value = typeof ref.value === "number" ? formatQuantity(t, ref.value, unit) : "";
  const r = t.suggestions.reference;
  const label = parameterLabel(t, parameter);
  return (disease ? r.use(disease, index, label, value, paper) : r.useWithoutDisease(index, label, value, paper)).slice(0, MESSAGE_MAX);
}

/** The buttons are offered when the list on show is the scenario's own disease: an estimate of another disease is not this scenario's to apply. */
export function canUseReferences(listed: string | null, scenarioDisease: string | null): boolean {
  return listed !== null && scenarioDisease !== null && listed === scenarioDisease;
}
