import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/participant.server", () => ({ requireParticipant: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ adminClient: vi.fn() }));
vi.mock("@/lib/sim/client", () => ({ createSimClient: vi.fn() }));

import { GET } from "@/app/api/runs/[id]/script/route";
import { loadSettings } from "@/lib/config";
import { requireParticipant } from "@/lib/participant.server";
import { createSimClient } from "@/lib/sim/client";
import { validateParams } from "@/lib/sim/params";
import { aboutRun, scriptParams } from "@/lib/sim/scriptAbout";
import { adminClient } from "@/lib/supabase/admin";
import { callOn, fakeAdmin } from "../helpers/fakeAdmin";

const USER = { id: "11111111-1111-1111-1111-111111111111", email: "student@emory.edu" };
const RUN = "66666666-6666-4666-8666-666666666666";
const EARLIER = "55555555-5555-4555-8555-555555555555";
const CONVERSATION = "44444444-4444-4444-8444-444444444444";
// as a run is stored: 1,000 initial cases and 500 treatments a day, in people; one simulated person stands for 250
const PARAMS = {
  schema_version: 2, disease: { model: "seir", dur_exp: { mean_days: 3 }, seed: { mode: "count", value: 1000 } },
  interventions: [{ type: "treatment", coverage: 0.5, start_day: 10, capacity: 500 }], run: { n_agents: 20000, solver: "abm" },
};
const STATS = { peak_infections: 125000, peak_day: 40, total_infected: 390000, total_deaths: 12, n_agents: 20000, sim_days: 366, starsim_version: "4.0.0", rand_seed: 4, model_code: "0123abcd4567", solver: "abm" };
const ROW = { user_id: USER.id, conversation_id: CONVERSATION, created_at: "2026-12-14T15:04:05.123Z", effective_params: PARAMS, stats: STATS, pop_scale: 250 };
const SCRIPT = '"""EpiChat run 2 as a Starsim script."""\nimport starsim as ss\n';

let admin: ReturnType<typeof fakeAdmin>;
let script: ReturnType<typeof vi.fn>;

function get(id: string) {
  return GET(new Request(`http://localhost/api/runs/${id}/script`), { params: Promise.resolve({ id }) });
}

function serve(row: unknown, listed: unknown = [{ id: EARLIER }, { id: RUN }]) {
  admin = fakeAdmin({ runs: [{ data: row }, { data: listed }] });
  vi.mocked(adminClient).mockReturnValue(admin.client);
}

describe("GET /api/runs/[id]/script", () => {
  beforeEach(() => {
    vi.mocked(requireParticipant).mockResolvedValue({ ok: true, user: USER, settings: loadSettings({ SIM_INTERNAL_URL: "http://sim", SIM_SHARED_SECRET: "s" }) });
    script = vi.fn(async () => ({ ok: true, text: SCRIPT }));
    vi.mocked(createSimClient).mockReturnValue({ script } as never);
    serve(ROW);
  });

  it("answers the run's Starsim script as a Python file named by the run's number, written from the parameters as the service ran them", async () => {
    const response = await get(RUN);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/x-python; charset=utf-8");
    expect(response.headers.get("content-disposition")).toBe('attachment; filename="epichat-run-2.py"');
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.text()).toBe(SCRIPT);
    expect(vi.mocked(createSimClient).mock.calls[0][0]).toEqual({ baseUrl: "http://sim", secret: "s" });
    const [sent, about] = script.mock.calls[0];
    // review, 2026-12-14: the stored counts are people; sent as stored, the script began with 1,000 of 20,000 simulated people infected, where the run had 4
    expect(sent.disease.seed).toMatchObject({ mode: "count", value: 4 });
    expect(sent.interventions[0].capacity).toBe(2);
    expect(sent.run.n_agents).toBe(20000);
    expect(about).toEqual({
      run: 2, made: "2026-12-14", pop_scale: 250, starsim_version: "4.0.0", seed: 4, code: "0123abcd4567",
      shown: { peak_infections: 125000, peak_day: 40, total_infected: 390000, total_deaths: 12 },
      sources: [],          // none was recorded with this run, and the script says so
    });
    expect(callOn(admin.recorded, "runs", "eq")).toEqual(["id", RUN]);
    expect(admin.recorded.some((r) => r.table === "scenarios")).toBe(false);          // a run with no scenario asks for none
  });

  it("tells the script where the run's values came from: the sources recorded with it, and the disease database's for the scenario's disease", async () => {
    const SCENARIO = "33333333-3333-4333-8333-333333333333";
    const measles = { schema_version: 2, disease: { model: "seir", dur_exp: { mean_days: 12 }, dur_inf: { mean_days: 8 } }, run: { n_agents: 20000, solver: "abm" } };
    const citation = "UN WPP 2024, Kenya, 2024. https://population.un.org/dataportal/";
    admin = fakeAdmin({
      runs: [{ data: { ...ROW, scenario_id: SCENARIO, effective_params: measles, data_sources: [{ field: "birth_rate", value: 27.4, citation, description: "", alternatives: [] }] } }, { data: [{ id: RUN }] }],
      scenarios: [{ data: { disease: "measles" } }],
    });
    vi.mocked(adminClient).mockReturnValue(admin.client);
    expect((await get(RUN)).status).toBe(200);
    expect(callOn(admin.recorded, "scenarios", "eq")).toEqual(["id", SCENARIO]);
    const sources = script.mock.calls[0][1].sources as { kind: string; what: string; value: string; source: string }[];
    expect(sources[0]).toMatchObject({ kind: "Data (public sources and EpiChat's bundled tables)", source: citation });
    expect(sources.filter((s) => s.kind === "EpiChat's disease database, for Measles").map((s) => [s.value, s.source])).toEqual([
      ["12 days", "https://pmc.ncbi.nlm.nih.gov/articles/PMC5930806/"], ["8 days", "https://www.cdc.gov/measles/hcp/clinical-overview/index.html"],
    ]);

    // a scenario that cannot be read leaves the database's sources out, and the download still comes
    script.mockClear();
    admin = fakeAdmin({ runs: [{ data: { ...ROW, scenario_id: SCENARIO, effective_params: measles } }, { data: [{ id: RUN }] }], scenarios: [{ data: null, error: { message: "boom" } }] });
    vi.mocked(adminClient).mockReturnValue(admin.client);
    expect((await get(RUN)).status).toBe(200);
    expect(script.mock.calls[0][1].sources).toEqual([]);
  });

  it("counts the download as an export of the format starsim, with the run and its conversation", async () => {
    await get(RUN);
    const logged = admin.recorded.find((r) => r.table === "step_events")!;
    expect(logged.calls[0]).toEqual(["insert", [[{ user_id: USER.id, session_id: null, conversation_id: CONVERSATION, turn_id: null, kind: "export", stage: null, tool: null, meta: { format: "starsim", run_id: RUN } }]]]);
  });

  it("names the file by the run's id when its number cannot be read, and leaves the number out of the header", async () => {
    serve(ROW, []);
    const response = await get(RUN);
    expect(response.headers.get("content-disposition")).toBe('attachment; filename="epichat-run-66666666.py"');
    expect(script.mock.calls[0][1]).not.toHaveProperty("run");
  });

  it("answers 404 for a malformed id, a missing run, another participant's run, or a failed run; passes the gate through", async () => {
    expect((await get("nope")).status).toBe(404);
    serve(null);
    expect((await get(RUN)).status).toBe(404);
    serve({ ...ROW, user_id: "22222222-2222-2222-2222-222222222222" });
    expect((await get(RUN)).status).toBe(404);
    serve({ ...ROW, effective_params: null });
    expect((await get(RUN)).status).toBe(404);
    expect(script).not.toHaveBeenCalled();
    vi.mocked(requireParticipant).mockResolvedValue({ ok: false, response: new Response(null, { status: 401 }) });
    expect((await get(RUN)).status).toBe(401);
  });

  it("says so when the service cannot write the script, and counts no download", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    script.mockResolvedValueOnce({ ok: false, status: 0, kind: "unavailable", detail: "down" });
    const down = await get(RUN);
    expect(down.status).toBe(503);
    expect((await down.json()).message).toContain("temporarily unavailable");
    expect(admin.recorded.some((r) => r.table === "step_events")).toBe(false);
    // what a second try cannot mend: parameters the service refuses or cannot build, and stored ones the app can no longer read
    for (const kind of ["invalid_params", "execution_failed"]) {
      serve(ROW);
      script.mockResolvedValueOnce({ ok: false, status: 422, kind, detail: "disease.dur_inf.mean_days: too long" });
      const old = await get(RUN);
      expect(old.status).toBe(422);
      expect((await old.json()).message).toContain("Run the scenario again");
    }
    script.mockClear();
    serve({ ...ROW, effective_params: { disease_type: "sir", beta: 22.8, dur_inf: 3650, n_agents: 10000, sim_dur_years: 1 } });
    expect((await get(RUN)).status).toBe(422);
    expect(script).not.toHaveBeenCalled();
    admin = fakeAdmin({ runs: [{ data: null, error: { message: "down" } }] });
    vi.mocked(adminClient).mockReturnValue(admin.client);
    expect((await get(RUN)).status).toBe(500);
  });
});

describe("what the script's header is told of a run", () => {
  it("gives only what the stored run has, each a number, a date or a version", () => {
    expect(aboutRun({ created_at: "2026-12-14T15:04:05Z", stats: null, pop_scale: null }, null)).toEqual({ made: "2026-12-14", pop_scale: 1 });
    // a run stored before the seed of the shown replicate was kept, with a scale kept as text
    const { rand_seed: _seed, model_code: _code, ...before } = STATS;
    void _seed; void _code;
    expect(aboutRun({ created_at: "2026-11-02T00:00:00Z", stats: before as never, pop_scale: "2419.6" }, 7)).toEqual({
      run: 7, made: "2026-11-02", pop_scale: 2419.6, starsim_version: "4.0.0", shown: { peak_infections: 125000, peak_day: 40, total_infected: 390000, total_deaths: 12 },
    });
    const odd = aboutRun({ created_at: "not a date", stats: { ...STATS, starsim_version: "4.0.0; import os", rand_seed: 1.5, model_code: "not hex", peak_day: Number.NaN } as never, pop_scale: 0.5 }, null);
    expect(odd).toEqual({});
  });
});

describe("a stored run's parameters as the service ran them", () => {
  const stored = (over: Record<string, unknown> = {}, run: Record<string, unknown> = {}) => {
    const r = validateParams({ schema_version: 2, disease: { seed: { mode: "count", value: 1000 } }, ...over, run: { n_agents: 10000, solver: "abm", ...run } });
    if (!r.ok) throw new Error(r.error);
    return r.params;
  };

  it("turns the people of a seed count and of a treatment's capacity back into simulated people, at the run's scale", () => {
    const agents = scriptParams(stored({ interventions: [{ type: "treatment", coverage: 0.5, capacity: 1000 }] }), 200, "abm")!;
    expect(agents.disease.seed).toMatchObject({ mode: "count", value: 5 });
    expect(agents.interventions[0].capacity).toBe(5);
    // a seeding on a later day and a share: a count is converted, a share is left as it is
    expect(scriptParams(stored({ disease: { seed: { mode: "count", value: 1000, day: 7 } } }), 200)!.disease.seed).toMatchObject({ value: 5, day: 7 });
    expect(scriptParams(stored({ disease: { seed: { mode: "fraction", value: 0.001 } } }), 200)!.disease.seed).toMatchObject({ mode: "fraction", value: 0.001 });
    // a run at the population itself (scale 1) is sent as stored
    expect(scriptParams(stored({}, { n_agents: 2000000, solver: "ode" }), 1)!.disease.seed).toMatchObject({ mode: "count", value: 1000 });
  });

  it("gives a compartmental run its exact count as the share it ran with", () => {
    // 1,000 people at 300 people a simulated person are not a whole number of them: the run was sent the share
    const ode = scriptParams(stored({}, { solver: "ode" }), 300)!;
    expect(ode.disease.seed.mode).toBe("fraction");
    expect(ode.disease.seed.value).toBeCloseTo(1000 / 3_000_000, 12);
  });

  it("runs a run stored before its mode was in the mode its stats name, and gives up on parameters it cannot read", () => {
    expect(scriptParams(stored({}, { solver: null }), 200, "abm")!.run.solver).toBe("abm");
    expect(scriptParams(stored({}, { solver: null }), 200)!.run.solver).toBeNull();
    expect(scriptParams(stored({}, { solver: "ode" }), 200, "abm")!.run.solver).toBe("ode");          // the stored mode is the run's
    expect(scriptParams(null, 200)).toBeNull();
    expect(scriptParams({ disease_type: "sir", beta: 22.8, dur_inf: 3650, n_agents: 10000, sim_dur_years: 1 }, 200)).toBeNull();
    expect(scriptParams(stored(), Number.NaN)!.disease.seed.value).toBe(1000);
  });
});
