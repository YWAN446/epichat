import { isResearcher } from "@/lib/config";
import { offeredLocales } from "@/lib/i18n/locales";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { Chat, type DisplayTurn } from "@/components/Chat";
import { SessionProvider } from "@/components/SessionProvider";
import { numberRuns } from "@/lib/client/artifacts";
import { listConversations, supabaseConversationStore } from "@/lib/db/conversations";
import { supabaseRunStore } from "@/lib/db/runs";
import { supabaseShareStore } from "@/lib/db/shares";
import { supabaseTurnStore } from "@/lib/db/turns";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { requestLocale } from "@/lib/i18n/server";
import { loadParticipant, redirectFor } from "@/lib/participant.server";
import { EMPTY_PROFILE } from "@/lib/profile/schema";
import { adminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** Resume a conversation: the server renders its finished turns from turn_events, then the client takes over. */
export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const participant = await loadParticipant();
  const destination = redirectFor(participant.status);
  if (destination || !participant.user) redirect(destination ?? "/sign-in");

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const admin = adminClient();
  const conversation = await supabaseConversationStore(admin).get(id, participant.user.id);
  if (!conversation) notFound();

  const [conversations, stored, share, numbers] = await Promise.all([
    listConversations(admin, participant.user.id),
    supabaseTurnStore(admin).listForReplay(id),
    supabaseShareStore(admin).active(id, participant.user.id),
    // the runs' numbers are a nicety: without them the page still opens, numbering the runs it shows
    supabaseRunStore(admin).numbers?.(id).catch((error: unknown) => {
      console.error("conversation page: the runs' numbers could not be read", error);
      return new Map<string, number>();
    }) ?? new Map<string, number>(),
  ]);
  const replay = numberRuns(stored, numbers);
  // a reply cut off by the length limit is told so in the page's language, written here
  const locale = await requestLocale({ email: participant.user.email });
  const cutOff = { notice: catalogueFor(locale).problems.cutOff, ...(locale === "en" ? {} : { noticeLanguage: locale }) };
  const turns: DisplayTurn[] = replay.map((turn) => ({ id: turn.id, userText: turn.userText, blocks: turn.blocks, ...(turn.stop === "max_tokens" ? cutOff : { notice: null }) }));

  return (
    <SessionProvider>
      <Chat
        email={participant.user.email}
        accountId={participant.user.id}
        conversations={conversations}
        initial={{ id, title: conversation.title, turns }}
        maxMessageChars={participant.settings.maxMessageChars}
        contactEmail={participant.settings.contactEmail}
        websiteUrl={participant.settings.websiteUrl}
        initialShare={share ? { token: share.token, url: `/s/${share.token}`, takenAt: share.taken_at, turnCount: share.turn_count } : null}
        initialProfile={participant.profile?.fields ?? EMPTY_PROFILE}
        tutorialOffer={false}
        researcher={isResearcher(participant.settings, participant.user.email)}
        languages={offeredLocales(participant.settings.offeredLanguages, isResearcher(participant.settings, participant.user.email))}
      />
    </SessionProvider>
  );
}
