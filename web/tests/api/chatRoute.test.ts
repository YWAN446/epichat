import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@anthropic-ai/sdk", () => ({ default: class FakeAnthropic {} }));
vi.mock("@/lib/participant.server", () => ({ requireParticipant: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ adminClient: vi.fn(() => ({})) }));
vi.mock("@/lib/chat/handleChat", () => ({ handleChat: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/i18n/server", () => ({ requestLocale: vi.fn(async () => "fr") }));

import { after } from "next/server";
import { POST } from "@/app/api/chat/route";
import { handleChat, type ChatDeps } from "@/lib/chat/handleChat";
import { loadSettings } from "@/lib/config";
import { requireParticipant } from "@/lib/participant.server";
import { adminClient } from "@/lib/supabase/admin";
import { fakeAdmin } from "../helpers/fakeAdmin";
import { TIME_LIMIT } from "@/lib/chat/runTurn";

const USER = { id: "11111111-1111-1111-1111-111111111111", email: "student@emory.edu" };
const SETTINGS = loadSettings({ UNLIMITED_EMAILS: "student@emory.edu" });

function post(body = "{}") {
  return POST(new Request("http://localhost/api/chat", { method: "POST", body }));
}

describe("POST /api/chat", () => {
  beforeEach(() => {
    vi.mocked(requireParticipant).mockReset();
    vi.mocked(handleChat).mockReset();
    vi.mocked(after).mockReset();
  });

  it("answers the gate's refusal as it is", async () => {
    vi.mocked(requireParticipant).mockResolvedValue({ ok: false, response: Response.json({ code: "consent_required", message: "x" }, { status: 403 }) });
    const response = await post();
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "consent_required" });
    expect(handleChat).not.toHaveBeenCalled();
  });

  it("streams the handler's events as server-sent events, passing the caller, the raw body, and an abort signal", async () => {
    vi.mocked(requireParticipant).mockResolvedValue({ ok: true, user: USER, settings: SETTINGS });
    vi.mocked(handleChat).mockImplementation(async (_deps, _user, _body, emit) => {
      emit({ type: "text", delta: "Hi" });
      emit({ type: "done", turnId: "t1", conversationId: "c1", notice: null });
    });
    const response = await post('{"text":"hello"}');
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/event-stream; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("no-cache, no-transform");
    expect(await response.text()).toBe('data: {"type":"text","delta":"Hi"}\n\ndata: {"type":"done","turnId":"t1","conversationId":"c1","notice":null}\n\n');

    const [deps, user, body, , signal] = vi.mocked(handleChat).mock.calls[0] as [ChatDeps, { id: string }, string, unknown, AbortSignal];
    expect(user).toEqual({ id: USER.id });
    expect(body).toBe('{"text":"hello"}');
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(deps.settings).toBe(SETTINGS);
    expect(deps.locale).toBe("fr");
    expect(deps.offered).toEqual(["en"]);
    expect(deps.newId()).toMatch(/^[0-9a-f-]{36}$/);
    expect(deps.now()).toBeInstanceOf(Date);
    for (const key of ["usage", "conversations", "messages", "scenarios", "turns", "runs", "sim", "adapters", "client"] as const) expect(deps[key]).toBeTruthy();
  });

  it("gives the handler the languages the person's menu offers, as the chat page does: the setting's, and every one to a researcher", async () => {
    const offeredTo = async (settings: ReturnType<typeof loadSettings>) => {
      vi.mocked(handleChat).mockReset();
      vi.mocked(requireParticipant).mockResolvedValue({ ok: true, user: USER, settings });
      await (await post()).text();
      return (vi.mocked(handleChat).mock.calls[0][0] as ChatDeps).offered;
    };
    expect(await offeredTo(loadSettings({ OFFERED_LANGUAGES: "fr,en" }))).toEqual(["en", "fr"]);
    expect(await offeredTo(loadSettings({ OFFERED_LANGUAGES: "en", RESEARCHER_EMAILS: USER.email }))).toEqual(["en", "es", "fr", "zh"]);
    expect(await offeredTo(loadSettings({ OFFERED_LANGUAGES: "en,es", RESEARCHER_EMAILS: "lead@emory.edu" }))).toEqual(["en", "es"]);
  });

  it("goes on when the page stops listening, and keeps the function alive until the turn is stored", async () => {
    vi.mocked(requireParticipant).mockResolvedValue({ ok: true, user: USER, settings: SETTINGS });
    let signal: AbortSignal | undefined;
    let store = () => {};
    const written: string[] = [];
    vi.mocked(handleChat).mockImplementation(async (_deps, _user, _body, emit, given) => {
      signal = given;
      emit({ type: "text", delta: "Hi" });
      await new Promise<void>((resolve) => { store = resolve; });     // the reply is still being written
      emit({ type: "notice", message: "late" });                        // nobody is listening: this must not throw
      written.push("stored");
    });
    const response = await post();
    const kept = vi.mocked(after).mock.calls[0][0] as Promise<void>;
    let alive = true;
    void kept.then(() => { alive = false; });
    const reader = response.body!.getReader();
    await reader.read();
    await reader.cancel();                                              // the page was closed or left
    expect(signal?.aborted).toBe(false);                                // the reply is finished and stored all the same
    await Promise.resolve();
    expect(alive).toBe(true);
    store();
    await kept;
    expect(written).toEqual(["stored"]);
  });

  it("looks for the participant's request to stop while it works, and stops the turn when it finds one", async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(requireParticipant).mockResolvedValue({ ok: true, user: USER, settings: SETTINGS });
      // two looks find nothing, the third finds the request
      const admin = fakeAdmin({ turn_stops: [{ data: null }, { error: { message: "down" } }, { data: { turn_id: "x" } }] });
      vi.mocked(adminClient).mockReturnValue(admin.client);
      let signal: AbortSignal | undefined;
      let turnId = "";
      vi.mocked(handleChat).mockImplementation(async (deps, _user, _body, _emit, given) => {
        signal = given;
        turnId = deps.newId();
        await new Promise<void>((resolve) => given!.addEventListener("abort", () => resolve()));
      });
      const response = await post();
      await vi.advanceTimersByTimeAsync(3_100);
      expect(signal?.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(1_500);
      expect(signal?.aborted).toBe(true);
      expect(signal?.reason).not.toBe(TIME_LIMIT);
      await response.text();
      const looks = admin.recorded.filter((entry) => entry.table === "turn_stops");
      expect(looks).toHaveLength(3);
      expect(looks[0].calls.filter(([method]) => method === "eq").map(([, args]) => args)).toEqual([["turn_id", turnId], ["user_id", USER.id]]);
      // the turn has ended: no further looks
      await vi.advanceTimersByTimeAsync(10_000);
      expect(admin.recorded.filter((entry) => entry.table === "turn_stops")).toHaveLength(3);
    } finally {
      vi.mocked(adminClient).mockReturnValue({} as never);
      vi.useRealTimers();
    }
  });

  it("cuts the turn off shortly before the function's own limit, and not when the turn has finished", async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(requireParticipant).mockResolvedValue({ ok: true, user: USER, settings: SETTINGS });
      const signals: AbortSignal[] = [];
      vi.mocked(handleChat).mockImplementation(async (_deps, _user, _body, _emit, given) => {
        signals.push(given!);
        if (signals.length === 1) await new Promise<void>((resolve) => given!.addEventListener("abort", () => resolve()));
      });
      const slow = await post();
      await vi.advanceTimersByTimeAsync(284_000);
      expect(signals[0].aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(1_000);
      expect([signals[0].aborted, signals[0].reason]).toEqual([true, TIME_LIMIT]);
      await slow.text();
      const quick = await post();
      await quick.text();
      await vi.advanceTimersByTimeAsync(300_000);
      expect(signals[1].aborted).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("closes the stream even when the handler throws", async () => {
    vi.mocked(requireParticipant).mockResolvedValue({ ok: true, user: USER, settings: SETTINGS });
    vi.mocked(handleChat).mockRejectedValue(new Error("unexpected"));
    const response = await post();
    await expect(response.text()).rejects.toThrow(/unexpected/);
  });
});
