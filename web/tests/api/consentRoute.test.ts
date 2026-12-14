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
/** Enrolled when the study was required, as migration 0010 leaves them: in the study, old consent text, no terms. */
const BEFORE = { ...BASE, participant_type: "other", study_choice: "joined", consent_version: "2026-10-10", consented_at: "2026-10-12T10:00:00Z" };
/** The same person in a row the migration has not reached: no choice recorded. */
const BEFORE_UNMARKED = { ...BEFORE, study_choice: null };

let admin: ReturnType<typeof fakeAdmin>;
let signOut: ReturnType<typeof vi.fn>;

function signedInAs(email: string | null, confirmed = true) {
  signOut = vi.fn(async () => ({ error: null }));
  const user = email === null ? null : { id: USER, email, email_confirmed_at: confirmed ? "2026-10-01T12:00:00Z" : null };
  vi.mocked(createClient).mockResolvedValue({ auth: { getUser: async () => ({ data: { user } }), signOut } } as never);
}

/** The stored profile the route will read (null: none yet), and what the database answers to the save and to the event insert. */
function withProfile(row: Record<string, unknown> | null, answers: { save?: Outcome; events?: Outcome } = {}) {
  admin = fakeAdmin({ profiles: [{ data: row }], ...(answers.save ? { "rpc:record_first_steps": [answers.save] } : {}), ...(answers.events ? { step_events: [answers.events] } : {}) });
  vi.mocked(adminClient).mockReturnValue(admin.client);
}

function post(body: unknown) {
  return POST(new Request("http://localhost/api/consent", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
}

/** What was handed to the database function that saves the profile and the membership record together, or undefined. */
const saved = () => {
  expect(admin.rpcCalls.length).toBeLessThanOrEqual(1);
  const call = admin.rpcCalls[0];
  if (call) expect(call[0]).toBe("record_first_steps");
  return call?.[1] as { p_user: string; p_email: string; p_terms_version: string | null; p_study: string | null; p_consent_version: string | null; p_now: string } | undefined;
};
const events = () => ((callOn(admin.recorded, "step_events", "insert")?.[0] ?? []) as Record<string, unknown>[]).map((event) => ({ kind: event.kind, meta: event.meta }));

describe("POST /api/consent (the first steps: the terms, and the optional study)", () => {
  beforeEach(() => {
    signedInAs("student@emory.edu");
    withProfile(null);
  });
  afterEach(() => vi.unstubAllEnvs());

  it("records a new person's agreement to the terms and that they joined the study, and logs both", async () => {
    expect((await post({ confirm: CONFIRM, study: "join" })).status).toBe(204);
    expect(saved()).toMatchObject({ p_user: USER, p_email: "student@emory.edu", p_terms_version: TERMS_VERSION, p_study: "joined", p_consent_version: CONSENT });
    expect(events()).toEqual([
      { kind: "terms_agreed", meta: { version: TERMS_VERSION, adult: true } },
      { kind: "consent_given", meta: { version: CONSENT } },
    ]);
    expect(signOut).not.toHaveBeenCalled();
  });

  it("records a no to the study as an answer: the person stays signed in, with a profile and no consent recorded", async () => {
    expect((await post({ confirm: CONFIRM, study: "decline" })).status).toBe(204);
    expect(saved()).toMatchObject({ p_user: USER, p_terms_version: TERMS_VERSION, p_study: "declined", p_consent_version: null });
    expect(events()).toEqual([
      { kind: "terms_agreed", meta: { version: TERMS_VERSION, adult: true } },
      { kind: "consent_declined", meta: { version: CONSENT } },
    ]);
    expect(signOut).not.toHaveBeenCalled();
  });

  it("lets nobody past the terms with a study choice alone, or past the study with the terms alone", async () => {
    for (const row of [null, BEFORE, BEFORE_UNMARKED]) {
      for (const body of [{ study: "join" }, { study: "decline" }, { confirm: CONFIRM }]) {
        withProfile(row);
        expect((await post(body)).status).toBe(400);
        expect(saved()).toBeUndefined();
        expect(events()).toEqual([]);
      }
    }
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
    expect(admin.rpcCalls).toEqual([]);
  });

  it("treats someone enrolled while the study was required as in it: staying renews their consent, leaving is leaving", async () => {
    for (const row of [BEFORE, BEFORE_UNMARKED]) {
      withProfile(row);
      expect((await post({ confirm: CONFIRM, study: "join" })).status).toBe(204);
      expect(saved()).toMatchObject({ p_terms_version: TERMS_VERSION, p_study: "joined", p_consent_version: CONSENT });
      expect(events().map((event) => event.kind)).toEqual(["terms_agreed", "consent_given"]);

      withProfile(row);
      expect((await post({ confirm: CONFIRM, study: "decline" })).status).toBe(204);
      expect(saved()).toMatchObject({ p_terms_version: TERMS_VERSION, p_study: "declined", p_consent_version: null });
      // Not "said no when first asked": they were in, under the text of that time, and what was collected stays.
      expect(events()).toEqual([
        { kind: "terms_agreed", meta: { version: TERMS_VERSION, adult: true } },
        { kind: "study_left", meta: { version: "2026-10-10" } },
      ]);
    }
  });

  it("lets a study member leave from the account menu and logs that they left, without touching the terms", async () => {
    withProfile(JOINED);
    expect((await post({ study: "decline" })).status).toBe(204);
    expect(saved()).toMatchObject({ p_terms_version: null, p_study: "declined", p_consent_version: null });
    expect(events()).toEqual([{ kind: "study_left", meta: { version: CONSENT } }]);
  });

  it("lets someone outside the study join later, under the current consent text", async () => {
    withProfile(DECLINED);
    expect((await post({ study: "join" })).status).toBe(204);
    expect(saved()).toMatchObject({ p_terms_version: null, p_study: "joined", p_consent_version: CONSENT });
    expect(events()).toEqual([{ kind: "consent_given", meta: { version: CONSENT } }]);
  });

  it("asks a member again when the consent text changed: staying records the new version, leaving the one they had agreed to", async () => {
    const outdated = { ...JOINED, consent_version: "2026-11-01" };
    withProfile(outdated);
    expect((await post({ study: "join" })).status).toBe(204);
    expect(saved()).toMatchObject({ p_study: "joined", p_consent_version: CONSENT });
    expect(events()).toEqual([{ kind: "consent_given", meta: { version: CONSENT } }]);

    withProfile(outdated);
    expect((await post({ study: "decline" })).status).toBe(204);
    expect(saved()).toMatchObject({ p_study: "declined" });
    expect(events()).toEqual([{ kind: "study_left", meta: { version: "2026-11-01" } }]);
  });

  it("writes nothing when an answer changes nothing", async () => {
    for (const [row, body] of [[JOINED, { study: "join" }], [DECLINED, { study: "decline" }], [JOINED, { confirm: CONFIRM, study: "join" }], [DECLINED, { confirm: CONFIRM }]] as const) {
      withProfile(row);
      expect((await post(body)).status).toBe(204);
      expect(saved()).toBeUndefined();
      expect(events()).toEqual([]);
    }
  });

  it("records the terms alone when only they changed, for someone in the study or not", async () => {
    for (const row of [JOINED, DECLINED]) {
      withProfile({ ...row, terms_version: "2026-01-01" });
      expect((await post({ study: row.study_choice === "joined" ? "join" : "decline" })).status).toBe(400);
      withProfile({ ...row, terms_version: "2026-01-01" });
      expect((await post({ confirm: CONFIRM })).status).toBe(204);
      expect(saved()).toMatchObject({ p_terms_version: TERMS_VERSION, p_study: null, p_consent_version: null });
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
    expect(admin.rpcCalls).toEqual([]);
  });

  it("takes any confirmed address once ALLOWED_EMAIL_DOMAINS is the star", async () => {
    vi.stubEnv("ALLOWED_EMAIL_DOMAINS", "*");
    signedInAs("someone@gmail.com");
    expect((await post({ confirm: CONFIRM, study: "decline" })).status).toBe(204);
    expect(saved()).toMatchObject({ p_email: "someone@gmail.com", p_study: "declined" });
    signedInAs("someone@gmail.com", false);
    withProfile(null);
    expect((await post({ confirm: CONFIRM, study: "decline" })).status).toBe(403);
    expect(saved()).toBeUndefined();
  });

  it("answers 500 and logs no event when the profile cannot be read or the answer cannot be saved", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    admin = fakeAdmin({ profiles: [{ data: null, error: { message: "down" } }] });
    vi.mocked(adminClient).mockReturnValue(admin.client);
    expect((await post({ confirm: CONFIRM, study: "join" })).status).toBe(500);
    expect(admin.rpcCalls).toEqual([]);
    withProfile(null, { save: { data: null, error: { message: "function record_first_steps does not exist" } } });
    expect((await post({ confirm: CONFIRM, study: "join" })).status).toBe(500);
    expect(events()).toEqual([]);
    quiet.mockRestore();
  });

  it("keeps the answer when only the event trace fails: the membership record was saved with the profile", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    withProfile(JOINED, { events: { data: null, error: { message: "insert failed" } } });
    expect((await post({ study: "decline" })).status).toBe(204);
    expect(saved()).toMatchObject({ p_study: "declined" });
    quiet.mockRestore();
  });
});
