import { useTexts } from "@/components/i18n/TextsContext";
import { countryLabel, diseaseLabel } from "@/lib/client/profile";
import { EXPERIENCE_LABELS, GOAL_LABELS, ROLE_LABELS } from "@/lib/enums";
import { languageLabel } from "@/lib/languages";
import type { ProfileFields } from "@/lib/profile/schema";

const NONE = "Not set";

/** The practice run's Profile tab: the participant's own answers as plain text, in English as the tutorial is (its page gives English texts). Nothing here can be pressed or saved. */
export function ProfileSummary({ profile }: { profile: ProfileFields }) {
  const texts = useTexts();
  const rows: [string, string][] = [
    ["Role", profile.role ? ROLE_LABELS[profile.role] : NONE],
    ["Modelling experience", profile.experience ? EXPERIENCE_LABELS[profile.experience] : NONE],
    ["Goals", profile.goals.length > 0 ? profile.goals.map((goal) => GOAL_LABELS[goal]).join(", ") : NONE],
    ["Disease of interest", diseaseLabel(texts, profile.diseaseInterest) || NONE],
    ["Country of interest", countryLabel(texts, profile.countryInterest) || NONE],
    ["Institution or organization", profile.affiliation || NONE],
    ["Country you are based in", countryLabel(texts, profile.homeCountry) || NONE],
    ["Preferred language", languageLabel(profile.preferredLanguage) || NONE],
  ];
  return (
    <div className="px-4 py-3 text-sm">
      <p className="mb-3 text-xs text-ink-faint">You can edit your profile in your own conversations.</p>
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
