import { agentsRequired } from "@/lib/sim/solver";
import type { SimParams } from "@/lib/sim/params";
import type { ConfigPayload } from "./types";

/** The configuration as the configure tool reports it and the panel and the report show it. */
export function configView(params: SimParams, disease: string | null): ConfigPayload["config"] {
  return {
    disease,
    disease_type: params.disease.model,
    ...(params.disease.library !== null ? { library: params.disease.library } : {}),
    country: params.demographics.country,
    n_agents: params.run.n_agents,
    // a compartmental run is on the whole population: its agents are not used (2026-12-05)
    ...(params.run.solver === "ode" && !agentsRequired(params) ? { compartmental: true } : {}),
    sim_dur_years: params.run.sim_dur_years,
    dur_inf: params.disease.dur_inf.mean_days,
    dur_exp: params.disease.dur_exp?.mean_days ?? null,
    interventions: params.interventions.map((i) => i.type),
  };
}
