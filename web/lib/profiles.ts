import type { SupabaseClient } from "@supabase/supabase-js";
import type { Experience, ExportFormat, Goal, ParticipantType, ResultsPref, Role, StudyChoice } from "./enums";
import { EMPTY_PROFILE, type ProfileFields, type ProfilePatchArgs, type SetupArgs } from "./profile/schema";

export type Profile = {
  userId: string;
  email: string;
  /** The study category of the first consent form; no longer asked (the questionnaire's role replaced it). */
  participantType: ParticipantType | null;
  /** The terms of use the person agreed to, with the confirmation that they are 18 or older; null until they have. */
  termsVersion: string | null;
  termsAgreedAt: string | null;
  /** Whether they take part in the usability study, and since when; null until they have chosen. */
  studyChoice: StudyChoice | null;
  studyChoiceAt: string | null;
  /** The consent text they agreed to when they last joined the study, and when. Kept after they leave. */
  consentVersion: string | null;
  consentedAt: string | null;
  /** The questionnaire and the preferences (profile spec, section 4); defaults until saved. */
  fields: ProfileFields;
  /** When the first-use tutorial was first started or its offer declined; null until then. */
  tutorialSeenAt: string | null;
};

export type FirstStepsRecord = {
  /** The version of the terms agreed to, when the page asked for them. */
  termsVersion?: string;
  /** The study choice; `consentVersion` is the text a person joining agreed to. */
  study?: { choice: "joined"; consentVersion: string } | { choice: "declined" };
};

export interface ProfileStore {
  get(userId: string): Promise<Profile | null>;
  /**
   * Save what the first-steps page asked: the terms agreed to, the study choice, or both. Creates the profile when
   * there is none. Joining records the consent text's version; leaving keeps the earlier one. A study choice is
   * also added to the membership record (`study_membership`), in the same transaction.
   */
  recordFirstSteps(userId: string, email: string, steps: FirstStepsRecord, now: Date): Promise<void>;
  touch(userId: string, now: Date): Promise<void>;
  /** Save the questionnaire; `first` when this save completed the profile. */
  saveProfile(userId: string, input: SetupArgs, now: Date): Promise<{ first: boolean }>;
  /** Change only the given fields. */
  patchProfile(userId: string, patch: ProfilePatchArgs, now: Date): Promise<void>;
  /** Record that the tutorial was started or declined; a time already recorded is kept. */
  markTutorialSeen(userId: string, now: Date): Promise<void>;
}

type Row = {
  user_id: string;
  email: string;
  participant_type: ParticipantType | null;
  terms_version?: string | null;
  terms_agreed_at?: string | null;
  study_choice?: StudyChoice | null;
  study_choice_at?: string | null;
  consent_version: string | null;
  consented_at: string | null;
  role?: Role | null;
  experience?: Experience | null;
  goals?: Goal[] | null;
  disease_interest?: string | null;
  country_interest?: string | null;
  decisions?: string | null;
  affiliation?: string | null;
  home_country?: string | null;
  preferred_language?: string | null;
  results_pref?: ResultsPref | null;
  report_format?: ExportFormat | null;
  memory_enabled?: boolean | null;
  profile_completed_at?: string | null;
  tutorial_seen_at?: string | null;
};

const COLUMNS =
  "user_id, email, participant_type, terms_version, terms_agreed_at, study_choice, study_choice_at, consent_version, consented_at, role, experience, goals, disease_interest, country_interest, decisions, affiliation, home_country, preferred_language, results_pref, report_format, memory_enabled, profile_completed_at, tutorial_seen_at";

function fieldsFrom(row: Row): ProfileFields {
  return {
    role: row.role ?? null,
    experience: row.experience ?? null,
    goals: row.goals ?? [],
    diseaseInterest: row.disease_interest ?? null,
    countryInterest: row.country_interest ?? null,
    decisions: row.decisions ?? null,
    affiliation: row.affiliation ?? null,
    homeCountry: row.home_country ?? null,
    preferredLanguage: row.preferred_language ?? null,
    resultsPref: row.results_pref ?? EMPTY_PROFILE.resultsPref,
    reportFormat: row.report_format ?? EMPTY_PROFILE.reportFormat,
    memoryEnabled: row.memory_enabled ?? EMPTY_PROFILE.memoryEnabled,
    completedAt: row.profile_completed_at ?? null,
  };
}

const COLUMN_OF: Record<keyof ProfilePatchArgs, string> = {
  role: "role",
  experience: "experience",
  goals: "goals",
  diseaseInterest: "disease_interest",
  countryInterest: "country_interest",
  decisions: "decisions",
  affiliation: "affiliation",
  homeCountry: "home_country",
  preferredLanguage: "preferred_language",
  resultsPref: "results_pref",
  reportFormat: "report_format",
  memoryEnabled: "memory_enabled",
};

/** The given fields as columns; an undefined field is left alone, a null one is cleared. */
function columnsOf(patch: ProfilePatchArgs): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) out[COLUMN_OF[key as keyof ProfilePatchArgs]] = value;
  }
  return out;
}

export function supabaseProfileStore(admin: SupabaseClient): ProfileStore {
  const store: ProfileStore = {
    async get(userId) {
      const { data, error } = await admin.from("profiles").select(COLUMNS).eq("user_id", userId).maybeSingle();
      if (error) throw new Error(`profiles read failed: ${error.message}`);
      if (!data) return null;
      const row = data as Row;
      return {
        userId: row.user_id,
        email: row.email,
        participantType: row.participant_type,
        termsVersion: row.terms_version ?? null,
        termsAgreedAt: row.terms_agreed_at ?? null,
        studyChoice: row.study_choice ?? null,
        studyChoiceAt: row.study_choice_at ?? null,
        consentVersion: row.consent_version,
        consentedAt: row.consented_at,
        fields: fieldsFrom(row),
        tutorialSeenAt: row.tutorial_seen_at ?? null,
      };
    },

    async recordFirstSteps(userId, email, steps, now) {
      // One database function (migration 0010): the profile and the membership record change together.
      const { error } = await admin.rpc("record_first_steps", {
        p_user: userId,
        p_email: email,
        p_terms_version: steps.termsVersion ?? null,
        p_study: steps.study?.choice ?? null,
        p_consent_version: steps.study?.choice === "joined" ? steps.study.consentVersion : null,
        p_now: now.toISOString(),
      });
      if (error) throw new Error(`record_first_steps failed: ${error.message}`);
    },

    async markTutorialSeen(userId, now) {
      const { error } = await admin.from("profiles").update({ tutorial_seen_at: now.toISOString() }).eq("user_id", userId).is("tutorial_seen_at", null);
      if (error) throw new Error(`profiles tutorial update failed: ${error.message}`);
    },

    async touch(userId, now) {
      const { error } = await admin.from("profiles").update({ last_seen_at: now.toISOString() }).eq("user_id", userId);
      if (error) throw new Error(`profiles touch failed: ${error.message}`);
    },

    async saveProfile(userId, input, now) {
      const existing = await store.get(userId);
      const first = !existing?.fields.completedAt;
      const stamp = now.toISOString();
      const payload = { ...columnsOf(input), ...(first ? { profile_completed_at: stamp } : {}), profile_updated_at: stamp };
      const { error } = await admin.from("profiles").update(payload).eq("user_id", userId);
      if (error) throw new Error(`profiles update failed: ${error.message}`);
      return { first };
    },

    async patchProfile(userId, patch, now) {
      const { error } = await admin.from("profiles").update({ ...columnsOf(patch), profile_updated_at: now.toISOString() }).eq("user_id", userId);
      if (error) throw new Error(`profiles update failed: ${error.message}`);
    },
  };
  return store;
}
