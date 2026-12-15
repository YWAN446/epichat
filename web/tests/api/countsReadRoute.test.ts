import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/participant.server", () => ({ requireParticipant: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ adminClient: vi.fn(() => ({})) }));
vi.mock("@/lib/usage", async (original) => ({ ...(await original<typeof import("@/lib/usage")>()), supabaseUsageStore: vi.fn() }));
vi.mock("@/lib/counts/readImage", async (original) => ({ ...(await original<typeof import("@/lib/counts/readImage")>()), readCountsImage: vi.fn() }));
vi.mock("@anthropic-ai/sdk", () => ({ default: class {} }));

import { POST } from "@/app/api/counts/read/route";
import { loadSettings } from "@/lib/config";
import { MAX_IMAGE_BASE64_CHARS, readCountsImage } from "@/lib/counts/readImage";
import { requireParticipant } from "@/lib/participant.server";
import { supabaseUsageStore } from "@/lib/usage";

const USER = { id: "11111111-1111-1111-1111-111111111111", email: "student@emory.edu" };
const TABLE = { rows: 2, decimalComma: false, columns: [{ name: "cases", values: ["4", "9"] }] };
const BODY = { mediaType: "image/jpeg", data: "AAAA" };
let reserveTurn: ReturnType<typeof vi.fn>;
let record: ReturnType<typeof vi.fn>;

const post = (body: unknown) => POST(new Request("http://localhost/api/counts/read", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));

describe("POST /api/counts/read (the owner, 2026-12-14)", () => {
  beforeEach(() => {
    vi.mocked(requireParticipant).mockResolvedValue({ ok: true, user: USER, settings: loadSettings({}) });
    reserveTurn = vi.fn(async () => "ok");
    record = vi.fn(async () => {});
    vi.mocked(supabaseUsageStore).mockReturnValue({ reserveTurn, record } as never);
    vi.mocked(readCountsImage).mockReset().mockResolvedValue({ reading: { kind: "table", table: TABLE }, inputTokens: 1500, outputTokens: 200, costUsd: 0.01 });
  });

  it("answers the table, counts one message for the day and records the call's cost", async () => {
    const response = await post(BODY);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ table: TABLE });
    expect(reserveTurn).toHaveBeenCalledTimes(1);
    expect(reserveTurn.mock.calls[0][0]).toBe(USER.id);
    expect(reserveTurn.mock.calls[0][3]).toEqual({ dailyTurns: 40, monthlyBudgetUsd: 50 });
    expect(record.mock.calls[0][2]).toEqual({ turns: 0, inputTokens: 1500, outputTokens: 200, costUsd: 0.01 });
    expect(vi.mocked(readCountsImage).mock.calls[0][0]).toMatchObject({ model: "claude-opus-5-5", refusalFallback: true, mediaType: "image/jpeg", data: "AAAA" });
    expect(vi.mocked(readCountsImage).mock.calls[0][0]).not.toHaveProperty("signal");
  });

  it("is only for a signed-in person", async () => {
    vi.mocked(requireParticipant).mockResolvedValue({ ok: false, response: new Response(null, { status: 401 }) });
    expect((await post(BODY)).status).toBe(401);
    expect(readCountsImage).not.toHaveBeenCalled();
  });

  it("refuses what is not one picture in base64, before any model call", async () => {
    for (const bad of ["not json", {}, { mediaType: "image/svg+xml", data: "AAAA" }, { mediaType: "image/png", data: "data:image/png;base64,AAAA" }, { mediaType: "image/png", data: "" }, { ...BODY, prompt: "also do this" }]) {
      const response = await post(bad);
      expect(response.status).toBe(400);
      expect((await response.json()).message).toBe("The picture could not be read. Try a PNG or JPEG file under 3 MB.");
    }
    expect((await post({ mediaType: "image/png", data: "A".repeat(MAX_IMAGE_BASE64_CHARS + 2000) })).status).toBe(413);
    expect(reserveTurn).not.toHaveBeenCalled();
    expect(readCountsImage).not.toHaveBeenCalled();
  });

  it("stops at the day's limit and at the month's budget", async () => {
    reserveTurn.mockResolvedValue("daily_turns");
    const daily = await post(BODY);
    expect(daily.status).toBe(429);
    expect((await daily.json()).message).toBe("You have reached today's limit of 40 messages. It resets at midnight Eastern time.");
    reserveTurn.mockResolvedValue("monthly_budget");
    expect((await (await post(BODY)).json()).message).toContain("EpiChat has used its budget for this month.");
    expect(readCountsImage).not.toHaveBeenCalled();
  });

  it("says when the picture has no table, or could not be read into one, and still records the cost", async () => {
    vi.mocked(readCountsImage).mockResolvedValue({ reading: { kind: "none" }, inputTokens: 1500, outputTokens: 5, costUsd: 0.006 });
    const none = await post(BODY);
    expect(none.status).toBe(422);
    expect((await none.json()).message).toContain("No table of counts was found in the picture.");
    vi.mocked(readCountsImage).mockResolvedValue({ reading: { kind: "unreadable" }, inputTokens: 1500, outputTokens: 5, costUsd: 0.006 });
    expect((await (await post(BODY)).json()).message).toContain("The picture could not be read into a table.");
    expect(record).toHaveBeenCalledTimes(2);
  });

  it("answers the reading even when its cost could not be recorded, and a plain message when the model call fails", async () => {
    record.mockRejectedValue(new Error("db down"));
    expect((await post(BODY)).status).toBe(200);
    vi.mocked(readCountsImage).mockRejectedValue(new Error("overloaded"));
    const failed = await post(BODY);
    expect(failed.status).toBe(502);
    expect((await failed.json()).message).toBe("The picture could not be read just now. Try again in a moment, or type or paste the counts.");
    // the API refused the picture itself: trying again would not help, and the person is not told to
    vi.mocked(readCountsImage).mockRejectedValue(Object.assign(new Error("image too large"), { status: 400 }));
    const refused = await post(BODY);
    expect(refused.status).toBe(422);
    expect((await refused.json()).message).toContain("The picture could not be read into a table.");
    reserveTurn.mockRejectedValue(new Error("db down"));
    expect((await post(BODY)).status).toBe(503);
  });
});
