import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ adminClient: vi.fn() }));
vi.mock("@/lib/consent", () => ({ loadConsent: vi.fn(async () => ({ version: "2026-12-14", markdown: "" })) }));

import { POST } from "@/app/api/consent/route";
import { adminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { TERMS_VERSION } from "@/lib/terms";
import { callOn, fakeAdmin, type Outcome } from "../helpers/fakeAdmin";

const USER = "11111111-1111-1111-1111-111111111111";
const CONSENT = "2026-12-14";
const CONFIRM = { adult: true, terms: true };
const BASE = { user_id: USER, email: "student@emory.edu", participant_type: null };
/** In the study under the current text, terms agreed. */
const JOINED = { ...BASE, terms_version: TERMS_VERSION, study_choice: "joined", consent_version: CONSENT, consented_at: "2026-12-14T10:00:00Z" };
const DECLINED = { ...BASE, terms_version: TERMS_VERSION, study_choice: "declined", consent_version: null, consented_at: null };
/** Enrolled when the study was required. */
const BEFORE = { ...BASE, participant_type: "other", consent_version: "2026-10-10", consented_at: "2026-10-12T10:00:00Z" };

let admin: ReturnType<typeof fakeAdmin>;
let signOut: ReturnType<typeof vi.fn>;

function signedInAs(email: string | null, confirmed = true) {
  signOut = vi.fn(async () => ({ error: null }));
  const user = email === null ? null : { id: USER, email, email_confirmed_at: confirmed ? "2026-10-01T12:00:00Z" : null };
  vi.mocked(createClient).mockResolvedValue({ auth: { getUser: async () => ({ data: { user } }), signOut } } as never);
}

/** The stored profile the route will read (null: none yet), then whatever the writes answer. */
function withProfile(row: Record<string, unknown> | null, ...then: Outcome[]) {
  admin = fakeAdmin({ profiles: [{ data: row }, ...then] });
  vi.mocked(adminClient).mockReturnValue(admin.client);
}

function post(body: unknown) {
  return POST(new Request("http://localhost/api/consent", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
}

// The route reads the profile before it writes: the upsert is on a later query than the first.
const upsert = () =>
  admin.recorded.filter((query) => query.table === "profiles").flatMap((query) => query.calls).find(([method]) => method === "upsert")?.[1][0] as Record<string, unknown> | undefined;
const events = () => ((callOn(admin.recorded, "step_events", "insert")?.[0] ?? []) as Record<string, unknown>[]).map((event) => ({ kind: event.kind, meta: event.meta }));

describe("POST /api/consent (the first steps: the terms, and the optional study)", () => {
  beforeEach(() => {
    signedInAs("student@emory.edu");
    withProfile(null);
  });
  afterEach(() => vi.unstubAllEnvs());

  it("records a new person's agreement to the terms and that they joined the study, and logs both", async () => {
    expect((await post({ confirm: CONFIRM, study: "join" })).status).toBe(204);
    expect(upsert()).toMatchObject({ user_id: USER, email: "student@emory.edu", terms_version: TERMS_VERSION, study_choice: "joined", consent_version: CONSENT });
    expect(upsert()?.terms_agreed_at).toBe(upsert()?.consented_at);
    expect(events()).toEqual([
      { kind: "terms_agreed", meta: { version: TERMS_VERSION, adult: true } },
      { kind: "consent_given", meta: { version: CONSENT } },
    ]);
    expect(signOut).not.toHaveBeenCalled();
  });

  it("records a no to the study as an answer: the person stays signed in, with a profile and no consent recorded", async () => {
    expect((await post({ confirm: CONFIRM, study: "decline" })).status).toBe(204);
    const row = upsert()!;
    expect(row).toMatchObject({ user_id: USER, terms_version: TERMS_VERSION, study_choice: "declined" });
    expect(row).not.toHaveProperty("consent_version");
    expect(row).not.toHaveProperty("consented_at");
    expect(events()).toEqual([
      { kind: "terms_agreed", meta: { version: TERMS_VERSION, adult: true } },
      { kind: "consent_declined", meta: { version: CONSENT } },
    ]);
    expect(signOut).not.toHaveBeenCalled();
  });

  it("lets nobody past the terms with a study choice alone, or past the study with the terms alone", async () => {
    for (const body of [{ study: "join" }, { study: "decline" }, { confirm: CONFIRM }]) {
      expect((await post(body)).status).toBe(400);
      withProfile(null);
    }
    withProfile(BEFORE);
    expect((await post({ study: "join" })).status).toBe(400);
    expect(upsert()).toBeUndefined();
    expect(events()).toEqual([]);
  });

  it("refuses boxes sent unticked, unknown fields, an empty body, and what is not JSON, before reading anything", async () => {
    for (const body of [
      { confirm: { adult: false, terms: true }, study: "join" },
      { confirm: { adult: true }, study: "join" },
      { confirm: CONFIRM, study: "maybe" },
      { confirm: CONFIRM, study: "join", participantType: "other" },
      { decision: "agree", participantType: "other" },
      {},
      "not json",
    ]) {
      expect((await post(body)).status).toBe(400);
    }
    expect(admin.recorded).toEqual([]);
  });

  it("asks someone enrolled before the study became optional for both, and records their new answer", async () => {
    withProfile(BEFORE);
    expect((await post({ confirm: CONFIRM, study: "decline" })).status).toBe(204);
    expect(upsert()).toMatchObject({ terms_version: TERMS_VERSION, study_choice: "declined" });
    // They never chose to join: this is a first no, not leaving.
    expect(events().map((event) => event.kind)).toEqual(["terms_agreed", "consent_declined"]);
  });

  it("lets a study member leave from the account menu, keeping what they agreed to and logging that they left", async () => {
    withProfile(JOINED);
    expect((await post({ study: "decline" })).status).toBe(204);
    const row = upsert()!;
    expect(row).toMatchObject({ study_choice: "declined" });
    for (const untouched of ["consent_version", "consented_at", "terms_version", "terms_agreed_at"]) expect(row).not.toHaveProperty(untouched);
    expect(events()).toEqual([{ kind: "study_left", meta: { version: CONSENT } }]);
  });

  it("lets someone outside the study join later, under the current consent text", async () => {
    withProfile(DECLINED);
    expect((await post({ study: "join" })).status).toBe(204);
    expect(upsert()).toMatchObject({ study_choice: "joined", consent_version: CONSENT });
    expect(upsert()).not.toHaveProperty("terms_version");
    expect(events()).toEqual([{ kind: "consent_given", meta: { version: CONSENT } }]);
  });

  it("records a study member's agreement to a newer consent text, and writes nothing when an answer changes nothing", async () => {
    withProfile({ ...JOINED, consent_version: "2026-10-10" });
    expect((await post({ study: "join" })).status).toBe(204);
    expect(upsert()).toMatchObject({ study_choice: "joined", consent_version: CONSENT });
    expect(events()).toEqual([{ kind: "consent_given", meta: { version: CONSENT } }]);

    for (const [row, body] of [[JOINED, { study: "join" }], [DECLINED, { study: "decline" }], [JOINED, { confirm: CONFIRM, study: "join" }]] as const) {
      withProfile(row);
      expect((await post(body)).status).toBe(204);
      expect(upsert()).toBeUndefined();
      expect(events()).toEqual([]);
    }
  });

  it("records the terms alone when only they changed, for someone in the study or not", async () => {
    for (const row of [JOINED, DECLINED]) {
      withProfile({ ...row, terms_version: "2026-01-01" });
      expect((await post({ study: row.study_choice === "joined" ? "join" : "decline" })).status).toBe(400);
      withProfile({ ...row, terms_version: "2026-01-01" });
      expect((await post({ confirm: CONFIRM })).status).toBe(204);
      expect(upsert()).toMatchObject({ terms_version: TERMS_VERSION });
      expect(upsert()).not.toHaveProperty("study_choice");
      expect(events().map((event) => event.kind)).toEqual(["terms_agreed"]);
    }
  });

  it("turns away a signed-out request, an unconfirmed address, and a domain that is not allowed", async () => {
    signedInAs(null);
    expect((await post({ confirm: CONFIRM, study: "join" })).status).toBe(401);
    signedInAs("student@emory.edu", false);
    expect((await post({ confirm: CONFIRM, study: "join" })).status).toBe(403);
    signedInAs("someone@gmail.com");
    expect((await post({ confirm: CONFIRM, study: "join" })).status).toBe(403);
    expect(admin.recorded).toEqual([]);
  });

  it("takes any confirmed address once ALLOWED_EMAIL_DOMAINS is the star", async () => {
    vi.stubEnv("ALLOWED_EMAIL_DOMAINS", "*");
    signedInAs("someone@gmail.com");
    expect((await post({ confirm: CONFIRM, study: "decline" })).status).toBe(204);
    expect(upsert()).toMatchObject({ email: "someone@gmail.com", study_choice: "declined" });
    signedInAs("someone@gmail.com", false);
    expect((await post({ confirm: CONFIRM, study: "decline" })).status).toBe(403);
  });

  it("answers 500 and logs no event when the profile cannot be read or saved", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    admin = fakeAdmin({ profiles: [{ data: null, error: { message: "down" } }] });
    vi.mocked(adminClient).mockReturnValue(admin.client);
    expect((await post({ confirm: CONFIRM, study: "join" })).status).toBe(500);
    withProfile(null, { data: null, error: { message: "column missing" } });
    expect((await post({ confirm: CONFIRM, study: "join" })).status).toBe(500);
    expect(events()).toEqual([]);
    quiet.mockRestore();
  });
});
