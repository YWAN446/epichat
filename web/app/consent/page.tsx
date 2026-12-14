import Link from "next/link";
import { redirect } from "next/navigation";
import { Brand } from "@/components/Brand";
import { ConsentForm, StudyChange } from "@/components/ConsentForm";
import { ConsentText } from "@/components/ConsentText";
import { SignOutButton } from "@/components/SignOutButton";
import { withContact } from "@/lib/consent";
import { consentOf, firstSteps, isStudyMember } from "@/lib/participant";
import { loadParticipant } from "@/lib/participant.server";
import { privacyUrl, TERMS_VERSION, termsUrl } from "@/lib/terms";

export const dynamic = "force-dynamic";

const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const LINK = "text-accent underline underline-offset-2";

function on(stamp: string | null | undefined): string {
  return stamp ? `on ${DATE.format(new Date(stamp))}` : "on an earlier date";
}

/**
 * The first steps after signing in (the terms, then the choice about the
 * usability study) for someone who still owes them. For everyone else, the
 * account menu's "Usability study": whether they take part, the consent text,
 * and a button to join or leave.
 */
export default async function ConsentPage() {
  const participant = await loadParticipant();
  if (participant.status === "sign_in" || participant.status === "forbidden") redirect("/sign-in");
  if (participant.status === "profile") redirect("/profile");
  const markdown = withContact(participant.consent.markdown, participant.settings.contactEmail);
  const links = { terms: termsUrl(participant.settings.websiteUrl), privacy: privacyUrl(participant.settings.websiteUrl) };
  const profile = participant.profile;
  const member = isStudyMember(consentOf(profile));

  if (participant.status === "ok") {
    return (
      <main className="mx-auto flex min-h-dvh max-w-2xl flex-col px-6 py-10">
        <Brand />
        <h2 className="mt-6 text-2xl font-semibold">Usability study</h2>
        <p role="status" className="mt-3 text-ink-soft">
          {member
            ? `You are taking part in the usability study. You agreed to its consent text ${on(profile?.consentedAt)} (version ${profile?.consentVersion ?? participant.consent.version}). You can leave at any time and go on using EpiChat; what was collected while you took part is kept for the study.`
            : "You are not taking part in the usability study. Taking part is optional, and you can join at any time: the study then uses what you do from that day on."}
        </p>
        <div className="mt-6">
          <ConsentText markdown={markdown} />
        </div>
        <div className="mt-5">
          <StudyChange joined={member} />
        </div>
        <p className="mt-6 text-sm text-ink-soft">
          You agreed to the{" "}
          <a href={links.terms} target="_blank" rel="noreferrer" className={LINK}>terms of use<span className="sr-only"> (opens in a new tab)</span></a> and read the{" "}
          <a href={links.privacy} target="_blank" rel="noreferrer" className={LINK}>privacy notice<span className="sr-only"> (opens in a new tab)</span></a> {on(profile?.termsAgreedAt)}.
        </p>
        <p className="mt-6">
          <Link href="/chat" className="rounded-full border border-line bg-surface px-4 py-2 text-sm font-medium text-accent hover:border-accent hover:bg-accent-wash">
            Back to the chat
          </Link>
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col px-6 py-10">
      <Brand />
      <h2 className="mt-6 text-2xl font-semibold">Before you start</h2>
      <p className="mt-2 text-sm text-ink-soft">
        Signed in as {participant.user?.email}. Not you, or not now? <SignOutButton />
      </p>
      <div className="mt-6">
        <ConsentForm
          markdown={markdown}
          ask={firstSteps(consentOf(profile), participant.consent.version)}
          links={links}
          member={member}
          // Only someone who agreed to earlier terms is told that they changed; for anyone else they are simply new.
          termsChangedOn={profile?.termsVersion && profile.termsVersion !== TERMS_VERSION ? DATE.format(new Date(`${TERMS_VERSION}T00:00:00Z`)) : null}
        />
      </div>
    </main>
  );
}
