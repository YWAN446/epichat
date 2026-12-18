/** The options under a run as the simulation service sends them (buttons.txt), apart from the screens so that a light test can read them. */
import type { Diagnostic, Lever } from "@/lib/sim/client";

const option = (label: string, entry: Record<string, unknown>, rationale: string, basis: Lever["basis"] = "rule"): Lever => ({ patch: {}, current: {}, direction: "change", rationale, basis, interventions: [entry], label });
const whatIf = (levers: Lever[], anchor: number): Diagnostic => ({ id: "what_if", severity: "info", title: "Interventions to try", evidence: { anchor_day: anchor, attack_rate: 0.42 }, levers });
const SCHOOLS = option("Close schools from day 23 for six weeks and rerun", { type: "contact_reduction", layer: "school", scale: 1, start_day: 23, end_day: 65 }, "A full school closure for six weeks from the day 1% had been infected; the length is illustrative.");
const COMMUNITY = option("Cut community contacts by 30% from day 23 for eight weeks and rerun", { type: "contact_reduction", layer: "community", scale: 0.3, start_day: 23, end_day: 79 }, "Distancing: 30% fewer community contacts for eight weeks; the size is illustrative.");
const MASKS = option("Add masks (20% less transmission) from day 23 for 90 days and rerun", { type: "transmission_reduction", scale: 0.2, start_day: 23, end_day: 113 }, "Masks: 20% less transmission per contact for 90 days; the size is illustrative.");
const CAREFUL = option("Let people become careful as cases rise and rerun", { type: "behavior_response", scale: 0.5 }, "A behaviour response: transmission falls by up to 50% as infections rise and recovers as they fall; the size is illustrative.");
/**
 * The options epichat/sim/diagnostics.py _what_if offers under a run, as the service sends them (four at most, in its order): on a
 * hybrid network, where the day 1% had been infected is day 23 of 183, for a disease whose vaccine efficacy the database has and for
 * one without a vaccine; and on a random network (no school closure), where it is day 160, the run's end cuts the windows short and
 * the efficacy is the illustrative one.
 */
export const WHAT_IF_PAYLOADS: [string, Diagnostic][] = [
  ["a hybrid network, a disease with a vaccine", whatIf([
    option("Vaccinate 70% in a campaign from day 23 to day 53 and rerun", { type: "vaccine", kind: "campaign", coverage: 0.7, efficacy: 0.97, start_day: 23, end_day: 53 }, "A campaign reaching 70% of everyone eligible, vaccinated or not, from the day 1% had been infected; the efficacy is the database's, the coverage is illustrative.", "disease_db"),
    SCHOOLS, COMMUNITY, MASKS,
  ], 23)],
  ["a hybrid network, a disease without a vaccine", whatIf([SCHOOLS, COMMUNITY, MASKS, CAREFUL], 23)],
  ["a random network, a vaccine without an efficacy in the database", whatIf([
    option("Vaccinate 70% in a campaign from day 160 to day 182 and rerun", { type: "vaccine", kind: "campaign", coverage: 0.7, efficacy: 0.9, start_day: 160, end_day: 182 }, "A campaign reaching 70% of everyone eligible, vaccinated or not, from the day 1% had been infected; the coverage and the efficacy (0.9) are illustrative."),
    option("Cut contacts by 30% from day 160 for eight weeks and rerun", { type: "contact_reduction", layer: "all", scale: 0.3, start_day: 160, end_day: 182 }, "Distancing: 30% fewer contacts for eight weeks; the size is illustrative."),
    option("Add masks (20% less transmission) from day 160 for 90 days and rerun", { type: "transmission_reduction", scale: 0.2, start_day: 160, end_day: 182 }, "Masks: 20% less transmission per contact for 90 days; the size is illustrative."),
    option("Let people become careful as cases rise and rerun", { type: "behavior_response", scale: 0.5 }, "A behaviour response: transmission falls by up to 50% as infections rise and recovers as they fall; the size is illustrative."),
  ], 160)],
];
