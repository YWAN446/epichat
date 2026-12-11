import type { ModelId } from "./enums";

/** Dollars per million tokens, by token kind. */
export type ModelProfile = {
  inputPerMTok: number;
  outputPerMTok: number;
  cacheReadPerMTok: number;
  cacheWritePerMTok: number;
  /** A one-hour cache write: twice the input price (round-1 spec 9). */
  cacheWrite1hPerMTok: number;
};

export const MODEL_PROFILES: Record<ModelId, ModelProfile> = {
  "claude-opus-5-5": { inputPerMTok: 4, outputPerMTok: 20, cacheReadPerMTok: 0.2, cacheWritePerMTok: 5, cacheWrite1hPerMTok: 8 },
  "claude-opus-5": { inputPerMTok: 5, outputPerMTok: 25, cacheReadPerMTok: 0.5, cacheWritePerMTok: 6.25, cacheWrite1hPerMTok: 10 },
  "claude-sonnet-5-5": { inputPerMTok: 2, outputPerMTok: 10, cacheReadPerMTok: 0.1, cacheWritePerMTok: 2.5, cacheWrite1hPerMTok: 4 },
};

/** The token counts on an API response's `usage` object. */
export type UsageLike = {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  /** The part of cache_creation_input_tokens written with the one-hour TTL (the API's total counts both). */
  cache_creation_1h_input_tokens?: number | null;
};

export function costUsd(model: ModelId, usage: UsageLike): number {
  const p = MODEL_PROFILES[model];
  const perMillion =
    usage.input_tokens * p.inputPerMTok +
    usage.output_tokens * p.outputPerMTok +
    (usage.cache_read_input_tokens ?? 0) * p.cacheReadPerMTok +
    ((usage.cache_creation_input_tokens ?? 0) - (usage.cache_creation_1h_input_tokens ?? 0)) * p.cacheWritePerMTok +
    (usage.cache_creation_1h_input_tokens ?? 0) * p.cacheWrite1hPerMTok;
  return perMillion / 1_000_000;
}

/** A web search the model makes is billed on top of its tokens: $10 per 1,000 searches. */
export const WEB_SEARCH_USD = 0.01;

/** One stored model call (turns.api_calls) at a model's prices, its web searches included. */
export function callCostUsd(model: ModelId, call: { input_tokens: number; output_tokens: number; cache_read_tokens: number; cache_write_tokens: number; cache_write_1h_tokens?: number; web_searches?: number }): number {
  const tokens = costUsd(model, {
    input_tokens: call.input_tokens,
    output_tokens: call.output_tokens,
    cache_read_input_tokens: call.cache_read_tokens,
    cache_creation_input_tokens: call.cache_write_tokens,
    cache_creation_1h_input_tokens: call.cache_write_1h_tokens ?? 0,
  });
  return tokens + (call.web_searches ?? 0) * WEB_SEARCH_USD;
}

export function isModelId(model: string): model is ModelId {
  return Object.hasOwn(MODEL_PROFILES, model);
}

/** A sim-service repair call: the service reports the model and tokens; the web app prices them. */
export function repairCostUsd(usage: { model: string; input_tokens: number; output_tokens: number }): number {
  const model: ModelId = isModelId(usage.model) ? usage.model : "claude-opus-5-5";
  return costUsd(model, { input_tokens: usage.input_tokens, output_tokens: usage.output_tokens });
}
