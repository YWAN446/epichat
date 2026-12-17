/**
 * Starsim's library diseases EpiChat can run in place of its own structures (the trial of 2026-12-05): what each adds, what it
 * does not take, and its own values with their source, exported from the Starsim class (scripts/export_library_models.py).
 */
import data from "@/data/library_models.json";
import type { Catalogue } from "@/lib/i18n/catalogue/en";
import { fmtValue } from "@/lib/sim/pyformat";

export type LibraryParameter = { name: string; label: string; unit: string; by_age: boolean; values: number[] };
export type LibraryModel = {
  disease: string; label: string; summary: string; adds: string[]; limits: string[]; age_groups: string[];
  source: string | null; citation: string | null; parameters: LibraryParameter[];
};

const MODELS = data.models as Record<string, LibraryModel>;

export function libraryModel(key: string | null | undefined): LibraryModel | null {
  return key && Object.hasOwn(MODELS, key) ? MODELS[key] : null;
}

/** The library model for a database disease ("covid19"), with its key, or null. */
export function libraryFor(disease: string | null | undefined): { key: string; model: LibraryModel } | null {
  const found = Object.entries(MODELS).find(([, model]) => model.disease === disease);
  return found ? { key: found[0], model: found[1] } : null;
}

/** The entry of a record by a key that comes from data, or undefined for a key it does not name (never a property of every object). */
const entryOf = <T>(record: Record<string, T>, key: string): T | undefined => (Object.hasOwn(record, key) ? record[key] : undefined);

/** A library value's name in the page's language, by its name in the file; one the catalogue does not name keeps the file's English label. */
export function libraryLabel(t: Catalogue, p: LibraryParameter): string {
  return entryOf<string>(t.parameters.library, p.name) ?? p.label;
}

/**
 * A value as text: one number in its unit ("3.3 days"), or one per age group with the unit once ("0-4: 5, 5-14: 5, … (days)").
 * A unit the catalogue does not name follows the number as it is.
 */
export function libraryValueText(t: Catalogue, model: LibraryModel, p: LibraryParameter): string {
  if (!p.by_age) {
    if (!p.unit) return fmtValue(p.values[0]);
    const write = entryOf<(n: number) => string>(t.quantities.units, p.unit);
    return write ? write(p.values[0]) : `${fmtValue(p.values[0])} ${p.unit}`;
  }
  const values = t.quantities.list(model.age_groups.map((group, i) => t.parameters.libraryByAge(group, p.values[i])));
  return p.unit ? t.parameters.inUnit(values, entryOf<string>(t.parameters.libraryUnits, p.unit) ?? p.unit) : values;
}
