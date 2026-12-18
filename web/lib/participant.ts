import { isAllowedEmail } from "./auth";
import type { Settings } from "./config";
import type { StudyChoice } from "./enums";
import type { Catalogue } from "./i18n/catalogue/en";
import { TERMS_VERSION } from "./terms";

export type ParticipantStatus = "sign_in" | "forbidden" | "consent" | "profile" | "ok";

export type AuthUserLike = { id: string; email?: string | null; email_confirmed_at?: string | null } | null;
export type ConsentLike = {
  /** The terms the person agreed to, with the confirmation that they are 18 or older. */
  terms_version?: string | null;
  /** Whether they take part in the usability study; null until they have chosen. */
  study_choice?: StudyChoice | null;
  /** The consent text they agreed to when they joined the study. */
  consent_version: string | null;
  consented_at: string | null;
  profile_completed_at?: string | null;
} | null;

/** What the first-steps page still has to ask. */
export type FirstSteps = { terms: boolean; study: boolean };

/**
 * What a signed-in person still has to do on the first-steps page (`/consent`):
 * agree to the current terms, and say whether they join the usability study.
 * The study is optional, so "declined" is an answer like "joined". Someone who
 * joined under an older consent text is asked again, because what they agreed
 * to has changed; someone who declined is not, and can join from the account
 * menu. A participant from before the study became optional has agreed to no
 * terms and made no choice, so is asked both.
 */
export function firstSteps(profile: ConsentLike, currentVersion: string): FirstSteps {
  if (!profile) return { terms: true, study: true };
  const joinedCurrent = profile.study_choice === "joined" && !!profile.consented_at && profile.consent_version === currentVersion;
  return { terms: profile.terms_version !== TERMS_VERSION, study: !(joinedCurrent || profile.study_choice === "declined") };
}

/**
 * Where a visitor stands. The pages redirect on anything but "ok", and the
 * API routes refuse. "consent" means the first steps are not finished (the
 * terms, the study choice); after them, no questionnaire yet is "profile"
 * (profile spec, section 7).
 */
export function participantStatus(
  user: AuthUserLike,
  profile: ConsentLike,
  settings: Pick<Settings, "allowedEmailDomains">,
  currentVersion: string,
): ParticipantStatus {
  if (!user) return "sign_in";
  if (!user.email_confirmed_at || !isAllowedEmail(user.email, settings.allowedEmailDomains)) return "forbidden";
  const steps = firstSteps(profile, currentVersion);
  if (!profile || steps.terms || steps.study) return "consent";
  if (!profile.profile_completed_at) return "profile";
  return "ok";
}

/**
 * True for someone taking part in the study now. A person who consented while
 * the study was required and has no choice recorded yet (migration 0010 fills
 * it in; this covers a row it has not reached) is in it too.
 */
export function isStudyMember(profile: ConsentLike): boolean {
  if (!profile) return false;
  return profile.study_choice === "joined" || (profile.study_choice == null && !!profile.consented_at);
}

/** A stored profile as the checks above read it. */
export function consentOf(profile: { termsVersion: string | null; studyChoice: StudyChoice | null; consentVersion: string | null; consentedAt: string | null; fields: { completedAt: string | null } } | null): ConsentLike {
  if (!profile) return null;
  return {
    terms_version: profile.termsVersion,
    study_choice: profile.studyChoice,
    consent_version: profile.consentVersion,
    consented_at: profile.consentedAt,
    profile_completed_at: profile.fields.completedAt,
  };
}

/**
 * Where to send a visitor who has not finished signing up, or null when
 * they may stay. An ineligible account (unconfirmed, or a domain that is not
 * allowed) is told why on the sign-in page and signed out there;
 * otherwise it would bounce between the home page and the chat forever.
 */
export function redirectFor(status: ParticipantStatus): string | null {
  if (status === "sign_in") return "/sign-in";
  if (status === "forbidden") return "/sign-in?forbidden=1";
  if (status === "consent") return "/consent";
  if (status === "profile") return "/profile";
  return null;
}

export type ApiRefusal = { status: 401 | 403; code: "not_signed_in" | "email_not_allowed" | "consent_required" | "profile_required"; message: string };

/** How an API route answers a visitor who has not finished signing up, or null when they may proceed (spec 3.1); in `t`'s language. */
export function apiRefusal(t: Catalogue, status: ParticipantStatus): ApiRefusal | null {
  const said = t.problems.refusals;
  if (status === "sign_in") return { status: 401, code: "not_signed_in", message: said.sign_in };
  if (status === "forbidden") return { status: 403, code: "email_not_allowed", message: said.forbidden };
  if (status === "consent") return { status: 403, code: "consent_required", message: said.consent };
  if (status === "profile") return { status: 403, code: "profile_required", message: said.profile };
  return null;
}
