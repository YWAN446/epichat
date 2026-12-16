import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import type { FetchLike } from "@/lib/data/types";
import { CONTEXT_TEXT_MAX, contextForSim, createSimClient } from "@/lib/sim/client";
import { validateParams } from "@/lib/sim/params";

const PARAMS = (() => { const r = validateParams({ beta: 22.8125, n_agents: 1000, sim_dur_years: 0.1, rand_seed: 1 }); if (!r.ok) throw new Error(r.error); return r.params; })();

function answering(status: number, body: unknown, capture: { url?: string; init?: RequestInit } = {}): FetchLike {
  return async (url, init) => {
    capture.url = url;
    capture.init = init;
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "content-type": typeof body === "string" ? "text/html" : "application/json" } });
  };
}

const SUCCESS = {
  ok: true, effective_params: { ...PARAMS }, population: 1000, stats: { peak_infections: 9, peak_day: 3, total_infected: 40, total_deaths: 0, n_agents: 1000, sim_days: 37 },
  stats_agents: { peak_infections: 9, peak_day: 3, total_infected: 40, total_deaths: 0, n_agents: 1000, sim_days: 37 },
  series: { day: [0, 1], n_infected: [10, 9] }, pop_scale: 1, repairs: [], attempts: 1, duration_ms: 4000, cold_start: true, starsim_version: "3.3.2", diagnostics: [],
};

describe("sim client", () => {
  it("posts the request with the secret and the disease, and returns the body on success", async () => {
    const capture: { url?: string; init?: RequestInit } = {};
    const client = createSimClient({ baseUrl: "http://sim.internal", secret: "s3", fetchImpl: answering(200, SUCCESS, capture) });
    const result = await client.simulate(PARAMS, 2419.6, "measles in Kenya", "measles");
    expect(result).toEqual(SUCCESS);
    expect(capture.url).toBe("http://sim.internal/simulate");
    expect((capture.init?.headers as Record<string, string>).authorization).toBe("Bearer s3");
    expect(JSON.parse(capture.init?.body as string)).toEqual({ params: PARAMS, pop_scale: 2419.6, context_text: "measles in Kenya", disease: "measles" });
    expect(capture.init?.signal).toBeInstanceOf(AbortSignal);
    await client.simulate(PARAMS, 1, "");
    expect(JSON.parse(capture.init?.body as string).disease).toBeNull();
  });

  it("sends the end of a long conversation's text, within what the service takes (found in review, 2026-12-16)", async () => {
    // the service refuses a longer text whole, and a conversation's text only grows: it could never run again
    expect(readFileSync("../sim/main.py", "utf8")).toContain(`context_text: str = Field(default="", max_length=${CONTEXT_TEXT_MAX})`);
    expect(contextForSim("measles in Kenya")).toBe("measles in Kenya");
    expect(contextForSim("x".repeat(CONTEXT_TEXT_MAX))).toHaveLength(CONTEXT_TEXT_MAX);
    const long = `${"an early message ".repeat(600)}now compare with 90% coverage`;
    expect(long.length).toBeGreaterThan(CONTEXT_TEXT_MAX);
    expect(contextForSim(long)).toHaveLength(CONTEXT_TEXT_MAX);
    expect(contextForSim(long).endsWith("now compare with 90% coverage")).toBe(true);
    // a character of two units is not cut in half at the start: the service counts characters and would refuse half of one
    const emoji = `${"😷".repeat(CONTEXT_TEXT_MAX)}a`;
    const sent = contextForSim(emoji);
    expect(sent.length).toBeLessThanOrEqual(CONTEXT_TEXT_MAX);
    expect(sent.isWellFormed()).toBe(true);
    expect([...sent].length).toBeLessThanOrEqual(CONTEXT_TEXT_MAX);
    expect(sent.endsWith("😷a")).toBe(true);
    // nor is half a character pasted into a short message sent on as it is
    expect(contextForSim("measles \ud83d in Kenya").isWellFormed()).toBe(true);

    const capture: { url?: string; init?: RequestInit } = {};
    const client = createSimClient({ baseUrl: "http://sim.internal", secret: "s3", fetchImpl: answering(200, SUCCESS, capture) });
    await client.simulate(PARAMS, 1, long, "measles");
    expect(JSON.parse(capture.init?.body as string).context_text).toBe(contextForSim(long));
  });

  it("maps each error body to a failure the tool can read", async () => {
    const client = (status: number, body: unknown) => createSimClient({ baseUrl: "http://sim.internal", secret: "s3", fetchImpl: answering(status, body) });
    expect(await client(422, { ok: false, error: { kind: "too_large", detail: "n_agents × sim_dur_years = 2,000,000 exceeds the cap", agent_years: 2e6, cap: 5e5 } }).simulate(PARAMS, 1, ""))
      .toEqual({ ok: false, status: 422, kind: "too_large", detail: "n_agents × sim_dur_years = 2,000,000 exceeds the cap", repairs: [], attempts: null });
    expect(await client(422, { ok: false, error: { kind: "invalid_params", detail: [{ loc: ["params", "n_agents"], msg: "too small", type: "x" }] } }).simulate(PARAMS, 1, ""))
      .toMatchObject({ ok: false, kind: "invalid_params", detail: "params.n_agents: too small" });
    const repairs = [{ attempt: 1, error: "e1", changes: [], usage: { model: "m", input_tokens: 1, output_tokens: 1 } }];
    expect(await client(500, { ok: false, error: { kind: "execution_failed", detail: "boom", repairs, attempts: 2 } }).simulate(PARAMS, 1, ""))
      .toEqual({ ok: false, status: 500, kind: "execution_failed", detail: "boom", repairs, attempts: 2 });
    expect(await client(504, { ok: false, error: { kind: "timeout", seconds: 120, repairs: [], attempts: 1 } }).simulate(PARAMS, 1, ""))
      .toEqual({ ok: false, status: 504, kind: "timeout", detail: "The simulation timed out after 120 seconds.", repairs: [], attempts: 1, seconds: 120 });
    expect(await client(502, "<html>bad gateway</html>").simulate(PARAMS, 1, "")).toMatchObject({ ok: false, status: 502, kind: "unavailable" });
    const down = createSimClient({ baseUrl: "http://sim.internal", secret: "s3", fetchImpl: async () => { throw new Error("ECONNREFUSED"); } });
    expect(await down.simulate(PARAMS, 1, "")).toMatchObject({ ok: false, status: 0, kind: "unavailable", detail: "ECONNREFUSED" });
    const unset = createSimClient({ baseUrl: "", secret: "", fetchImpl: answering(200, SUCCESS) });
    expect(await unset.simulate(PARAMS, 1, "")).toMatchObject({ ok: false, kind: "not_configured" });
  });

  it("reads the demographics fallback and tolerates its failures", async () => {
    const capture: { url?: string; init?: RequestInit } = {};
    const ok = createSimClient({ baseUrl: "http://sim.internal", secret: "s3", fetchImpl: answering(200, { ok: true, iso3: "KEN", birth_rate: 27.342, death_rate: 7.212, source: "UN WPP 2024 — KEN (2022)" }, capture) });
    expect(await ok.demographicsFallback("ken")).toEqual({ birth_rate: 27.342, death_rate: 7.212, source: "UN WPP 2024 — KEN (2022)" });
    expect(capture.url).toBe("http://sim.internal/demographics/KEN");
    const missing = createSimClient({ baseUrl: "http://sim.internal", secret: "s3", fetchImpl: answering(404, { ok: false, error: { kind: "not_found" } }) });
    expect(await missing.demographicsFallback("XXX")).toBeNull();
    const down = createSimClient({ baseUrl: "http://sim.internal", secret: "s3", fetchImpl: async () => { throw new Error("down"); } });
    expect(await down.demographicsFallback("KEN")).toBeNull();
  });
});

describe("sim client export", () => {
  const DOC = { version: 1 as const, title: "T", subtitle: "", generatedAt: "", language: "en", sections: [] };
  const binary = (status: number, body: Uint8Array | string, type: string, capture: { url?: string; init?: RequestInit } = {}): FetchLike =>
    async (url, init) => {
      capture.url = url;
      capture.init = init;
      return new Response(body as BodyInit, { status, headers: { "content-type": type } });
    };

  it("posts the document with the secret and returns the bytes and content type", async () => {
    const capture: { url?: string; init?: RequestInit } = {};
    const client = createSimClient({ baseUrl: "http://sim.internal", secret: "s3", fetchImpl: binary(200, new Uint8Array([37, 80, 68, 70]), "application/pdf", capture) });
    const result = await client.export("pdf", DOC);
    expect(result).toEqual({ ok: true, bytes: new Uint8Array([37, 80, 68, 70]), contentType: "application/pdf" });
    expect(capture.url).toBe("http://sim.internal/export");
    expect(JSON.parse(capture.init?.body as string)).toEqual({ format: "pdf", document: DOC });
    expect((capture.init?.headers as Record<string, string>).authorization).toBe("Bearer s3");
    expect(capture.init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("maps a service error, an unreachable service, and a missing address to failures", async () => {
    const failing = createSimClient({ baseUrl: "http://sim.internal", secret: "s3", fetchImpl: binary(422, JSON.stringify({ ok: false, error: { kind: "invalid_document", detail: "bad figure" } }), "application/json") });
    expect(await failing.export("docx", DOC)).toEqual({ ok: false, status: 422, kind: "unavailable", detail: "bad figure" });
    const unauthorized = createSimClient({ baseUrl: "http://sim.internal", secret: "s3", fetchImpl: binary(401, JSON.stringify({ ok: false, error: { kind: "unauthorized" } }), "application/json") });
    expect(await unauthorized.export("docx", DOC)).toMatchObject({ ok: false, status: 401, kind: "unauthorized" });
    const down = createSimClient({ baseUrl: "http://sim.internal", secret: "s3", fetchImpl: async () => { throw new Error("down"); } });
    expect(await down.export("docx", DOC)).toMatchObject({ ok: false, status: 0, kind: "unavailable", detail: "down" });
    expect(await createSimClient({ baseUrl: "", secret: "s3" }).export("docx", DOC)).toMatchObject({ ok: false, kind: "not_configured" });
  });
});

describe("sim client script", () => {
  const ABOUT = { run: 3, made: "2026-12-14", pop_scale: 250, seed: 4 };

  it("posts the run's parameters and what is known of the run, and returns the script's text", async () => {
    const capture: { url?: string; init?: RequestInit } = {};
    const client = createSimClient({ baseUrl: "http://sim.internal/", secret: "s3", fetchImpl: answering(200, "import starsim as ss\n", capture) });
    expect(await client.script(PARAMS, ABOUT)).toEqual({ ok: true, text: "import starsim as ss\n" });
    expect(capture.url).toBe("http://sim.internal/script");
    expect(JSON.parse(capture.init?.body as string)).toEqual({ params: PARAMS, about: ABOUT });
    expect((capture.init?.headers as Record<string, string>).authorization).toBe("Bearer s3");
    expect(capture.init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("tells parameters the service cannot read from a service that is down", async () => {
    const refused = createSimClient({ baseUrl: "http://sim.internal", secret: "s3", fetchImpl: answering(422, { ok: false, error: { kind: "invalid_params", detail: [{ loc: ["params", "disease", "beta"], msg: "too high" }] } }) });
    expect(await refused.script(PARAMS, {})).toEqual({ ok: false, status: 422, kind: "invalid_params", detail: "params.disease.beta: too high" });
    const failed = createSimClient({ baseUrl: "http://sim.internal", secret: "s3", fetchImpl: answering(500, { ok: false, error: { kind: "execution_failed", detail: "boom" } }) });
    expect(await failed.script(PARAMS, {})).toEqual({ ok: false, status: 500, kind: "execution_failed", detail: "boom" });
    const slow = createSimClient({ baseUrl: "http://sim.internal", secret: "s3", fetchImpl: answering(504, { ok: false, error: { kind: "timeout", seconds: 45 } }) });
    expect(await slow.script(PARAMS, {})).toMatchObject({ ok: false, status: 504, kind: "timeout" });
    const unauthorized = createSimClient({ baseUrl: "http://sim.internal", secret: "s3", fetchImpl: answering(401, { ok: false, error: { kind: "unauthorized" } }) });
    expect(await unauthorized.script(PARAMS, {})).toMatchObject({ ok: false, status: 401, kind: "unauthorized" });
    const down = createSimClient({ baseUrl: "http://sim.internal", secret: "s3", fetchImpl: async () => { throw new Error("down"); } });
    expect(await down.script(PARAMS, {})).toMatchObject({ ok: false, status: 0, kind: "unavailable", detail: "down" });
    expect(await createSimClient({ baseUrl: "", secret: "s3" }).script(PARAMS, {})).toMatchObject({ ok: false, kind: "not_configured" });
  });
});
