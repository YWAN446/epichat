"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useEffectEvent, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useTexts } from "@/components/i18n/TextsContext";
import { useEnglish } from "@/components/i18n/useEnglish";
import { LanguageMenu } from "@/components/LanguageMenu";
import { dropAnswers, keepAnswers, restoreAnswers, type Answers } from "@/lib/client/keptAnswers";
import { countryIso3For, countryLabel, countryOptions, diseaseKeyFor, diseaseLabel, diseaseOptions, homeCountryIso3For, homeCountryOptions } from "@/lib/client/profile";
import { reloadLeaving } from "@/lib/client/staleTab";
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
import type { Catalogue } from "@/lib/i18n/catalogue/en";
import type { Locale } from "@/lib/i18n/locales";
import { LANGUAGES, LANGUAGE_MAX, languageLabel, languageOption } from "@/lib/languages";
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
  /** True when the questionnaire was saved before: the participant came back to edit. */
  completed: boolean;
  /** The account's opaque id (participant.user.id, never the email): answers kept across a reload come back to it only. */
  accountId: string;
};

/** The form's first values: what is saved, else the role the study category implies; a saved code by its name on the page. */
function startOf(t: Catalogue, initial: ProfileFields, prefillRole: Role | null): Answers {
  return {
    role: initial.role ?? prefillRole ?? "",
    experience: initial.experience ?? "",
    goals: initial.goals,
    disease: diseaseLabel(t, initial.diseaseInterest),
    country: countryLabel(t, initial.countryInterest),
    decisions: initial.decisions ?? "",
    affiliation: initial.affiliation ?? "",
    homeCountry: countryLabel(t, initial.homeCountry),
    language: languageLabel(initial.preferredLanguage),
    resultsPref: initial.resultsPref,
    reportFormat: initial.reportFormat,
  };
}

/** What the questionnaire tells its page's language menu: a save is on its way (the menu waits), and how its reload starts. */
type ForMenu = { saving: boolean; leave: () => void };
const MenuContext = createContext<((menu: ForMenu) => void) | null>(null);

/**
 * The questionnaire's page and its language menu, where more than one language is offered; it adds no markup of its own. The
 * menu waits while a save is on its way, and when it reloads the page the answers not yet saved are kept for the next one.
 */
export function QuestionnaireLanguages({ languages, children }: { languages: Locale[]; children: ReactNode }) {
  const [menu, setMenu] = useState<ForMenu>({ saving: false, leave: () => {} });
  return (
    <MenuContext value={setMenu}>
      {languages.length > 1 && (
        <div className="absolute top-4 right-4">
          <LanguageMenu offered={languages} disabled={menu.saving} onBeforeReload={menu.leave} />
        </div>
      )}
      {children}
    </MenuContext>
  );
}

/** The questionnaire after consent (profile spec, section 3): role, experience, and goals required; the rest optional. */
export function ProfileSetup({ initial, prefillRole, completed, accountId }: Props) {
  const router = useRouter();
  const texts = useTexts();
  const t = texts.profile;
  // The languages' list suggests names that are kept and sent in English, whatever the page's language.
  const english = useEnglish();
  const problems: Record<Field, string> = { role: t.problems.role, experience: t.problems.experience, goals: t.problems.goals, countryInterest: t.problems.country, homeCountry: t.problems.country };
  const optional = <span className="font-normal text-ink-faint">{t.optional}</span>;
  const [start] = useState(() => startOf(texts, initial, prefillRole));
  const [role, setRole] = useState<Role | "">(start.role);
  const [experience, setExperience] = useState<Experience | "">(start.experience);
  const [goals, setGoals] = useState<Goal[]>(start.goals);
  const [disease, setDisease] = useState(start.disease);
  const [country, setCountry] = useState(start.country);
  const [decisions, setDecisions] = useState(start.decisions);
  const [affiliation, setAffiliation] = useState(start.affiliation);
  const [homeCountry, setHomeCountry] = useState(start.homeCountry);
  const [language, setLanguage] = useState(start.language);
  const [resultsPref, setResultsPref] = useState<ResultsPref>(start.resultsPref);
  const [reportFormat, setReportFormat] = useState<ExportFormat>(start.reportFormat);
  const [problem, setProblem] = useState<Field | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // After mounting, so the server's markup matches: the answers a change of language kept (lib/client/keptAnswers.ts).
  useEffect(() => {
    restoreAnswers(texts, accountId, start, (kept) => {
      setRole(kept.role);
      setExperience(kept.experience);
      setGoals(kept.goals);
      setDisease(kept.disease);
      setCountry(kept.country);
      setDecisions(kept.decisions);
      setAffiliation(kept.affiliation);
      setHomeCountry(kept.homeCountry);
      setLanguage(kept.language);
      setResultsPref(kept.resultsPref);
      setReportFormat(kept.reportFormat);
    });
  }, [texts, accountId, start]);

  // The page's language menu: the answers are kept when the page goes for its reload, as the form holds them then.
  const tellMenu = useContext(MenuContext);
  const leaving = useRef<ReturnType<typeof reloadLeaving> | null>(null);
  const keepAtExit = useEffectEvent(() => keepAnswers(texts, accountId, { role, experience, goals, disease, country, decisions, affiliation, homeCountry, language, resultsPref, reportFormat }));
  useEffect(() => {
    const page = reloadLeaving(window, { keep: () => keepAtExit(), drop: () => dropAnswers(), stay: () => {} });
    leaving.current = page;
    return () => {
      page.stop();
      leaving.current = null;
    };
  }, []);
  useEffect(() => tellMenu?.({ saving: busy, leave: () => leaving.current?.start() }), [tellMenu, busy]);

  function toggleGoal(goal: Goal) {
    setGoals((list) => (list.includes(goal) ? list.filter((g) => g !== goal) : [...list, goal]));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const iso3 = countryIso3For(texts, country);
    const homeIso3 = homeCountryIso3For(texts, homeCountry);
    const missing: Field | null = !role ? "role" : !experience ? "experience" : goals.length === 0 ? "goals" : country.trim() && !iso3 ? "countryInterest" : homeCountry.trim() && !homeIso3 ? "homeCountry" : null;
    setProblem(missing);
    if (missing) return;
    setBusy(true);
    const body = { role, experience, goals, diseaseInterest: disease.trim() ? (diseaseKeyFor(texts, disease) ?? disease.trim()) : null, countryInterest: iso3, decisions: decisions.trim() || null, affiliation: affiliation.trim() || null, homeCountry: homeIso3, preferredLanguage: language.trim() || null, resultsPref, reportFormat };
    const response = await fetch("/api/profile/setup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    setBusy(false);
    if (response?.status === 204) {
      // saved: nothing is left to bring back, also when a reload the menu started is still on its way
      leaving.current?.stop();
      dropAnswers();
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
          <datalist id="disease-options">
            {diseaseOptions(texts).map((option) => (
              <option key={option.key} value={option.name} />
            ))}
          </datalist>
        </div>
        <div>
          <label htmlFor="country" className="text-sm font-medium">
            {t.fields.country} {optional}
          </label>
          <input id="country" list="country-options" value={country} onChange={(e) => setCountry(e.target.value)} aria-invalid={problem === "countryInterest"} autoComplete="off" className={`${INPUT} mt-1`} />
          <datalist id="country-options">
            {countryOptions(texts).map((option) => (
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
            <datalist id="home-country-options">
              {homeCountryOptions(texts).map((option) => (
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
