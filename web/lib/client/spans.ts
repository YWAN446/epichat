/** The measures of a run as stretches of days, for shading behind its curves (visualization round, 2026-12-08). */
import type { Span } from "@/lib/client/chart";
import { isDay0Immunity, type SimParams } from "@/lib/sim/params";

const NAMES: Record<string, string> = { vaccine: "vaccination", treatment: "treatment", testing: "testing", contact_reduction: "contact reduction", transmission_reduction: "transmission reduction" };

/**
 * One span per measure that starts or ends on a set day within the run: a vaccination campaign, a treatment, testing, a contact
 * or transmission reduction. Not seasonality or a behaviour response (they act all along), routine vaccination (it has no
 * window) or immunity given on day 0. A measure that never ends runs to the last day.
 */
export function interventionSpans(params: SimParams | null | undefined, lastDay: number): Span[] {
  if (!params) return [];
  return params.interventions.flatMap((i) => {
    if (!(i.type in NAMES) || isDay0Immunity(i) || (i.type === "vaccine" && i.kind === "routine")) return [];
    const start = Math.max(0, i.start_day ?? 0);
    const end = Math.min(lastDay, i.end_day ?? lastDay);
    if (start > lastDay || end < start) return [];
    const layer = i.type === "contact_reduction" && i.layer && i.layer !== "all" ? ` (${i.layer})` : "";
    const days = end > start ? `days ${start} to ${end}` : `day ${start}`;
    return [{ start, end, label: `${NAMES[i.type]}${layer}, ${days}${i.end_day === null || i.end_day === undefined || i.end_day >= lastDay ? " (to the end)" : ""}` }];
  });
}
