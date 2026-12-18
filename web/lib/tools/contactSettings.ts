import { countryDemographics } from "@/lib/data/countryDemographics";
import { countryName } from "@/lib/client/format";
import { en } from "@/lib/i18n/catalogue/en";
import { CONTACT_PAIRS, type SimParams } from "@/lib/sim/params";

/**
 * Why a contact reduction on one setting (school, work, household, community) cannot run on this age-structured scenario, or null.
 * The settings are the country's own (Prem's four, in the Python package's table), so the matrix must be that country's, for the
 * scenario's country, and unchanged; the schema checks only the tag's pattern, and the sim service would refuse at run time
 * without saying which of these failed (review of the contact settings).
 */
export function layerProblem(p: SimParams): string | null {
  const reduction = p.interventions.find((i) => i.type === "contact_reduction" && i.layer !== "all");
  if (!reduction || p.network.network_type !== "age_structured") return null;
  const tag = /^(prem_(?:2021|2017)):([A-Z]{3})$/.exec(p.network.contacts_source);
  const fix = "Fetch the country's demographics (fetch_demographics), or use layer all, or the hybrid network.";
  if (!tag) return `a reduction of ${reduction.layer} contacts needs the country's own contact matrix, and this scenario's is ${p.network.contacts_source === "user" ? "one set by hand" : "the illustrative default"}. ${fix}`;
  const [, study, iso3] = tag;
  const bundled = countryDemographics(iso3);
  if (!bundled?.contacts || bundled.contacts_study !== study) return `a reduction of ${reduction.layer} contacts needs the country's own contact matrix, and none exists for ${countryName(en, iso3)}. Use layer all, or the hybrid network.`;
  const country = p.demographics.country?.toUpperCase();
  if (country && country !== iso3) return `a reduction of ${reduction.layer} contacts needs the country's own contact matrix, and this scenario's is still ${countryName(en, iso3)}'s while its country is ${countryName(en, country)}. ${fix}`;
  const cells = p.network.contacts as Record<string, number>;
  if (CONTACT_PAIRS.some((pair, i) => Math.abs(cells[pair] - bundled.contacts![i]) > 1e-3)) return `a reduction of ${reduction.layer} contacts needs the country's own contact matrix unchanged, and this scenario's cells were changed. ${fix}`;
  return null;
}
