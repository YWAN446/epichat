"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useTexts } from "@/components/i18n/TextsContext";
import { useEnglish } from "@/components/i18n/useEnglish";
import { COUNTRY_OPTIONS, HOME_COUNTRY_OPTIONS, countryIso3For, countryLabel, diseaseLabel, homeCountryIso3For } from "@/lib/client/profile";
import {
  AFFILIATION_MAX,
  EXPERIENCES,
  EXPORT_FORMATS,
  GOALS,
  RESULTS_PREFS,
  ROLES,
  type Experience,
  type ExportFormat,
  type Goal,
  type ResultsPref,
  type Role,
} from "@/lib/enums";
import { LANGUAGES, LANGUAGE_MAX, languageLabel, languageOption } from "@/lib/languages";
import type { DiseaseOption } from "@/lib/profile/options";
import type { ProfileFields } from "@/lib/profile/schema";

const INPUT = "w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 focus-visible:border-accent";
const PRIMARY = "rounded-full bg-accent px-5 py-2.5 font-semibold text-white hover:bg-accent-deep disabled:bg-line disabled:text-ink-faint";
const QUIET = "rounded-full px-5 py-2.5 font-medium text-ink-soft hover:bg-paper-2 hover:text-ink";
const PROBLEM = "mt-1 text-sm text-warn-ink";

export const FORMAT_LABELS: Record<ExportFormat, string> = { md: "Markdown", html: "HTML", docx: "Word", pdf: "PDF" };

type Field = "role" | "experience" | "goals" | "countryInterest" | "homeCountry";
const FIELDS: readonly Field[] = ["role", "experience", "goals", "countryInterest", "homeCountry"];

type Props = {
  initial: ProfileFields;
  /** The role the study category implies, when the profile has none yet. */
  prefillRole: Role | null;
  diseases: DiseaseOption[];
  /** True when the questionnaire was saved before: the participant came back to edit. */
  completed: boolean;
};

/** The questionnaire after consent (profile spec, section 3): role, experience, and goals required; the rest optional. */
export function ProfileSetup({ initial, prefillRole, diseases, completed }: Props) {
  const router = useRouter();
  const texts = useTexts();
  const t = texts.profile;
  // The lists suggest names that are kept and sent in English, whatever the page's language.
  const english = useEnglish();
  const problems: Record<Field, string> = { role: t.problems.role, experience: t.problems.experience, goals: t.problems.goals, countryInterest: t.problems.country, homeCountry: t.problems.country };
  const optional = <span className="font-normal text-ink-faint">{t.optional}</span>;
  const [role, setRole] = useState<Role | "">(initial.role ?? prefillRole ?? "");
  const [experience, setExperience] = useState<Experience | "">(initial.experience ?? "");
  const [goals, setGoals] = useState<Goal[]>(initial.goals);
  const [disease, setDisease] = useState(diseaseLabel(initial.diseaseInterest, diseases));
  const [country, setCountry] = useState(countryLabel(initial.countryInterest));
  const [decisions, setDecisions] = useState(initial.decisions ?? "");
  const [affiliation, setAffiliation] = useState(initial.affiliation ?? "");
  const [homeCountry, setHomeCountry] = useState(countryLabel(initial.homeCountry));
  const [language, setLanguage] = useState(languageLabel(initial.preferredLanguage));
  const [resultsPref, setResultsPref] = useState<ResultsPref>(initial.resultsPref);
  const [reportFormat, setReportFormat] = useState<ExportFormat>(initial.reportFormat);
  const [problem, setProblem] = useState<Field | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function toggleGoal(goal: Goal) {
    setGoals((list) => (list.includes(goal) ? list.filter((g) => g !== goal) : [...list, goal]));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const iso3 = countryIso3For(country);
    const homeIso3 = homeCountryIso3For(homeCountry);
    const missing: Field | null = !role ? "role" : !experience ? "experience" : goals.length === 0 ? "goals" : country.trim() && !iso3 ? "countryInterest" : homeCountry.trim() && !homeIso3 ? "homeCountry" : null;
    setProblem(missing);
    if (missing) return;
    setBusy(true);
    const body = { role, experience, goals, diseaseInterest: disease.trim() || null, countryInterest: iso3, decisions: decisions.trim() || null, affiliation: affiliation.trim() || null, homeCountry: homeIso3, preferredLanguage: language.trim() || null, resultsPref, reportFormat };
    const response = await fetch("/api/profile/setup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    setBusy(false);
    if (response?.status === 204) {
      router.replace("/chat");
      router.refresh();
      return;
    }
    if (response?.status === 400) {
      const detail = (await response.json().catch(() => null)) as { field?: string } | null;
      if (detail?.field && (FIELDS as readonly string[]).includes(detail.field)) {
        setProblem(detail.field as Field);
        return;
      }
    }
    setError(t.saveFailed);
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">{t.setup.heading}</h1>
        <p className="mt-2 text-sm text-ink-soft">{t.setup.intro}</p>
      </div>

      <div>
        <label htmlFor="role" className="text-sm font-medium">
          {t.fields.role}
        </label>
        <select id="role" required value={role} onChange={(e) => setRole(e.target.value as Role | "")} aria-invalid={problem === "role"} className={`${INPUT} mt-1`}>
          <option value="">{t.choose}</option>
          {ROLES.map((value) => (
            <option key={value} value={value}>
              {t.roles[value]}
            </option>
          ))}
        </select>
        {problem === "role" && <p className={PROBLEM}>{problems.role}</p>}
      </div>

      <fieldset aria-invalid={problem === "experience"}>
        <legend className="mb-1 text-sm font-medium">{t.fields.experience}</legend>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {EXPERIENCES.map((value) => (
            <label key={value} className="flex items-center gap-2">
              <input type="radio" name="experience" required value={value} checked={experience === value} onChange={() => setExperience(value)} className="accent-accent" />
              {t.experiences[value]}
            </label>
          ))}
        </div>
        {problem === "experience" && <p className={PROBLEM}>{problems.experience}</p>}
      </fieldset>

      <fieldset aria-invalid={problem === "goals"}>
        <legend className="mb-1 text-sm font-medium">{t.fields.goals}</legend>
        <div className="flex flex-col gap-2">
          {GOALS.map((value) => (
            <label key={value} className="flex items-center gap-2">
              <input type="checkbox" name="goals" value={value} checked={goals.includes(value)} onChange={() => toggleGoal(value)} className="accent-accent" />
              {t.goals[value]}
            </label>
          ))}
        </div>
        {problem === "goals" && <p className={PROBLEM}>{problems.goals}</p>}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="disease" className="text-sm font-medium">
            {t.fields.disease} {optional}
          </label>
          <input id="disease" list="disease-options" value={disease} onChange={(e) => setDisease(e.target.value)} maxLength={60} autoComplete="off" className={`${INPUT} mt-1`} />
          <datalist id="disease-options" {...english}>
            {diseases.map((option) => (
              <option key={option.key} value={option.name} />
            ))}
          </datalist>
        </div>
        <div>
          <label htmlFor="country" className="text-sm font-medium">
            {t.fields.country} {optional}
          </label>
          <input id="country" list="country-options" value={country} onChange={(e) => setCountry(e.target.value)} aria-invalid={problem === "countryInterest"} autoComplete="off" className={`${INPUT} mt-1`} />
          <datalist id="country-options" {...english}>
            {COUNTRY_OPTIONS.map((option) => (
              <option key={option.iso3} value={option.name} />
            ))}
          </datalist>
          {problem === "countryInterest" && <p className={PROBLEM}>{problems.countryInterest}</p>}
        </div>
      </div>

      <div>
        <label htmlFor="decisions" className="text-sm font-medium">
          {t.fields.decisions} {optional}
        </label>
        <input id="decisions" value={decisions} onChange={(e) => setDecisions(e.target.value)} maxLength={200} placeholder={t.decisionsExample} className={`${INPUT} mt-1`} />
      </div>

      <div>
        <label htmlFor="affiliation" className="text-sm font-medium">
          {t.fields.affiliation} {optional}
        </label>
        <input id="affiliation" value={affiliation} onChange={(e) => setAffiliation(e.target.value)} maxLength={AFFILIATION_MAX} autoComplete="organization" placeholder={t.affiliationExample} aria-describedby="affiliation-note" className={`${INPUT} mt-1`} />
        <p id="affiliation-note" className="mt-1 text-sm text-ink-faint">
          {t.affiliationNote}
        </p>
      </div>

      <div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="home-country" className="text-sm font-medium">
              {t.fields.homeCountry} {optional}
            </label>
            <input id="home-country" list="home-country-options" value={homeCountry} onChange={(e) => setHomeCountry(e.target.value)} aria-invalid={problem === "homeCountry"} autoComplete="off" aria-describedby="where-note" className={`${INPUT} mt-1`} />
            <datalist id="home-country-options" {...english}>
              {HOME_COUNTRY_OPTIONS.map((option) => (
                <option key={option.iso3} value={option.name} />
              ))}
            </datalist>
            {problem === "homeCountry" && <p className={PROBLEM}>{problems.homeCountry}</p>}
          </div>
          <div>
            <label htmlFor="language" className="text-sm font-medium">
              {t.fields.language} {optional}
            </label>
            <input id="language" list="language-options" value={language} onChange={(e) => setLanguage(e.target.value)} maxLength={LANGUAGE_MAX} autoComplete="off" aria-describedby="where-note" className={`${INPUT} mt-1`} />
            <datalist id="language-options" {...english}>
              {LANGUAGES.map((option) => (
                <option key={option.code} value={option.name} label={languageOption(option)} />
              ))}
            </datalist>
          </div>
        </div>
        <p id="where-note" className="mt-1 text-sm text-ink-faint">
          {t.whereNote}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="results" className="text-sm font-medium">
            {t.fields.resultsPref}
          </label>
          <select id="results" value={resultsPref} onChange={(e) => setResultsPref(e.target.value as ResultsPref)} className={`${INPUT} mt-1`}>
            {RESULTS_PREFS.map((value) => (
              <option key={value} value={value}>
                {t.resultsPrefs[value]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="format" className="text-sm font-medium">
            {t.fields.reportFormat}
          </label>
          <select id="format" value={reportFormat} onChange={(e) => setReportFormat(e.target.value as ExportFormat)} className={`${INPUT} mt-1`}>
            {EXPORT_FORMATS.map((value) => (
              <option key={value} value={value}>
                {FORMAT_LABELS[value]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy} className={PRIMARY}>
          {t.setup.save}
        </button>
        {completed && (
          <Link href="/chat" className={QUIET}>
            {texts.firstSteps.backToChat}
          </Link>
        )}
      </div>
      {error && (
        <p role="alert" className="rounded-r-lg border-l-[3px] border-warn bg-warn-wash px-3.5 py-2.5 text-sm text-warn-ink">
          {error}
        </p>
      )}
    </form>
  );
}
