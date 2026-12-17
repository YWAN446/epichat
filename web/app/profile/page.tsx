import { redirect } from "next/navigation";
import { Brand } from "@/components/Brand";
import { LanguageMenu } from "@/components/LanguageMenu";
import { ProfileSetup } from "@/components/ProfileSetup";
import { isResearcher } from "@/lib/config";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { offeredLocales } from "@/lib/i18n/locales";
import { requestLocale } from "@/lib/i18n/server";
import { loadParticipant } from "@/lib/participant.server";
import { diseaseOptions } from "@/lib/profile/options";
import { EMPTY_PROFILE, prefillRole } from "@/lib/profile/schema";

export const dynamic = "force-dynamic";

/** The questionnaire after consent (profile spec, section 3); a participant with a saved profile may come back to edit it. */
export default async function ProfilePage() {
  const participant = await loadParticipant();
  if (participant.status === "sign_in" || participant.status === "forbidden") redirect("/sign-in");
  if (participant.status === "consent") redirect("/consent");
  const fields = participant.profile?.fields ?? EMPTY_PROFILE;
  const t = catalogueFor(await requestLocale());
  const languages = offeredLocales(participant.settings.offeredLanguages, isResearcher(participant.settings, participant.user?.email));
  return (
    <main className={`${languages.length > 1 ? "relative " : ""}mx-auto flex min-h-dvh max-w-2xl flex-col px-6 py-10`}>
      {languages.length > 1 && (
        <div className="absolute top-4 right-4">
          <LanguageMenu offered={languages} />
        </div>
      )}
      <Brand />
      <p className="mt-6 text-sm text-ink-soft">{t.firstSteps.signedInAs(participant.user?.email ?? "")}</p>
      <div className="mt-6">
        <ProfileSetup
          initial={fields}
          prefillRole={fields.role ?? prefillRole(participant.profile?.participantType ?? null)}
          diseases={diseaseOptions()}
          completed={participant.status === "ok"}
        />
      </div>
    </main>
  );
}
