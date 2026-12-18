import type { SupabaseClient } from "@supabase/supabase-js";
import { vi } from "vitest";
import { fakeAdmin } from "./fakeAdmin";
import { POST as readCounts } from "@/app/api/counts/read/route";
import { GET as diseaseReferences } from "@/app/api/diseases/[key]/references/route";
import { DELETE as removeMemory } from "@/app/api/memories/[id]/route";
import { GET as listMemories, POST as addMemory } from "@/app/api/memories/route";
import { GET as readProfile } from "@/app/api/profile/route";
import { POST as setUpProfile } from "@/app/api/profile/setup/route";
import { GET as readReport } from "@/app/api/reports/[id]/route";
import { GET as readRun } from "@/app/api/runs/[id]/route";
import { GET as readScript } from "@/app/api/runs/[id]/script/route";
import { POST as share } from "@/app/api/shares/route";
import { POST as stopTurn } from "@/app/api/turns/[id]/stop/route";
import { readCountsImage } from "@/lib/counts/readImage";
import { createSimClient } from "@/lib/sim/client";
import { adminClient } from "@/lib/supabase/admin";

// Every message a route answers with, each called as a person meets it: the routes' database, simulation service and
// picture reader are fakes. The calling test file mocks "@/lib/supabase/admin" (adminClient), "@/lib/sim/client"
// (createSimClient) and "@/lib/counts/readImage" (readCountsImage) with vi.fn, and the person (requireParticipant).

export type RouteAnswer = { file: string; status: number; code: unknown; message: string };

const ID = "66666666-6666-4666-8666-666666666666";
const CONVERSATION = "44444444-4444-4444-8444-444444444444";
const RUN_ROW = {
  user_id: "u-1", conversation_id: CONVERSATION, created_at: "2026-12-14T15:04:05.123Z", pop_scale: 1,
  effective_params: { schema_version: 2, disease: { model: "seir", dur_exp: { mean_days: 3 } }, run: { n_agents: 20000, solver: "abm" } },
  stats: { peak_infections: 9, peak_day: 3, total_infected: 40, total_deaths: 0, n_agents: 20000, sim_days: 30, solver: "abm" },
};
export const PICTURE = { mediaType: "image/png", data: "iVBORw0KGgo=" };
const withId = (id: string) => ({ params: Promise.resolve({ id }) });
const at = (path: string, init?: RequestInit) => new Request(`http://localhost${path}`, init);
export const posted = (path: string, body: unknown) => at(path, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });
/** A database that answers every query with an error. */
const down = (): SupabaseClient => {
  const failure = { data: null, error: { message: "down" }, count: null };
  const chain: object = new Proxy({}, { get: (_, key) => (key === "then" ? (resolve: (value: unknown) => void) => resolve(failure) : () => chain) });
  return { from: () => chain, rpc: async () => failure } as unknown as SupabaseClient;
};
export const database = (client: SupabaseClient) => vi.mocked(adminClient).mockReturnValue(client);
const service = (kind: "invalid_params" | "unavailable") => {
  const failed = async () => ({ ok: false, status: 503, kind, detail: "down" });
  vi.mocked(createSimClient).mockReturnValue({ export: failed, script: failed } as never);
};

/** Each route's answer with a message, in order, the file it comes from named as messages.txt names it. */
export async function routeAnswers(): Promise<RouteAnswer[]> {
  const answers: RouteAnswer[] = [];
  const route = async (file: string, call: () => Promise<Response>) => {
    const response = await call();
    const { code, message } = (await response.json()) as { code?: unknown; message?: unknown };
    if (typeof message !== "string") throw new Error(`app/api/${file}/route.ts answered ${response.status} without a message`);
    answers.push({ file: `app/api/${file}/route.ts`, status: response.status, code, message });
  };
  // a picture of counts: a request that cannot be read; no message left today or the month's budget used is capMessage's
  // (limitAnswers); a reservation that fails; nothing found; a table that cannot be read
  await route("counts/read", () => readCounts(posted("/api/counts/read", "not json")));
  database(down());
  await route("counts/read", () => readCounts(posted("/api/counts/read", PICTURE)));
  database(fakeAdmin({ "rpc:reserve_turn": [{ data: "ok" }, { data: "ok" }] }).client);
  vi.mocked(readCountsImage).mockResolvedValueOnce({ reading: { kind: "none" }, inputTokens: 0, outputTokens: 0, costUsd: 0 } as never);
  await route("counts/read", () => readCounts(posted("/api/counts/read", PICTURE)));
  vi.mocked(readCountsImage).mockResolvedValueOnce({ reading: { kind: "unreadable" }, inputTokens: 0, outputTokens: 0, costUsd: 0 } as never);
  await route("counts/read", () => readCounts(posted("/api/counts/read", PICTURE)));
  await route("diseases/[key]/references", () => diseaseReferences(at("/api/diseases/nothing/references"), { params: Promise.resolve({ key: "nothing" }) }));
  database(down());
  await route("memories", () => listMemories());
  database(fakeAdmin({ memories: [{ count: 30 }] }).client);
  await route("memories", () => addMemory(posted("/api/memories", { kind: "preference", text: "Plain language, please." })));
  database(fakeAdmin().client);
  await route("memories/[id]", () => removeMemory(at(`/api/memories/${ID}`, { method: "DELETE" }), withId(ID)));
  database(down());
  await route("memories/[id]", () => removeMemory(at(`/api/memories/${ID}`, { method: "DELETE" }), withId(ID)));
  await route("profile", () => readProfile());
  await route("profile/setup", () => setUpProfile(posted("/api/profile/setup", { role: "student", experience: "none", goals: ["learning"] })));
  await route("reports/[id]", () => readReport(at(`/api/reports/${ID}?format=odt`), withId(ID)));
  await route("reports/[id]", () => readReport(at("/api/reports/nope?format=md"), withId("nope")));
  await route("reports/[id]", () => readReport(at(`/api/reports/${ID}?format=md`), withId(ID)));
  database(fakeAdmin({ reports: [{ data: { id: ID, user_id: "u-1", conversation_id: CONVERSATION, version: 1, title: "Measles", document: {} } }] }).client);
  service("unavailable");
  await route("reports/[id]", () => readReport(at(`/api/reports/${ID}?format=pdf`), withId(ID)));
  await route("runs/[id]", () => readRun(at("/api/runs/nope"), withId("nope")));
  database(down());
  await route("runs/[id]", () => readRun(at(`/api/runs/${ID}`), withId(ID)));
  await route("runs/[id]/script", () => readScript(at("/api/runs/nope/script"), withId("nope")));
  await route("runs/[id]/script", () => readScript(at(`/api/runs/${ID}/script`), withId(ID)));
  for (const kind of ["invalid_params", "unavailable"] as const) {
    database(fakeAdmin({ runs: [{ data: RUN_ROW }, { data: [{ id: ID }] }] }).client);
    service(kind);
    await route("runs/[id]/script", () => readScript(at(`/api/runs/${ID}/script`), withId(ID)));
  }
  await route("shares", () => share(posted("/api/shares", {})));
  database(fakeAdmin().client);
  await route("shares", () => share(posted("/api/shares", { conversationId: CONVERSATION })));
  database(fakeAdmin({ conversations: [{ data: { id: CONVERSATION, title: "Measles", active_scenario_id: null } }], turns: [{ data: [] }] }).client);
  await route("shares", () => share(posted("/api/shares", { conversationId: CONVERSATION })));
  database(down());
  await route("shares", () => share(posted("/api/shares", { conversationId: CONVERSATION })));
  await route("turns/[id]/stop", () => stopTurn(posted("/api/turns/nope/stop", {}), withId("nope")));
  await route("turns/[id]/stop", () => stopTurn(posted(`/api/turns/${ID}/stop`, {}), withId(ID)));
  return answers;
}

/** The picture route's answers when no message is left today, and when the month's budget is used (lib/usage.ts's sentences). */
export async function limitAnswers(): Promise<RouteAnswer[]> {
  const answers: RouteAnswer[] = [];
  for (const cap of ["daily_turns", "monthly_budget"]) {
    database(fakeAdmin({ "rpc:reserve_turn": [{ data: cap }] }).client);
    const response = await readCounts(posted("/api/counts/read", PICTURE));
    const { code, message } = (await response.json()) as { code?: unknown; message?: unknown };
    answers.push({ file: "app/api/counts/read/route.ts", status: response.status, code, message: String(message) });
  }
  return answers;
}
