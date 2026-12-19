import { redirect } from "next/navigation";
import { Texts } from "@/components/i18n/Texts";
import { SessionProvider } from "@/components/SessionProvider";
import { TutorialWorkspace } from "@/components/tutorial/TutorialWorkspace";
import { isResearcher } from "@/lib/config";
import { TUTORIAL_ENTRIES, type TutorialEntry } from "@/lib/enums";
import { offeredLocales } from "@/lib/i18n/locales";
import { requestLocale } from "@/lib/i18n/server";
import { loadParticipant, redirectFor } from "@/lib/participant.server";
import { EMPTY_PROFILE } from "@/lib/profile/schema";
import { supabaseProfileStore } from "@/lib/profiles";
import { recordingFor } from "@/lib/tutorial/recordings";
import { tutorialStartedBefore } from "@/lib/tutorial/seen";
import { adminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * The first-use tutorial: a recorded practice conversation on the real workspace. Nothing here reaches the assistant.
 * It is in the page's language, with the language menu the chat has. It plays the practice conversation recorded in that
 * language, or the English one where the language has none (or where its recording no longer matches its buttons): then
 * the conversation column is English, marked so, and one line above the top bar says so in the page's language.
 */
export default async function TutorialPage({ searchParams }: { searchParams: Promise<{ entry?: string | string[] }> }) {
  const participant = await loadParticipant();
  const destination = redirectFor(participant.status);
  if (destination || !participant.user) redirect(destination ?? "/sign-in");

  // A recording the steps cannot play must never strand a participant: the chat is always there.
  const locale = await requestLocale();
  const played = recordingFor(locale);
  if (!played) redirect("/chat?from=tutorial");

  // Seen from the moment the page opens, recorded here rather than by the browser, so leaving can never lead back in.
  // A replay is someone who has started it before; a declined offer is not a start.
  const admin = adminClient();
  const replay = await tutorialStartedBefore(admin, participant.user.id);
  if ((participant.profile?.tutorialSeenAt ?? null) === null) {
    await supabaseProfileStore(admin).markTutorialSeen(participant.user.id, new Date()).catch((error) => console.error("tutorial seen not recorded", error instanceof Error ? error.message : String(error)));
  }

  const { entry: asked } = await searchParams;
  const entry: TutorialEntry = (TUTORIAL_ENTRIES as readonly string[]).includes(String(asked)) ? (asked as TutorialEntry) : "menu";

  return (
    <SessionProvider>
      <Texts locale={locale}>
        <TutorialWorkspace
          recording={played.recording}
          spoken={played.language}
          profile={participant.profile?.fields ?? EMPTY_PROFILE}
          replay={replay}
          entry={entry}
          contactEmail={participant.settings.contactEmail}
          languages={offeredLocales(participant.settings.offeredLanguages, isResearcher(participant.settings, participant.user.email))}
        />
      </Texts>
    </SessionProvider>
  );
}
