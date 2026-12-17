/** The measures of a run as stretches of days, for shading behind its curves (visualization round, 2026-12-08). */
import type { Span } from "@/lib/client/chart";
import type { Catalogue } from "@/lib/i18n/catalogue/en";
import { isDay0Immunity, type SimParams } from "@/lib/sim/params";

/**
 * One span per measure that starts or ends on a set day within the run: a vaccination campaign, a treatment, testing, isolation, a contact
 * or transmission reduction; a behaviour response or routine vaccination only when it was given a start or an end (otherwise it
 * acts all along). Not seasonality or immunity given on day 0. A measure that never ends runs to the last day.
 */
export function interventionSpans(t: Catalogue, params: SimParams | null | undefined, lastDay: number): Span[] {
  if (!params || !Array.isArray(params.interventions)) return [];
  const s = t.interventions.spans;
  const names: Record<string, string> = s.names;
  const layers: Record<string, string> = s.layers;
  return params.interventions.flatMap((i) => {
    if (!Object.hasOwn(names, i.type) || isDay0Immunity(i)) return [];
    const allAlong = i.type === "behavior_response" || (i.type === "vaccine" && i.kind === "routine");
    if (allAlong && !((i.start_day ?? 0) > 0) && (i.end_day === null || i.end_day === undefined)) return [];
    const start = Math.max(0, i.start_day ?? 0);
    const end = Math.min(lastDay, i.end_day ?? lastDay);
    if (start > lastDay || end < start) return [];
    const name = i.type === "vaccine" && i.kind === "routine" ? s.routine
      : i.type === "contact_reduction" && i.layer && i.layer !== "all" ? (Object.hasOwn(layers, i.layer) ? layers[i.layer] : s.otherLayer(i.layer))
      : names[i.type];
    const label = end > start ? s.days(name, start, end) : s.day(name, start);
    return [{ start, end, label: i.end_day === null || i.end_day === undefined || i.end_day >= lastDay ? s.toTheEnd(label) : label }];
  });
}
