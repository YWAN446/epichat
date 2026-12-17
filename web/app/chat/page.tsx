import { isResearcher } from "@/lib/config";
import { offeredLocales } from "@/lib/i18n/locales";
import { redirect } from "next/navigation";
import { Chat } from "@/components/Chat";
import { SessionProvider } from "@/components/SessionProvider";
import { listConversations } from "@/lib/db/conversations";
import { loadParticipant, redirectFor } from "@/lib/participant.server";
import { diseaseOptions } from "@/lib/profile/options";
import { EMPTY_PROFILE } from "@/lib/profile/schema";
import { supabaseProfileStore } from "@/lib/profiles";
import { tutorialEntry } from "@/lib/tutorial/entry";
import { loadRecording } from "@/lib/tutorial/recording";
import { adminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** A new conversation, with the list of earlier ones. */
export default async function ChatPage({ searchParams }: { searchParams: Promise<{ from?: string | string[] }> }) {
  const participant = await loadParticipant();
  const destination = redirectFor(participant.status);
  if (destination || !participant.user) redirect(destination ?? "/sign-in");

  const admin = adminClient();
  // Seen today. A failure here must not keep the page from opening.
  void supabaseProfileStore(admin).touch(participant.user.id, new Date()).catch(() => {});
  const conversations = await listConversations(admin, participant.user.id);
  // The first-use tutorial: a newcomer goes straight in; someone with conversations is offered it once.
  // Never for someone who has just left it, or when its recording cannot be played: the chat must always open.
  const { from } = await searchParams;
  const tutorial = tutorialEntry(participant.profile?.tutorialSeenAt ?? null, conversations.length, { fromTutorial: from === "tutorial", playable: loadRecording() !== null });
  if (tutorial === "redirect") redirect("/tutorial?entry=first_visit");

  return (
    <SessionProvider>
      <Chat
        email={participant.user.email}
        accountId={participant.user.id}
        conversations={conversations}
        initial={null}
        maxMessageChars={participant.settings.maxMessageChars}
        contactEmail={participant.settings.contactEmail}
        websiteUrl={participant.settings.websiteUrl}
        initialShare={null}
        initialProfile={participant.profile?.fields ?? EMPTY_PROFILE}
        diseases={diseaseOptions()}
        tutorialOffer={tutorial === "offer"}
        researcher={isResearcher(participant.settings, participant.user.email)}
        languages={offeredLocales(participant.settings.offeredLanguages, isResearcher(participant.settings, participant.user.email))}
      />
    </SessionProvider>
  );
}
