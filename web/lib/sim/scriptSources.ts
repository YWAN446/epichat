/**
 * Where a stored run's values came from, for its Starsim script (the owner, 2026-12-14: "Do we provide the source of data we
 * used like the literature and from public API in the comments of the code?"). Two records answer it: the data sources kept with
 * the run (what the fetch tools applied from public sources and bundled tables, the literature references chosen and the web
 * sources confirmed in the conversation, each with its citation: the report's "Data sources" table), and EpiChat's disease
 * database, whose source stands for every value of the run that is still the database's.
 *
 * Every text here is free text (a citation, a title, a link). The script writes each as a comment on one line; the lengths
 * are cut here to what the service accepts, so a long citation never refuses the download.
 */
import { describeField, formatQuantity } from "@/lib/client/format";
import { en } from "@/lib/i18n/catalogue/en";
import type { ResolvedField } from "@/lib/data/types";
import { lookup } from "@/lib/disease/db";
import { dbRange, valueSources } from "@/lib/tools/sources";
import type { ScriptSource } from "./client";
import type { SimParams } from "./params";
import { specFor } from "./registry";

/** sim/main.py ScriptSource and ScriptAbout.sources. */
const MAX_ROWS = 80;
const MAX_LABEL = 160;
const MAX_SOURCE = 600;

export const DATA = "Data (public sources and EpiChat's bundled tables)";
export const LITERATURE = "Literature references chosen in the conversation";
export const WEB = "Web sources confirmed in the conversation";
export const databaseOf = (disease: string): string => `EpiChat's disease database, for ${disease}`;

const oneLine = (text: unknown, limit: number): string => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, limit);

function recorded(fields: unknown): ResolvedField[] {
  if (!Array.isArray(fields)) return [];
  return fields.filter((f): f is ResolvedField => typeof f === "object" && f !== null && typeof (f as ResolvedField).field === "string" && typeof (f as ResolvedField).citation === "string");
}

/**
 * The lines of the script's "Where the values came from". params: the run's stored parameters (in people, as stored), read to
 * tell which values are still the disease database's; disease: the scenario's disease, when it is known.
 */
export function scriptSources(dataSources: unknown, params: SimParams | null, disease: string | null): ScriptSource[] {
  const fields = recorded(dataSources);
  const out: ScriptSource[] = [];
  const seen = new Set<string>();
  const add = (kind: string, what: string, value: string, source: string) => {
    const row = { kind: oneLine(kind, MAX_LABEL), what: oneLine(what, MAX_LABEL), value: oneLine(value, MAX_LABEL), source: oneLine(source, MAX_SOURCE) };
    const key = `${row.kind}|${row.what}|${row.value}|${row.source}`;
    if (!row.what || !row.source || seen.has(key) || out.length >= MAX_ROWS) return;
    seen.add(key);
    out.push(row);
  };
  for (const f of fields) {
    const described = describeField(en, f.field, f.value);
    add(f.field.startsWith("ref:") ? LITERATURE : f.field.startsWith("web:") ? WEB : DATA, described.label, described.value, f.citation);
  }
  const entry = disease ? lookup(disease) : null;
  if (entry && params) {
    const tags = valueSources(params, { dataSources: fields }, entry.key);
    for (const [path, tag] of Object.entries(tags)) {
      if (tag !== "database") continue;
      // the transmission rate is set from an R0, so it is the database's when the R0 it gives is (lib/tools/sources.ts)
      const range = dbRange(entry, path === "disease.beta" ? "r0" : (specFor(path)?.db_field ?? null));
      if (!range || range.typical === null || !range.source) continue;
      const label = path === "disease.beta" ? "R0, which the transmission rate is set from" : (specFor(path)?.label ?? path);
      add(databaseOf(entry.display_name), label, formatQuantity(en, range.typical, range.unit ?? undefined), range.source);
    }
  }
  return out;
}
