import type { FirstSteps } from "./participant";

/** What the first-steps page sends to `/api/consent`. */
export type FirstStepsBody = { confirm?: { adult: true; terms: true }; study?: "join" | "decline" };

export type Ticked = { adult: boolean; terms: boolean };

/** Which box still has to be ticked before the page may send, in the order they are shown; null when none. */
export function missingTick(ask: FirstSteps, ticked: Ticked): keyof Ticked | null {
  if (!ask.terms) return null;
  if (!ticked.adult) return "adult";
  if (!ticked.terms) return "terms";
  return null;
}

/**
 * The body for an answer, or null when a box is still unticked. The boxes are
 * sent only when the page asked for them, and only as ticked: there is no way
 * to send "not 18" or "do not agree".
 */
export function firstStepsBody(ask: FirstSteps, ticked: Ticked, study?: "join" | "decline"): FirstStepsBody | null {
  if (missingTick(ask, ticked)) return null;
  if (ask.study && !study) return null;
  return { ...(ask.terms ? { confirm: { adult: true, terms: true } } : {}), ...(study ? { study } : {}) };
}
