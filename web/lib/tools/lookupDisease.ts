import { z } from "zod";
import { PARAMETERS, detectDisease, knownDiseases, lookup, type ParameterSummary } from "@/lib/disease/db";
import type { ToolDeps, ToolOutcome } from "./types";

export const LookupDiseaseInput = z.strictObject({ disease_name: z.string() });
export type LookupDiseaseArgs = z.infer<typeof LookupDiseaseInput>;

/** What to do with a disease the database does not cover (disease scope, 2026-12-04); the web app's addition to the Python message. */
export const OUTSIDE_DATABASE = "If it spreads between people, follow \"A disease outside the database\": offer the user to give the values or to have you search the web for them, and configure nothing until they choose. If it is not infectious, decline.";

/** Ported from epichat/agent.py lookup_disease; the summaries come pre-computed from Python. */
export async function lookupDisease(input: LookupDiseaseArgs, _deps: ToolDeps): Promise<ToolOutcome> {
  const canonical = detectDisease(input.disease_name);
  const entry = canonical ? lookup(canonical) : lookup(input.disease_name);
  if (!entry) {
    return { content: `UNKNOWN DISEASE: '${input.disease_name}'. Known diseases: ${knownDiseases().join(", ")}. ${OUTSIDE_DATABASE}` };
  }
  const parameters: Record<string, ParameterSummary> = {};
  for (const p of PARAMETERS) {
    const summary = entry.summaries[p];
    if (summary) parameters[p] = summary;
  }
  const body = { canonical_name: canonical ?? input.disease_name.toLowerCase(), display_name: entry.display_name, ...(entry.model_note ? { model_note: entry.model_note } : {}), parameters };
  return { content: JSON.stringify(body), payload: { kind: "disease", ...body } };
}
