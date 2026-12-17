/**
 * An option under a run in the page's language (multi-language stage 3). The simulation service labels each what_if option in
 * English (epichat/sim/diagnostics.py _what_if); the page rebuilds the label from the one intervention the option adds, so a
 * Spanish page reads and sends a Spanish sentence with the same numbers. tryNextLabels (lib/client/tryNext.ts) shows the
 * rebuilt sentence only where the English rebuilt the same way is the service's label letter for letter, so an option the
 * service words differently, or one this does not know, keeps the service's English.
 */
import type { Catalogue } from "@/lib/i18n/catalogue/en";
import type { Lever } from "@/lib/sim/client";

/** A share from 0 to 1 as a whole percent, as the service writes it ({:.0%}); null when it is not one. */
function percentOf(share: unknown): number | null {
  return typeof share === "number" && Number.isFinite(share) && share >= 0 && share <= 1 ? Math.round(share * 100) : null;
}

/** A day of the run, or null. */
function dayOf(day: unknown): number | null {
  return typeof day === "number" && Number.isInteger(day) && day >= 0 ? day : null;
}

/** The option's label in the catalogue's language, from its one intervention; null when it adds another number of them or one of a kind not offered. */
export function optionLabel(t: Catalogue, lever: Lever): string | null {
  const entries = lever.interventions ?? [];
  if (entries.length !== 1) return null;
  const entry = entries[0];
  const o = t.suggestions.options;
  if (entry.type === "behavior_response") return o.careful;
  const start = dayOf(entry.start_day);
  const end = dayOf(entry.end_day);
  if (start === null || end === null) return null;
  if (entry.type === "vaccine") {
    const coverage = percentOf(entry.coverage);
    return entry.kind === "campaign" && coverage !== null ? o.campaign(coverage, start, end) : null;
  }
  const scale = percentOf(entry.scale);
  if (scale === null) return null;
  if (entry.type === "transmission_reduction") return o.masks(scale, start);
  if (entry.type !== "contact_reduction") return null;
  if (entry.layer === "school") return scale === 100 ? o.closeSchools(start) : null;
  if (entry.layer === "all") return o.cutContacts(scale, start);
  if (entry.layer === "community") return o.cutCommunityContacts(scale, start);
  return null;
}
