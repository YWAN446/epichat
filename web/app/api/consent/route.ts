import { z } from "zod";
import { isAllowedEmail, normalizeEmail } from "@/lib/auth";
import { loadConsent } from "@/lib/consent";
import { loadSettings } from "@/lib/config";
import { consentOf, firstSteps, isStudyMember } from "@/lib/participant";
import { supabaseProfileStore, type FirstStepsRecord } from "@/lib/profiles";
import { supabaseStepEventSink, type StepEvent } from "@/lib/stepEvents";
import { adminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { TERMS_VERSION } from "@/lib/terms";

/**
 * What the first-steps page sends. `confirm` is the two ticked boxes (18 or
 * older; the terms of use and the privacy notice) and cannot be sent unticked.
 * `study` is the choice about the usability study: the first time, or a change
 * of mind from the account menu.
 */
const Body = z.strictObject({
  confirm: z.strictObject({ adult: z.literal(true), terms: z.literal(true) }).optional(),
  study: z.enum(["join", "decline"]).optional(),
});

/**
 * Save the signed-in person's agreement to the terms and their choice about
 * the usability study. Whatever the page still had to ask must be in the body:
 * nobody gets past the terms by sending only a study choice. Declining the
 * study is an answer, not a refusal: the person stays signed in and uses
 * EpiChat like anyone else.
 */
export async function POST(request: Request): Promise<Response> {
  const settings = loadSettings();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new Response(null, { status: 401 });
  if (!user.email_confirmed_at || !isAllowedEmail(user.email, settings.allowedEmailDomains)) {
    return new Response(null, { status: 403 });
  }

  let body: z.infer<typeof Body>;
  try {
    const result = Body.safeParse(JSON.parse(await request.text()));
    if (!result.success) return new Response(null, { status: 400 });
    body = result.data;
  } catch {
    return new Response(null, { status: 400 });
  }
  if (!body.confirm && !body.study) return new Response(null, { status: 400 });

  try {
    const admin = adminClient();
    const profiles = supabaseProfileStore(admin);
    const { version } = await loadConsent();
    const profile = await profiles.get(user.id);
    const owed = firstSteps(consentOf(profile), version);
    if ((owed.terms && !body.confirm) || (owed.study && !body.study)) return new Response(null, { status: 400 });

    const record: FirstStepsRecord = {};
    const events: StepEvent[] = [];
    if (body.confirm && owed.terms) {
      record.termsVersion = TERMS_VERSION;
      events.push({ kind: "terms_agreed", meta: { version: TERMS_VERSION, adult: true } });
    }
    // Joining again under a newer consent text is a change even when the stored choice already says "joined".
    const inStudy = isStudyMember(consentOf(profile));
    if (body.study === "join" && (!inStudy || owed.study)) {
      record.study = { choice: "joined", consentVersion: version };
      events.push({ kind: "consent_given", meta: { version } });
    }
    if (body.study === "decline" && (inStudy || profile?.studyChoice !== "declined")) {
      record.study = { choice: "declined" };
      // Leaving after having joined is its own event: what was collected until now stays in the study.
      events.push(inStudy ? { kind: "study_left", meta: { version: profile?.consentVersion ?? null } } : { kind: "consent_declined", meta: { version } });
    }

    if (record.termsVersion || record.study) {
      // The profile and the study's membership record are saved together or not at all (migration 0010). The
      // events are a second, best-effort trace: a lost one does not undo the answer.
      await profiles.recordFirstSteps(user.id, normalizeEmail(user.email ?? ""), record, new Date());
      await supabaseStepEventSink(admin).log(user.id, events);
    }
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error("consent route failed", error instanceof Error ? error.message : "unknown error");
    return new Response(null, { status: 500 });
  }
}
