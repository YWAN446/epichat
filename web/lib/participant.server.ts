import { loadConsent, type ConsentText } from "./consent";
import { loadSettings, settingsFor, type Settings } from "./config";
import { catalogueFor } from "./i18n/catalogue";
import { requestLocale } from "./i18n/server";
import { apiRefusal, consentOf, participantStatus, redirectFor, type ParticipantStatus } from "./participant";

export { redirectFor };
import { supabaseProfileStore, type Profile } from "./profiles";
import { adminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";

export type Participant = {
  status: ParticipantStatus;
  user: { id: string; email: string } | null;
  profile: Profile | null;
  settings: Settings;
  consent: ConsentText;
};

/** Everything a page needs to decide whether to render or redirect. Server only. */
export async function loadParticipant(): Promise<Participant> {
  const settings = loadSettings();
  const consent = await loadConsent();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  // A profile that cannot be read is treated as missing: the user is sent to the first steps again.
  const profile = user
    ? await supabaseProfileStore(adminClient())
        .get(user.id)
        .catch((error: unknown) => {
          // Said out loud: a missing migration shows here as every profile failing to read.
          console.error("profile read failed", error instanceof Error ? error.message : "unknown error");
          return null;
        })
    : null;
  const status = participantStatus(user, consentOf(profile), settings, consent.version);
  return { status, user: user ? { id: user.id, email: user.email ?? "" } : null, profile, settings, consent };
}

export type Gate = { ok: true; user: { id: string; email: string }; settings: Settings } | { ok: false; response: Response };

/**
 * The gates every signed-in route applies, in order, answering JSON. The
 * settings are the caller's own. Only the questionnaire's own route lets a
 * person through before the profile is saved.
 */
export async function requireParticipant(options: { allowIncompleteProfile?: boolean } = {}): Promise<Gate> {
  const participant = await loadParticipant();
  const waived = options.allowIncompleteProfile === true && participant.status === "profile";
  const status: ParticipantStatus | null = !participant.user ? "sign_in" : waived || participant.status === "ok" ? null : participant.status;
  if (status || !participant.user) {
    // in the person's language: who they are is known here, so nobody is looked up again
    const t = catalogueFor(await requestLocale({ email: participant.user?.email ?? null }));
    const { status: http, code, message } = apiRefusal(t, status ?? "sign_in")!;
    return { ok: false, response: Response.json({ code, message }, { status: http }) };
  }
  return { ok: true, user: participant.user, settings: settingsFor(participant.settings, participant.user.email) };
}
