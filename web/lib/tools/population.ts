/** Round-1 spec 1: the population a scenario's counts are scaled to, with where it came from, for the panel and the report. */
import { countryName, sourceOfCitation } from "@/lib/client/format";
import { isStateAges } from "@/lib/data/adminUnits";
import { en } from "@/lib/i18n/catalogue/en";
import type { PopulationView, Scenario } from "./types";

// EpiChat's own words, stored in English with the payload; the panel writes them in the page's language (lib/client/format.ts populationRow)
const WORDS = en.parameters.populationView;

export function populationView(s: Scenario): PopulationView | null {
  const country = s.countryIso3 ? countryName(en, s.countryIso3) : null;
  if (s.area) {
    const { area } = s;
    return {
      value: area.population,
      place: country ? `${area.name}, ${country}` : area.name,
      origin: area.source.kind === "user" ? WORDS.user : area.source.title,
      url: area.source.kind === "web" ? area.source.url : null,
      national: false,
      ...(s.dataSources.some((f) => f.field === "age_distribution_pct" && isStateAges(f.citation)) ? { ownAges: true } : {}),
      ...(s.dataSources.some((f) => f.field.endsWith("_coverage") && f.citation.includes("data.cdc.gov")) ? { ownCoverage: true } : {}),
    };
  }
  if (s.totalPopulation) {
    const field = s.dataSources.find((f) => f.field === "total_population");
    return { value: s.totalPopulation, place: country ?? WORDS.country, origin: field ? sourceOfCitation(field.citation) : WORDS.countryTotal, url: null, national: true };
  }
  return null;
}
