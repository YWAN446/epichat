import { describe, expect, it } from "vitest";
import { EMPTY_PROFILE } from "@/lib/profile/schema";
import { supabaseProfileStore } from "@/lib/profiles";
import { callOn, fakeAdmin } from "../helpers/fakeAdmin";

const USER = "11111111-1111-1111-1111-111111111111";
const NOW = new Date("2026-10-07T15:00:00Z");
const ROW = { user_id: USER, email: "a@emory.edu", participant_type: "other", consent_version: "v1", consented_at: "2026-10-02T00:00:00Z" };
const COLUMNS = {
  role: "policy_maker", experience: "some", goals: ["deciding"], disease_interest: "measles", country_interest: "KEN", decisions: "campaign timing", affiliation: "Ministry of Health", home_country: "KEN", preferred_language: "sw",
  results_pref: "summary", report_format: "docx", memory_enabled: false, profile_completed_at: "2026-10-09T00:00:00Z",
};

describe("supabaseProfileStore", () => {
  it("reads one profile by user id and maps the columns", async () => {
    const { client, recorded } = fakeAdmin({
      profiles: [{ data: { user_id: USER, email: "a@emory.edu", participant_type: "other", consent_version: "v1", consented_at: "2026-10-02T00:00:00Z" } }],
    });
    const profile = await supabaseProfileStore(client).get(USER);
    // A row from before the study became optional: no terms and no choice recorded.
    expect(profile).toEqual({ userId: USER, email: "a@emory.edu", participantType: "other", termsVersion: null, termsAgreedAt: null, studyChoice: null, studyChoiceAt: null, consentVersion: "v1", consentedAt: "2026-10-02T00:00:00Z", fields: EMPTY_PROFILE, tutorialSeenAt: null });
    for (const column of ["terms_version", "terms_agreed_at", "study_choice", "study_choice_at"]) expect(String(callOn(recorded, "profiles", "select")?.[0])).toContain(column);
    expect(String(callOn(recorded, "profiles", "select")?.[0])).toContain("tutorial_seen_at");
    expect(callOn(recorded, "profiles", "eq")).toEqual(["user_id", USER]);
    expect(callOn(recorded, "profiles", "maybeSingle")).toEqual([]);
    expect(String(callOn(recorded, "profiles", "select")?.[0])).toContain("profile_completed_at");
  });

  it("maps the questionnaire's columns to the profile fields", async () => {
    const { client } = fakeAdmin({ profiles: [{ data: { ...ROW, ...COLUMNS } }] });
    expect((await supabaseProfileStore(client).get(USER))?.fields).toEqual({
      role: "policy_maker", experience: "some", goals: ["deciding"], diseaseInterest: "measles", countryInterest: "KEN", decisions: "campaign timing", affiliation: "Ministry of Health", homeCountry: "KEN", preferredLanguage: "sw",
      resultsPref: "summary", reportFormat: "docx", memoryEnabled: false, completedAt: "2026-10-09T00:00:00Z",
    });
  });

  it("saves the questionnaire, stamping completion the first time only", async () => {
    const first = fakeAdmin({ profiles: [{ data: ROW }, { data: null }] });
    const input = { role: "student" as const, experience: "none" as const, goals: ["learning" as const], diseaseInterest: "measles", countryInterest: null, decisions: null, reportFormat: "md" as const };
    expect(await supabaseProfileStore(first.client).saveProfile(USER, input, NOW)).toEqual({ first: true });
    const update = first.recorded.filter((r) => r.table === "profiles")[1];
    expect(update.calls.find(([m]) => m === "update")?.[1]).toEqual([
      { role: "student", experience: "none", goals: ["learning"], disease_interest: "measles", country_interest: null, decisions: null, report_format: "md", profile_completed_at: NOW.toISOString(), profile_updated_at: NOW.toISOString() },
    ]);
    expect(update.calls.find(([m]) => m === "eq")?.[1]).toEqual(["user_id", USER]);
    const again = fakeAdmin({ profiles: [{ data: { ...ROW, ...COLUMNS } }, { data: null }] });
    expect(await supabaseProfileStore(again.client).saveProfile(USER, input, NOW)).toEqual({ first: false });
    const payload = again.recorded.filter((r) => r.table === "profiles")[1].calls.find(([m]) => m === "update")?.[1][0] as Record<string, unknown>;
    expect(payload).not.toHaveProperty("profile_completed_at");
    expect(payload.profile_updated_at).toBe(NOW.toISOString());
    const failing = fakeAdmin({ profiles: [{ data: ROW }, { data: null, error: { message: "down" } }] });
    await expect(supabaseProfileStore(failing.client).saveProfile(USER, input, NOW)).rejects.toThrow(/down/);
  });

  it("reads the tutorial-seen time and marks it once only", async () => {
    const seen = fakeAdmin({ profiles: [{ data: { ...ROW, tutorial_seen_at: "2026-11-22T10:00:00Z" } }] });
    expect((await supabaseProfileStore(seen.client).get(USER))?.tutorialSeenAt).toBe("2026-11-22T10:00:00Z");
    const { client, recorded } = fakeAdmin();
    await supabaseProfileStore(client).markTutorialSeen(USER, NOW);
    expect(callOn(recorded, "profiles", "update")).toEqual([{ tutorial_seen_at: NOW.toISOString() }]);
    expect(callOn(recorded, "profiles", "eq")).toEqual(["user_id", USER]);
    expect(callOn(recorded, "profiles", "is")).toEqual(["tutorial_seen_at", null]);
    const failing = fakeAdmin({ profiles: [{ data: null, error: { message: "down" } }] });
    await expect(supabaseProfileStore(failing.client).markTutorialSeen(USER, NOW)).rejects.toThrow(/down/);
  });

  it("patches only the given fields", async () => {
    const { client, recorded } = fakeAdmin();
    await supabaseProfileStore(client).patchProfile(USER, { goals: ["exploring"], memoryEnabled: false, countryInterest: null }, NOW);
    expect(callOn(recorded, "profiles", "update")).toEqual([{ goals: ["exploring"], memory_enabled: false, country_interest: null, profile_updated_at: NOW.toISOString() }]);
    expect(callOn(recorded, "profiles", "eq")).toEqual(["user_id", USER]);
  });

  it("returns null when there is no row and throws when the database errors", async () => {
    expect(await supabaseProfileStore(fakeAdmin().client).get(USER)).toBeNull();
    const failing = fakeAdmin({ profiles: [{ data: null, error: { message: "down" } }] });
    await expect(supabaseProfileStore(failing.client).get(USER)).rejects.toThrow(/down/);
  });

  it("maps the terms and the study choice", async () => {
    const { client } = fakeAdmin({ profiles: [{ data: { ...ROW, terms_version: "2026-12-14", terms_agreed_at: "2026-12-14T10:00:00Z", study_choice: "declined", study_choice_at: "2026-12-14T10:00:01Z" } }] });
    expect(await supabaseProfileStore(client).get(USER)).toMatchObject({ termsVersion: "2026-12-14", termsAgreedAt: "2026-12-14T10:00:00Z", studyChoice: "declined", studyChoiceAt: "2026-12-14T10:00:01Z" });
  });

  it("saves the terms and joining the study through the one database function, so the profile and the membership record change together", async () => {
    const { client, recorded, rpcCalls } = fakeAdmin();
    await supabaseProfileStore(client).recordFirstSteps(USER, "a@emory.edu", { termsVersion: "2026-12-14", study: { choice: "joined", consentVersion: "2026-12-14" } }, NOW);
    expect(rpcCalls).toEqual([
      ["record_first_steps", { p_user: USER, p_email: "a@emory.edu", p_terms_version: "2026-12-14", p_study: "joined", p_consent_version: "2026-12-14", p_now: NOW.toISOString() }],
    ]);
    // No direct write beside it: a second statement could succeed alone.
    expect(recorded).toEqual([]);
  });

  it("sends a no to the study without a consent version, and the terms alone without a study answer", async () => {
    const { client, rpcCalls } = fakeAdmin();
    const store = supabaseProfileStore(client);
    await store.recordFirstSteps(USER, "a@gmail.com", { study: { choice: "declined" } }, NOW);
    await store.recordFirstSteps(USER, "a@gmail.com", { termsVersion: "2027-01-01" }, NOW);
    expect(rpcCalls.map(([, args]) => args)).toEqual([
      { p_user: USER, p_email: "a@gmail.com", p_terms_version: null, p_study: "declined", p_consent_version: null, p_now: NOW.toISOString() },
      { p_user: USER, p_email: "a@gmail.com", p_terms_version: "2027-01-01", p_study: null, p_consent_version: null, p_now: NOW.toISOString() },
    ]);
  });

  it("fails loudly when the function refuses or is missing", async () => {
    const { client } = fakeAdmin({ "rpc:record_first_steps": [{ data: null, error: { message: "function does not exist" } }] });
    await expect(supabaseProfileStore(client).recordFirstSteps(USER, "a@emory.edu", { study: { choice: "declined" } }, NOW)).rejects.toThrow(/record_first_steps failed: function does not exist/);
  });

  it("touches last_seen_at", async () => {
    const { client, recorded } = fakeAdmin();
    await supabaseProfileStore(client).touch(USER, NOW);
    expect(callOn(recorded, "profiles", "update")).toEqual([{ last_seen_at: NOW.toISOString() }]);
    expect(callOn(recorded, "profiles", "eq")).toEqual(["user_id", USER]);
  });
});
