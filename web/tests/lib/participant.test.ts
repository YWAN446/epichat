import { describe, expect, it } from "vitest";
import { loadSettings } from "@/lib/config";
import { apiRefusal, consentOf, firstSteps, isStudyMember, participantStatus, redirectFor } from "@/lib/participant";
import { en } from "@/lib/i18n/catalogue/en";
import { EMPTY_PROFILE } from "@/lib/profile/schema";
import { TERMS_VERSION } from "@/lib/terms";

const settings = loadSettings({});
const open = loadSettings({ ALLOWED_EMAIL_DOMAINS: "*" });
const user = { id: "u1", email: "student@emory.edu", email_confirmed_at: "2026-10-01T00:00:00Z" };
const CONSENT = "2026-12-14";
/** In the study, under the current consent text, terms agreed, questionnaire saved. */
const joined = { terms_version: TERMS_VERSION, study_choice: "joined" as const, consent_version: CONSENT, consented_at: "2026-12-14T00:00:00Z", profile_completed_at: "2026-12-14T00:05:00Z" };
/** Not in the study: an answer like any other. */
const declined = { terms_version: TERMS_VERSION, study_choice: "declined" as const, consent_version: null, consented_at: null, profile_completed_at: "2026-12-14T00:05:00Z" };
/** Enrolled when the study was required: consent to the old text, no terms, no choice. */
const before = { consent_version: "2026-10-10", consented_at: "2026-10-12T00:00:00Z", profile_completed_at: "2026-10-12T00:05:00Z" };

describe("firstSteps (the study is optional; the terms are not)", () => {
  it("asks a new person for both", () => {
    expect(firstSteps(null, CONSENT)).toEqual({ terms: true, study: true });
    expect(firstSteps({ consent_version: null, consented_at: null }, CONSENT)).toEqual({ terms: true, study: true });
  });

  it("asks nothing more of someone who agreed to the terms and answered about the study, whichever answer", () => {
    expect(firstSteps(joined, CONSENT)).toEqual({ terms: false, study: false });
    expect(firstSteps(declined, CONSENT)).toEqual({ terms: false, study: false });
  });

  it("asks someone enrolled before the study became optional for both, whatever consent they gave then", () => {
    expect(firstSteps(before, "2026-10-10")).toEqual({ terms: true, study: true });
    expect(firstSteps(before, CONSENT)).toEqual({ terms: true, study: true });
  });

  it("asks a study member again when the consent text changed, and leaves alone someone who said no", () => {
    expect(firstSteps(joined, "2027-02-01")).toEqual({ terms: false, study: true });
    expect(firstSteps(declined, "2027-02-01")).toEqual({ terms: false, study: false });
    // Someone who left keeps the version they once agreed to: still not asked.
    expect(firstSteps({ ...declined, consent_version: "2026-10-10", consented_at: "2026-10-12T00:00:00Z" }, "2027-02-01")).toEqual({ terms: false, study: false });
    // "joined" without a recorded agreement is not an answer.
    expect(firstSteps({ ...joined, consented_at: null }, CONSENT)).toEqual({ terms: false, study: true });
  });

  it("asks everyone again when the terms changed, and only for the terms", () => {
    expect(firstSteps({ ...joined, terms_version: "2026-01-01" }, CONSENT)).toEqual({ terms: true, study: false });
    expect(firstSteps({ ...declined, terms_version: null }, CONSENT)).toEqual({ terms: true, study: false });
  });
});

describe("participantStatus", () => {
  it("sends a signed-out visitor to sign in", () => {
    expect(participantStatus(null, null, settings, CONSENT)).toBe("sign_in");
  });

  it("forbids an unconfirmed address or a domain that is not allowed", () => {
    expect(participantStatus({ ...user, email_confirmed_at: null }, joined, settings, CONSENT)).toBe("forbidden");
    expect(participantStatus({ ...user, email: "a@gmail.com" }, joined, settings, CONSENT)).toBe("forbidden");
  });

  it("admits any confirmed address once the setting opens EpiChat, and still no unconfirmed one", () => {
    const gmail = { ...user, email: "someone@gmail.com" };
    expect(participantStatus(gmail, joined, open, CONSENT)).toBe("ok");
    expect(participantStatus(gmail, declined, open, CONSENT)).toBe("ok");
    expect(participantStatus(gmail, null, open, CONSENT)).toBe("consent");
    expect(participantStatus({ ...gmail, email_confirmed_at: null }, joined, open, CONSENT)).toBe("forbidden");
    expect(participantStatus({ ...gmail, email: null }, joined, open, CONSENT)).toBe("forbidden");
  });

  it("sends anyone who still owes a first step to the first-steps page", () => {
    expect(participantStatus(user, null, settings, CONSENT)).toBe("consent");
    expect(participantStatus(user, before, settings, "2026-10-10")).toBe("consent");
    expect(participantStatus(user, { ...joined, terms_version: null }, settings, CONSENT)).toBe("consent");
    expect(participantStatus(user, { ...joined, study_choice: null }, settings, CONSENT)).toBe("consent");
    expect(participantStatus(user, joined, settings, "2027-02-01")).toBe("consent");
  });

  it("lets someone who said no to the study use EpiChat like anyone else", () => {
    expect(participantStatus(user, declined, settings, CONSENT)).toBe("ok");
    expect(participantStatus(user, declined, settings, "2027-02-01")).toBe("ok");
  });

  it("asks for the profile after the first steps when the questionnaire was never saved", () => {
    expect(participantStatus(user, { ...joined, profile_completed_at: null }, settings, CONSENT)).toBe("profile");
    expect(participantStatus(user, { ...declined, profile_completed_at: undefined }, settings, CONSENT)).toBe("profile");
    expect(participantStatus(user, { ...joined, terms_version: null, profile_completed_at: null }, settings, CONSENT)).toBe("consent");
  });

  it("admits a confirmed, allowed user who finished the first steps and saved a profile", () => {
    expect(participantStatus(user, joined, settings, CONSENT)).toBe("ok");
  });
});

describe("isStudyMember", () => {
  it("is true for someone who joined, whatever the consent text they agreed to, and false after a no", () => {
    expect(isStudyMember(joined)).toBe(true);
    expect(isStudyMember({ ...joined, consent_version: "2026-10-10" })).toBe(true);
    expect(isStudyMember(declined)).toBe(false);
    // Someone who left keeps the date they once consented: still not a member.
    expect(isStudyMember({ ...declined, consent_version: "2026-10-10", consented_at: "2026-10-12T00:00:00Z" })).toBe(false);
    expect(isStudyMember(null)).toBe(false);
    expect(isStudyMember({ consent_version: null, consented_at: null })).toBe(false);
  });

  it("counts someone who consented while the study was required as in it, even in a row the migration has not marked", () => {
    expect(isStudyMember(before)).toBe(true);
    expect(isStudyMember({ ...before, study_choice: "joined" })).toBe(true);
  });
});

describe("consentOf", () => {
  it("reads a stored profile as the checks read it, and no profile as none", () => {
    expect(consentOf(null)).toBeNull();
    const profile = { termsVersion: TERMS_VERSION, studyChoice: "declined" as const, consentVersion: null, consentedAt: null, fields: { ...EMPTY_PROFILE, completedAt: "2026-12-14T00:05:00Z" } };
    expect(consentOf(profile)).toEqual({ terms_version: TERMS_VERSION, study_choice: "declined", consent_version: null, consented_at: null, profile_completed_at: "2026-12-14T00:05:00Z" });
    expect(participantStatus(user, consentOf(profile), settings, CONSENT)).toBe("ok");
  });
});

describe("redirectFor", () => {
  it("sends each status where it belongs, and tells the sign-in page why an ineligible account arrived", () => {
    expect(redirectFor("sign_in")).toBe("/sign-in");
    expect(redirectFor("forbidden")).toBe("/sign-in?forbidden=1");
    expect(redirectFor("consent")).toBe("/consent");
    expect(redirectFor("profile")).toBe("/profile");
    expect(redirectFor("ok")).toBeNull();
  });
});

describe("apiRefusal", () => {
  it("answers each status with the spec's code and leaves someone who finished signing up alone", () => {
    expect(apiRefusal(en, "sign_in")).toEqual({ status: 401, code: "not_signed_in", message: "Please sign in." });
    expect(apiRefusal(en, "forbidden")).toEqual({ status: 403, code: "email_not_allowed", message: "This account cannot use EpiChat." });
    expect(apiRefusal(en, "consent")).toEqual({ status: 403, code: "consent_required", message: "Please finish the first steps before continuing." });
    expect(apiRefusal(en, "profile")).toEqual({ status: 403, code: "profile_required", message: "Please tell us about yourself before continuing." });
    expect(apiRefusal(en, "ok")).toBeNull();
  });
});
