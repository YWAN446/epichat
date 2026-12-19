import { useTexts } from "@/components/i18n/TextsContext";
import { countryLabel, diseaseLabel } from "@/lib/client/profile";
import { languageLabel } from "@/lib/languages";
import type { ProfileFields } from "@/lib/profile/schema";

/**
 * The practice run's Profile tab: the participant's own answers as plain text, in the page's language. Its labels are the
 * questionnaire's where the English is the same, else its own (tutorial.profile); the answers are named as the
 * questionnaire names them, the preferred language by its own name. Nothing here can be pressed or saved.
 */
export function ProfileSummary({ profile }: { profile: ProfileFields }) {
  const texts = useTexts();
  const p = texts.profile;
  const own = texts.tutorial.profile;
  const none = own.notSet;
  const rows: [string, string][] = [
    [p.memoryKinds.role, profile.role ? p.roles[profile.role] : none],
    [own.experience, profile.experience ? p.experiences[profile.experience] : none],
    [own.goals, profile.goals.length > 0 ? texts.quantities.names(profile.goals.map((goal) => p.goals[goal])) : none],
    [p.fields.disease, diseaseLabel(texts, profile.diseaseInterest) || none],
    [p.fields.country, countryLabel(texts, profile.countryInterest) || none],
    [p.fields.affiliation, profile.affiliation || none],
    [p.fields.homeCountry, countryLabel(texts, profile.homeCountry) || none],
    [p.fields.language, languageLabel(profile.preferredLanguage) || none],
  ];
  return (
    <div className="px-4 py-3 text-sm">
      <p className="mb-3 text-xs text-ink-faint">{own.note}</p>
      <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1.5">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-ink-soft">{label}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
