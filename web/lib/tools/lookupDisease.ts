import { libraryFor } from "@/lib/sim/library";
import { z } from "zod";
import { PARAMETERS, knownDiseases, lookup, resolveDisease, type ParameterSummary } from "@/lib/disease/db";
import type { ToolDeps, ToolOutcome } from "./types";

export const LookupDiseaseInput = z.strictObject({ disease_name: z.string() });
export type LookupDiseaseArgs = z.infer<typeof LookupDiseaseInput>;

/** What to do with a disease the database does not cover (disease scope, 2026-12-04); the web app's addition to the Python message. */
export const OUTSIDE_DATABASE = "If it spreads between people, follow \"A disease outside the database\": offer the user to give the values or to have you search the web for them, and configure nothing until they choose. If it is not infectious, decline.";

/** Ported from epichat/agent.py lookup_disease; the summaries come pre-computed from Python. */
export async function lookupDisease(input: LookupDiseaseArgs, deps: ToolDeps): Promise<ToolOutcome> {
  const { key: canonical, near } = resolveDisease(input.disease_name, deps.texts.locale);
  const entry = canonical ? lookup(canonical) : null;
  if (!entry) {
    // a name that contains a database term without being that disease ("avian influenza"): the assistant tells them apart
    const close = near ? ` The database has ${near} (${lookup(near)?.display_name}), which is not necessarily this disease: if it is the one meant, look it up as '${near}'.` : "";
    return { content: `UNKNOWN DISEASE: '${input.disease_name}'. Known diseases: ${knownDiseases().join(", ")}.${close} ${OUTSIDE_DATABASE}` };
  }
  const library = libraryFor(canonical);
  const parameters: Record<string, ParameterSummary> = {};
  for (const p of PARAMETERS) {
    const summary = entry.summaries[p];
    if (summary) parameters[p] = summary;
  }
  const body = { canonical_name: canonical ?? input.disease_name.toLowerCase(), display_name: entry.display_name, ...(entry.model_note ? { model_note: entry.model_note } : {}), ...(entry.past_infection ? { past_infection: entry.past_infection } : {}), ...(entry.default_model ? { default_model: entry.default_model } : {}), ...(library ? { library_model: { key: library.key, summary: library.model.summary, adds: library.model.adds, limits: library.model.limits, source: library.model.citation ?? library.model.source } } : {}), parameters };
  return { content: JSON.stringify(body), payload: { kind: "disease", ...body } };
}
