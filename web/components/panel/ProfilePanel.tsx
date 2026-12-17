"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useTexts } from "@/components/i18n/TextsContext";
import { useEnglish, useWritten } from "@/components/i18n/useEnglish";
import { useHoldReload } from "@/components/useHoldReload";
import { ownProblem, type Problem } from "@/lib/client/problem";
import {
  addMemory,
  countryIso3For,
  countryLabel,
  countryOptions,
  diseaseKeyFor,
  diseaseLabel,
  diseaseOptions,
  forgetAll,
  homeCountryIso3For,
  homeCountryOptions,
  loadMemories,
  memoryAddedLine,
  patchProfile,
  removeMemory,
  updateMemory,
} from "@/lib/client/profile";
import {
  AFFILIATION_MAX,
  EXPERIENCES,
  EXPORT_FORMATS,
  GOALS,
  MEMORY_KINDS,
  RESULTS_PREFS,
  ROLES,
  type Experience,
  type ExportFormat,
  type Goal,
  type MemoryKind,
  type PanelSection,
  type ResultsPref,
  type Role,
} from "@/lib/enums";
import type { Memory } from "@/lib/profile/about";
import { LANGUAGES, LANGUAGE_MAX, languageLabel, languageOption } from "@/lib/languages";
import type { Catalogue } from "@/lib/i18n/catalogue/en";
import type { ProfileFields, ProfilePatchArgs } from "@/lib/profile/schema";
import { Section } from "./Section";

const FORMAT_LABELS: Record<ExportFormat, string> = { md: "Markdown", html: "HTML", docx: "Word", pdf: "PDF" };
const INPUT = "w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm focus-visible:border-accent";
const LABEL = "text-xs font-medium text-ink-soft";
const BUTTON = "rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-accent hover:border-accent hover:bg-accent-wash disabled:opacity-50";
const PRIMARY = "rounded-full bg-accent px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-accent-deep disabled:bg-line disabled:text-ink-faint";
const QUIET = "rounded-full px-2.5 py-1 text-xs font-medium text-ink-soft hover:bg-paper-2 hover:text-ink disabled:opacity-50";
const NOTE = "text-xs text-ink-faint";
const WARN = "text-xs text-warn-ink";

type Props = {
  profile: ProfileFields;
  /** Successful remember calls so far; the list is re-read when it grows. */
  memoryWrites: number;
  onProfileChange: (profile: ProfileFields) => void;
  onSectionOpen: (section: PanelSection) => void;
};

/** The right column's Profile tab (profile spec, section 11): the fields, the preferences, and the memory, every item editable in place. */
export function ProfilePanel({ profile, memoryWrites, onProfileChange, onSectionOpen }: Props) {
  const t = useTexts().profile.tab.sections;
  const [open, setOpen] = useState({ profile: true, preferences: false, memory: true });
  const toggle = (section: keyof typeof open) => (next: boolean) => {
    setOpen((state) => ({ ...state, [section]: next }));
    if (next) onSectionOpen("profile");
  };
  return (
    <div className="text-sm">
      <Section id="panel-profile-fields" title={t.profile} open={open.profile} onToggle={toggle("profile")}>
        <ProfileForm profile={profile} onProfileChange={onProfileChange} />
      </Section>
      <Section id="panel-preferences" title={t.preferences} open={open.preferences} onToggle={toggle("preferences")}>
        <Preferences profile={profile} onProfileChange={onProfileChange} />
      </Section>
      <Section id="panel-memory" title={t.memory} open={open.memory} onToggle={toggle("memory")}>
        <MemoryList enabled={profile.memoryEnabled} memoryWrites={memoryWrites} />
      </Section>
    </div>
  );
}

/** Why a save did not happen: EpiChat's own sentence in the page's language, or a route's message as it came, marked English. */
export function ProblemLine({ problem }: { problem: Problem }) {
  const english = useEnglish();
  return (
    <p role="alert" {...(problem.english ? english : {})} className={WARN}>
      {problem.text}
    </p>
  );
}

/* The profile fields. */

export type Draft = { role: Role | ""; experience: Experience | ""; goals: Goal[]; disease: string; country: string; decisions: string; affiliation: string; homeCountry: string; language: string };

/** The form's values for a saved profile: a saved code by its name on the page (`t`). */
export function draftOf(t: Catalogue, profile: ProfileFields): Draft {
  return {
    role: profile.role ?? "",
    experience: profile.experience ?? "",
    goals: profile.goals,
    disease: diseaseLabel(t, profile.diseaseInterest),
    country: countryLabel(t, profile.countryInterest),
    decisions: profile.decisions ?? "",
    affiliation: profile.affiliation ?? "",
    homeCountry: countryLabel(t, profile.homeCountry),
    language: languageLabel(profile.preferredLanguage),
  };
}

/**
 * The patch a draft implies against the saved profile; empty when nothing changed. A disease the list knows by its name on the
 * page (`t`) or in English is sent by its key, another as typed; the countries come as codes.
 */
export function patchOf(t: Catalogue, draft: Draft, profile: ProfileFields, iso3: string | null, homeIso3: string | null): ProfilePatchArgs {
  const patch: ProfilePatchArgs = {};
  if (draft.role && draft.role !== profile.role) patch.role = draft.role;
  if (draft.experience && draft.experience !== profile.experience) patch.experience = draft.experience;
  if (draft.goals.join(",") !== profile.goals.join(",")) patch.goals = draft.goals;
  const disease = draft.disease.trim();
  if (disease !== diseaseLabel(t, profile.diseaseInterest)) {
    const value = disease ? (diseaseKeyFor(t, disease) ?? disease) : null;
    if (value !== profile.diseaseInterest) patch.diseaseInterest = value;
  }
  if (iso3 !== profile.countryInterest) patch.countryInterest = iso3;
  if ((draft.decisions.trim() || null) !== profile.decisions) patch.decisions = draft.decisions.trim() || null;
  if ((draft.affiliation.trim() || null) !== profile.affiliation) patch.affiliation = draft.affiliation.trim() || null;
  if (homeIso3 !== profile.homeCountry) patch.homeCountry = homeIso3;
  if (draft.language.trim() !== languageLabel(profile.preferredLanguage)) patch.preferredLanguage = draft.language.trim() || null;
  return patch;
}

/** The form holds what a reload would lose: a change a save would keep, a country the save does not know yet, or a save on its way. */
export function unsavedForm(t: Catalogue, draft: Draft, profile: ProfileFields, saving: boolean): boolean {
  if (saving) return true;
  const iso3 = countryIso3For(t, draft.country);
  const homeIso3 = homeCountryIso3For(t, draft.homeCountry);
  if ((draft.country.trim() && !iso3) || (draft.homeCountry.trim() && !homeIso3)) return true;
  return Object.keys(patchOf(t, draft, profile, iso3, homeIso3)).length > 0;
}

function ProfileForm({ profile, onProfileChange }: { profile: ProfileFields; onProfileChange: (profile: ProfileFields) => void }) {
  const texts = useTexts();
  const t = texts.profile;
  // The languages' list suggests names that are kept and sent in English, whatever the page's language.
  const english = useEnglish();
  const [draft, setDraft] = useState<Draft>(() => draftOf(texts, profile));
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const timer = useRef<number | null>(null);
  useHoldReload(unsavedForm(texts, draft, profile, busy));
  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((state) => ({ ...state, [key]: value }));
  const toggleGoal = (goal: Goal) => set("goals", draft.goals.includes(goal) ? draft.goals.filter((g) => g !== goal) : [...draft.goals, goal]);

  function flash() {
    setSaved(true);
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setSaved(false), 3000);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    const iso3 = countryIso3For(texts, draft.country);
    if (draft.goals.length === 0) {
      setProblem(ownProblem(t.problems.goals));
      return;
    }
    if (draft.country.trim() && !iso3) {
      setProblem(ownProblem(t.problems.country));
      return;
    }
    const homeIso3 = homeCountryIso3For(texts, draft.homeCountry);
    if (draft.homeCountry.trim() && !homeIso3) {
      setProblem(ownProblem(t.problems.homeCountry));
      return;
    }
    const patch = patchOf(texts, draft, profile, iso3, homeIso3);
    if (Object.keys(patch).length === 0) {
      flash();
      return;
    }
    setBusy(true);
    const result = await patchProfile(texts, patch);
    setBusy(false);
    if (!result.ok) {
      setProblem(result.problem);
      return;
    }
    onProfileChange(result.profile);
    setDraft(draftOf(texts, result.profile));
    flash();
  }

  function cancel() {
    setDraft(draftOf(texts, profile));
    setProblem(null);
  }

  return (
    <form onSubmit={save} noValidate className="space-y-3">
      <label className="block">
        <span className={LABEL}>{t.fields.role}</span>
        <select value={draft.role} onChange={(e) => set("role", e.target.value as Role | "")} className={`${INPUT} mt-1`}>
          {ROLES.map((value) => (
            <option key={value} value={value}>
              {t.roles[value]}
            </option>
          ))}
        </select>
      </label>
      <fieldset>
        <legend className={LABEL}>{t.fields.experience}</legend>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
          {EXPERIENCES.map((value) => (
            <label key={value} className="flex items-center gap-1.5">
              <input type="radio" name="panel-experience" value={value} checked={draft.experience === value} onChange={() => set("experience", value)} className="accent-accent" />
              {t.experiences[value]}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className={LABEL}>{t.fields.goals}</legend>
        <div className="mt-1 flex flex-col gap-1">
          {GOALS.map((value) => (
            <label key={value} className="flex items-center gap-1.5">
              <input type="checkbox" checked={draft.goals.includes(value)} onChange={() => toggleGoal(value)} className="accent-accent" />
              {t.goals[value]}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block">
        <span className={LABEL}>{t.fields.disease}</span>
        <input list="panel-disease-options" value={draft.disease} onChange={(e) => set("disease", e.target.value)} maxLength={60} autoComplete="off" className={`${INPUT} mt-1`} />
        <datalist id="panel-disease-options">
          {diseaseOptions(texts).map((option) => (
            <option key={option.key} value={option.name} />
          ))}
        </datalist>
      </label>
      <label className="block">
        <span className={LABEL}>{t.fields.country}</span>
        <input list="panel-country-options" value={draft.country} onChange={(e) => set("country", e.target.value)} autoComplete="off" className={`${INPUT} mt-1`} />
        <datalist id="panel-country-options">
          {countryOptions(texts).map((option) => (
            <option key={option.iso3} value={option.name} />
          ))}
        </datalist>
      </label>
      <label className="block">
        <span className={LABEL}>{t.fields.decisions}</span>
        <input value={draft.decisions} onChange={(e) => set("decisions", e.target.value)} maxLength={200} className={`${INPUT} mt-1`} />
      </label>
      <div>
        <label className="block">
          <span className={LABEL}>{t.fields.affiliation}</span>
          <input value={draft.affiliation} onChange={(e) => set("affiliation", e.target.value)} maxLength={AFFILIATION_MAX} autoComplete="organization" aria-describedby="panel-affiliation-note" className={`${INPUT} mt-1`} />
        </label>
        <p id="panel-affiliation-note" className="mt-1 text-xs text-ink-faint">
          {t.affiliationNote}
        </p>
      </div>
      <div>
        <label className="block">
          <span className={LABEL}>{t.fields.homeCountry}</span>
          <input list="panel-home-country-options" value={draft.homeCountry} onChange={(e) => set("homeCountry", e.target.value)} autoComplete="off" aria-describedby="panel-where-note" className={`${INPUT} mt-1`} />
        </label>
        <datalist id="panel-home-country-options">
          {homeCountryOptions(texts).map((option) => (
            <option key={option.iso3} value={option.name} />
          ))}
        </datalist>
        <label className="mt-3 block">
          <span className={LABEL}>{t.fields.language}</span>
          <input list="panel-language-options" value={draft.language} onChange={(e) => set("language", e.target.value)} maxLength={LANGUAGE_MAX} autoComplete="off" aria-describedby="panel-where-note" className={`${INPUT} mt-1`} />
          <datalist id="panel-language-options" {...english}>
            {LANGUAGES.map((option) => (
              <option key={option.code} value={option.name} label={languageOption(option)} />
            ))}
          </datalist>
        </label>
        <p id="panel-where-note" className="mt-1 text-xs text-ink-faint">
          {t.whereNote}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={busy} className={PRIMARY}>
          {t.tab.save}
        </button>
        <button type="button" disabled={busy} onClick={cancel} className={QUIET}>
          {t.tab.cancel}
        </button>
        {saved && (
          <span role="status" className={NOTE}>
            {t.tab.saved}
          </span>
        )}
      </div>
      {problem && <ProblemLine problem={problem} />}
      <p className={NOTE}>{t.tab.nextConversation}</p>
    </form>
  );
}

/* The preferences: each change saves at once. */

export function Preferences({ profile, onProfileChange }: { profile: ProfileFields; onProfileChange: (profile: ProfileFields) => void }) {
  const texts = useTexts();
  const t = texts.profile;
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  useHoldReload(busy);

  async function change(patch: ProfilePatchArgs) {
    setBusy(true);
    setProblem(null);
    const result = await patchProfile(texts, patch);
    setBusy(false);
    if (!result.ok) {
      setProblem(result.problem);
      return;
    }
    onProfileChange(result.profile);
  }

  return (
    <div className="space-y-3">
      <label className="block">
        <span className={LABEL}>{t.fields.resultsPref}</span>
        <select value={profile.resultsPref} disabled={busy} onChange={(e) => void change({ resultsPref: e.target.value as ResultsPref })} className={`${INPUT} mt-1`}>
          {RESULTS_PREFS.map((value) => (
            <option key={value} value={value}>
              {t.resultsPrefs[value]}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className={LABEL}>{t.fields.reportFormat}</span>
        <select value={profile.reportFormat} disabled={busy} onChange={(e) => void change({ reportFormat: e.target.value as ExportFormat })} className={`${INPUT} mt-1`}>
          {EXPORT_FORMATS.map((value) => (
            <option key={value} value={value}>
              {FORMAT_LABELS[value]}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-2">
        <input type="checkbox" role="switch" aria-checked={profile.memoryEnabled} checked={profile.memoryEnabled} disabled={busy} onChange={(e) => void change({ memoryEnabled: e.target.checked })} className="accent-accent" />
        <span>{t.tab.remember}</span>
      </label>
      {problem && <ProblemLine problem={problem} />}
      <p className={NOTE}>{t.tab.nextConversation}</p>
    </div>
  );
}

/* The memory list. */

type ListState = { status: "loading" } | { status: "failed" } | { status: "ready"; items: Memory[] };
type Outcome = { ok: true } | { ok: false; problem: Problem };
type Patch = { kind?: MemoryKind; text?: string };

function MemoryList({ enabled, memoryWrites }: { enabled: boolean; memoryWrites: number }) {
  const texts = useTexts();
  const [state, setState] = useState<ListState>({ status: "loading" });
  const [problem, setProblem] = useState<Problem | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  useHoldReload(busy);
  const generation = useRef(0);

  // The list is re-read after every edit and whenever a turn's remember call lands; a stale answer is dropped.
  const reload = useCallback(async () => {
    const mine = ++generation.current;
    const result = await loadMemories();
    if (mine !== generation.current) return;
    setState(result.ok ? { status: "ready", items: result.memories } : { status: "failed" });
  }, []);
  useEffect(() => {
    void reload();
  }, [reload, memoryWrites]);

  async function act(task: () => Promise<Outcome>): Promise<boolean> {
    setBusy(true);
    setProblem(null);
    const result = await task();
    setBusy(false);
    if (!result.ok) {
      setProblem(result.problem);
      return false;
    }
    await reload();
    return true;
  }

  return (
    <MemoryListView
      enabled={enabled}
      state={state}
      problem={problem}
      confirming={confirming}
      busy={busy}
      onRetry={() => void reload()}
      onSave={(memory, patch) => act(() => updateMemory(texts, memory.id, patch))}
      onRemove={(memory) => void act(() => removeMemory(texts, memory.id))}
      onAdd={(kind, text) => act(() => addMemory(texts, kind, text))}
      onConfirm={setConfirming}
      onForget={() => {
        setConfirming(false);
        void act(() => forgetAll(texts));
      }}
    />
  );
}

type ListViewProps = {
  enabled: boolean;
  state: ListState;
  problem: Problem | null;
  /** "Forget everything" was pressed: the question and its two answers show in its place. */
  confirming: boolean;
  busy: boolean;
  onRetry: () => void;
  onSave: (memory: Memory, patch: Patch) => Promise<boolean>;
  onRemove: (memory: Memory) => void;
  onAdd: (kind: MemoryKind, text: string) => Promise<boolean>;
  onConfirm: (confirming: boolean) => void;
  onForget: () => void;
};

/** The memory list as it shows, apart from its requests: every state a static render can reach. */
export function MemoryListView({ enabled, state, problem, confirming, busy, onRetry, onSave, onRemove, onAdd, onConfirm, onForget }: ListViewProps) {
  const t = useTexts().profile.memory;
  const items = state.status === "ready" ? state.items : [];
  return (
    <div className="space-y-3">
      {!enabled && <p className={NOTE}>{t.off}</p>}
      {state.status === "loading" && <p className={NOTE}>{t.loading}</p>}
      {state.status === "failed" && (
        <p className={WARN}>
          {t.failed}{" "}
          <button type="button" onClick={onRetry} className={BUTTON}>
            {t.retry}
          </button>
        </p>
      )}
      {state.status === "ready" && items.length === 0 && <p className={NOTE}>{t.empty}</p>}
      {items.length > 0 && (
        <ul className="space-y-2">
          {items.map((memory) => (
            <MemoryItem key={memory.id} memory={memory} busy={busy} onSave={(patch) => onSave(memory, patch)} onRemove={() => onRemove(memory)} />
          ))}
        </ul>
      )}
      <AddRow busy={busy} onAdd={onAdd} />
      {items.length > 0 &&
        (confirming ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs">{t.forgetAll(items.length)}</span>
            <button type="button" disabled={busy} onClick={onForget} className={PRIMARY}>
              {t.forget}
            </button>
            <button type="button" disabled={busy} onClick={() => onConfirm(false)} className={QUIET}>
              {t.keep}
            </button>
          </div>
        ) : (
          <button type="button" disabled={busy} onClick={() => onConfirm(true)} className={QUIET}>
            {t.forgetEverything}
          </button>
        ))}
      {problem && <ProblemLine problem={problem} />}
    </div>
  );
}

type ItemProps = { memory: Memory; busy: boolean; onSave: (patch: Patch) => Promise<boolean>; onRemove: () => void };

export function MemoryItem({ memory, busy, onSave, onRemove }: ItemProps) {
  const texts = useTexts();
  const t = texts.profile;
  // The memory is the person's or the assistant's own words, in whatever language they wrote.
  const written = useWritten();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(memory.text);
  const [kind, setKind] = useState<MemoryKind>(memory.kind);
  useHoldReload(editing);

  function startEditing() {
    setText(memory.text);
    setKind(memory.kind);
    setEditing(true);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    const patch: Patch = {};
    if (text.trim() !== memory.text) patch.text = text.trim();
    if (kind !== memory.kind) patch.kind = kind;
    if (Object.keys(patch).length === 0 || (await onSave(patch))) setEditing(false);
  }

  return (
    <li className="rounded-lg border border-line bg-surface px-3 py-2">
      {editing ? (
        <form onSubmit={save} className="space-y-2">
          <select value={kind} onChange={(e) => setKind(e.target.value as MemoryKind)} className={INPUT}>
            {MEMORY_KINDS.map((value) => (
              <option key={value} value={value}>
                {t.memoryKinds[value]}
              </option>
            ))}
          </select>
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} className={INPUT} />
          <div className="flex gap-2">
            <button type="submit" disabled={busy || text.trim().length < 3} className={PRIMARY}>
              {t.tab.save}
            </button>
            <button type="button" disabled={busy} onClick={() => setEditing(false)} className={QUIET}>
              {t.tab.cancel}
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="flex items-start gap-2">
            <span className="shrink-0 rounded-full bg-paper-2 px-2 text-[11px] font-medium text-ink-soft">{t.memoryKinds[memory.kind]}</span>
            <p {...written} className="flex-1">
              {memory.text}
            </p>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <span className={NOTE}>{memoryAddedLine(texts, memory)}</span>
            <button type="button" disabled={busy} onClick={startEditing} className={QUIET}>
              {t.memory.edit}
            </button>
            <button type="button" disabled={busy} onClick={onRemove} className={QUIET}>
              {t.memory.delete}
            </button>
          </div>
        </>
      )}
    </li>
  );
}

function AddRow({ busy, onAdd }: { busy: boolean; onAdd: (kind: MemoryKind, text: string) => Promise<boolean> }) {
  const t = useTexts().profile;
  const [kind, setKind] = useState<MemoryKind>("preference");
  const [text, setText] = useState("");
  useHoldReload(text.trim() !== "");

  async function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = text.trim();
    if (trimmed.length < 3) return;
    if (await onAdd(kind, trimmed)) setText("");
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
      <select aria-label={t.memory.kind} value={kind} onChange={(e) => setKind(e.target.value as MemoryKind)} className={`${INPUT} w-auto`}>
        {MEMORY_KINDS.map((value) => (
          <option key={value} value={value}>
            {t.memoryKinds[value]}
          </option>
        ))}
      </select>
      <input aria-label={t.memory.newMemory} placeholder={t.memory.newMemory} value={text} onChange={(e) => setText(e.target.value)} maxLength={200} className={`${INPUT} min-w-40 flex-1`} />
      <button type="submit" disabled={busy || text.trim().length < 3} className={BUTTON}>
        {t.memory.add}
      </button>
    </form>
  );
}
