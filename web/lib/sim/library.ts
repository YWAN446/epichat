/**
 * Starsim's library diseases EpiChat can run in place of its own structures (the trial of 2026-12-05): what each adds, what it
 * does not take, and its own values with their source, exported from the Starsim class (scripts/export_library_models.py).
 */
import data from "@/data/library_models.json";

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

/** A value as text: one number, or one per age group ("0-4: 5, 5-14: 5, …"). */
export function libraryValueText(model: LibraryModel, p: LibraryParameter): string {
  const unit = p.unit ? ` ${p.unit}` : "";
  if (!p.by_age) return `${p.values[0]}${unit}`;
  return model.age_groups.map((group, i) => `${group}: ${p.values[i]}`).join(", ") + (p.unit ? ` (${p.unit})` : "");
}
