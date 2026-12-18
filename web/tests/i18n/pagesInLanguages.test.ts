import { readdirSync } from "node:fs";
import { createElement as h, type ReactNode } from "react";
import { beforeAll, describe, expect, it } from "vitest";
import { Markdown } from "@/components/Markdown";
import type { DisplayTurn } from "@/components/Turn";
import { EnTexts } from "@/components/i18n/EnTexts";
import { toolDetail } from "@/lib/client/toolLine";
import { UNITS_TITLE, US_STATES_TITLE } from "@/lib/data/adminUnits";
import { SHARED, catalogueFor } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";
import { HTML_LANG, LOCALES, LOCALE_NAMES, type Locale } from "@/lib/i18n/locales";
import { englishIn } from "@/lib/i18n/textLanguage";
import { languageOf, type ReportDocument } from "@/lib/report/document";
import { fmtValue } from "@/lib/sim/pyformat";
import type { CardPayload } from "@/lib/tools/types";
import { loadRecording } from "@/lib/tutorial/recording";
import { englishOf, englishShown, escaped, isCompact, renderIn, sameAsEnglish, shownTexts, textsWithLang, withoutKeptText } from "../helpers/i18n";
import { CONVERSATIONS, MEMORIES, SERVICE_OPTION, conversation, screens, stepScreens, stored } from "../helpers/screens";

// Every screen of tests/helpers/screens.ts in each language, read as a reader of that language reads it: what stays
// English (lang="en") and what a person or the assistant wrote (lang="") is taken out, and what is left must be the
// language's own. The conversations are made on a page in that language (stage 3), as a person there makes them: their
// warnings, a fit's notes, an option under a run that the page rebuilds (the last run of chat-every-step), the notices and
// the failures are written in it, and so are their reports, titled by the app (stage 4); those stored before some of their
// parts stay English's. What stays English is listed in KEPT, each with why, and nothing else may. The checks of each area
// (tests/i18n/frame.test.ts, dashboard.test.ts, tests/client/*Render.test.ts) cover the states a screen does not reach.

const OTHERS = ["es", "fr", "zh"] as const;
type Other = (typeof OTHERS)[number];

/**
 * The page /consent itself, which keeps its agreement English and marks it so (app/consent/page.tsx): these screens are that
 * page, so the checks below see its mark, and find the agreement if the page stops marking it.
 */
const AGREEMENT_PAGES = ["consent-page-first-steps", "consent-page-member", "consent-page-not-member", "consent-page-terms-changed"];
/** The agreement (the consent form) and the tutorial, rendered without their pages: they stay English in this stage. */
const CONSENT_FORMS = [
  "consent-form-no-terms-study-member", "consent-form-no-terms-study-not-member", "consent-form-terms-changed", "consent-form-terms-no-study-member",
  "consent-form-terms-no-study-not-member", "consent-form-terms-study-member", "consent-form-terms-study-not-member",
];
const TUTORIAL = "tutorial-first-step";
/**
 * The screens this file places as their pages place them (onItsPage): for them the mark is this file's own, so it proves
 * nothing about it. The consent page's own is seen in AGREEMENT_PAGES; the tutorial page's by tests/app/pages.test.ts
 * ("the tutorial stays English inside"), which fails if app/tutorial/page.tsx stops wrapping the workspace in it.
 */
const PLACED = [...CONSENT_FORMS, TUTORIAL];

/**
 * A screen as its page places it. The consent form is the agreement, which app/consent/page.tsx puts inside an element
 * marked English; the tutorial is English inside, in English's texts, as app/tutorial/page.tsx places it.
 */
function onItsPage(name: string, locale: Locale, node: ReactNode): ReactNode {
  if (CONSENT_FORMS.includes(name)) return h("div", englishIn(locale), node);
  if (name === TUTORIAL) return h(EnTexts, null, h("div", { ...englishIn(locale), className: "contents" }, node));
  return node;
}

/** The screens by name, and each rendered once per language, by language and name; and those of every step, which no English recording holds. */
let NAMES: string[] = [];
let STEP_SCREENS: string[] = [];
const PAGES = new Map<string, string>();
const page = (name: string, locale: Locale) => PAGES.get(`${locale} ${name}`)!;

// Every check below reads every screen; made once, before them, with a limit of its own: the conversations in four
// languages, the screens and some 260 renders take some 40 s on this machine's slower cores. A page the server renders is
// made in its request's language.
beforeAll(async () => {
  for (const locale of LOCALES) {
    const steps = await stepScreens(locale);
    const made = { ...(await screens(locale)), ...steps };
    NAMES = Object.keys(made);
    STEP_SCREENS = Object.keys(steps);
    for (const name of NAMES) PAGES.set(`${locale} ${name}`, renderIn(locale, onItsPage(name, locale, made[name])));
  }
  await gather();
}, 300_000);

/**
 * The test's data that the screens show inside their own sentences and labels, the same in every language: each with why.
 * It is taken out of every render before the checks below, wherever it stands whole. None is a part of a text of the
 * catalogue, which taking it out would hide (a test below): such a name is in NAMES_IN_TEXTS.
 */
const DATA: Record<string, string> = {
  "Measles in Nairobi": "a conversation's title, the person's or the assistant's words, in the label of its Delete button",
  "Influenza in a boarding school": "another conversation's title, in the label of its Delete button",
  "student@example.org": "the address the person signed in with",
  "team@example.org": "the team's address",
  [UNITS_TITLE]: "the population's source as the place data names itself: a title stays as it is (the controller's ruling)",
  [US_STATES_TITLE]: "the same, for a US state",
  "ISTAT, 2024": "the population's source as the conversation gives it",
  "UN WPP 2024 — KEN (2022)": "the recording's source of its demographic data, as the source is cited (demographics_source)",
  "Prem 2021": "a published contact matrix, named as cited (Prem 2021, Kenya)",
  "Hospital beds": "the hospital chart's level as the screens' data names it; a run names it from the catalogue (charts.reference.beds)",
  "Schools closed": "a shaded measure as the screens' data names it; a run names it from the catalogue (interventions.spans)",
  Covid19: "the disease's name as the screens' data gives it, for a disease the database does not name",
  Nairobi: "a place's name, as the conversation gives it",
  "Example City": "the same, an area the person describes",
  "Banadir and Lower Shabelle": "the same, an area larger than its country",
  Lombardy: "the same, another place",
  Georgia: "the same, a US state",
};
/**
 * Names the screens show as data that a text of the catalogue is also written with ("Measles, first dose (MCV1)"), so they
 * are not taken out of the renders: each is allowed where it stands, alone the same as in English, and as a word of Latin
 * letters on a Chinese page. Each with why.
 */
const NAMES_IN_TEXTS: Record<string, string> = {};
/**
 * Data that is also, whole, a text of the catalogue it means nothing of: each with why. Taking it out would hide that text only
 * where no screen shows it.
 */
const SAME_AS_A_NAME: Record<string, string> = {
  Georgia:
    "the US state of the test's data, whose English name is also the country's (names.countries.GEO): no screen names that country but the lists that suggest a country, in an option's value, which these checks read as what a form sends",
};
const LONGEST_FIRST = (texts: string[]) => [...texts].sort((a, b) => b.length - a.length);
/** The texts wherever each stands whole, never as a part of a longer word or number ("SEIR" in "SEIRS"): the longest first. */
const wholeWords = (texts: string[]) =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${LONGEST_FIRST(texts).map((text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![\\p{L}\\p{N}])`, "gu");
const withoutData = (html: string) => html.replace(wholeWords(Object.keys(DATA).map(escaped)), "");
/** A render without the countries' names `locale` writes as English does (Kenya in French), which are its own names, wherever they stand whole. */
const withoutOwnNames = (locale: Locale, html: string) => {
  const names = Object.entries(catalogueFor(locale).names.countries).filter(([iso3, name]) => name === en.names.countries[iso3]);
  return names.length > 0 ? html.replace(wholeWords(names.map(([, name]) => escaped(name))), "") : html;
};

/**
 * Words of Latin letters that the Chinese catalogue writes as every language does, besides the shared names (SHARED): each
 * with why. Any other word of three Latin letters or more on a Chinese page never reached the catalogue.
 */
const LATIN_NAMES: Record<string, string> = {
  SEIAR: "a model's name: the letters of its compartments",
  SIR: "the same",
  "COVID-19": "the disease of Starsim's library model, as Starsim names it (parameters.libraryModels)",
  CSV: "a kind of file, named so in every language (chat.attach)",
  Python: "the language of the downloaded script (dashboard.downloads.starsimCodeAbout)",
  "Emory University": "the university's own name, the same in every language (the controller's ruling)",
  MCV1: "WHO's name of the first dose of the measles vaccine, after its Chinese name (data.vaccines.mcv1)",
  MCV2: "the same, of the second dose",
  WPP: "the UN's World Population Prospects, by the abbreviation it is cited by (activity.tools, parameters.ageSources)",
  Data360: "the World Bank's database, by its own name (data.sources)",
  message: "a field's code name, before a held run's message in the Activity section's detail of the step (lib/client/toolLine.ts)",
};
/** A source's address inside a sentence (a literature warning's "来源：https://…"), as published. */
const ADDRESS = /https?:\/\/[\x21-\x7e]+/g;
const latinWords = (text: string) =>
  (text.replace(ADDRESS, " ").replace(wholeWords([...Object.keys(LATIN_NAMES), ...Object.keys(NAMES_IN_TEXTS), ...SHARED]), " ").match(/[\p{Script=Latin}\p{N}]+/gu) ?? []).filter((word) => (word.match(/\p{Script=Latin}/gu) ?? []).length >= 3);

/** Texts a screen shows alone that are the same in English, each with why: the avatar's letter, and as a language writes them. */
const SAMPLES: Record<Other, Record<string, string>> = {
  es: { S: "the avatar's letter, from the address", "4 s": "how long a run took: s is the symbol of the second in Spanish too (activity.seconds)" },
  fr: { S: "the avatar's letter, from the address" },
  zh: { S: "the avatar's letter, from the address" },
};

/** Every string of a value under a key that `pick` takes; an array's strings are under the array's key. */
function stringsUnder(value: unknown, pick: (key: string) => boolean, key = ""): string[] {
  if (typeof value === "string") return pick(key) ? [value] : [];
  if (Array.isArray(value)) return value.flatMap((item) => stringsUnder(item, pick, key));
  return value && typeof value === "object" ? Object.entries(value).flatMap(([name, item]) => stringsUnder(item, pick, name)) : [];
}

/**
 * What the screens are made of, for KEPT: what the tools returned, the reports written in English (`englishReport`: their
 * headings, their lines and the titles the app wrote; `givenTitles`: the titles the assistant gave them), and the words of the
 * person and of the assistant. Filled before the checks.
 */
const BEHIND = {
  sources: [] as string[], fields: new Set<string>(), details: new Set<string>(), repairs: new Set<string>(), service: new Set<string>(), options: new Set<string>(),
  englishReport: new Set<string>(), givenTitles: new Set<string>(), storedNotes: [] as string[], person: new Set<string>(), assistant: new Set<string>(),
};
/** The screens of what was stored in English: before this stage or from an English page, and the tutorial's recorded conversation. */
const STORED_SCREENS = /^(?:details-panel-stored|run-stored-\d+|chat-recorded-conversation|shared-conversation)$/;

async function gather(): Promise<void> {
  const recording = loadRecording()!;
  const english = await conversation();
  const payloadsOf = (turns: DisplayTurn[]) => turns.flatMap((turn) => turn.blocks.flatMap((block) => (block.kind === "tool_result" ? [block.payload] : [])));
  const turns: DisplayTurn[] = [...recording.turns, ...stored(english.turns)];
  const payloads: CardPayload[] = [];
  const reports: ReportDocument[] = [recording.report];
  for (const locale of LOCALES) {
    const made = await conversation(locale);
    turns.push(...made.turns, ...made.state, ...made.library);
    payloads.push(...made.steps.flatMap(({ outcome }) => (outcome.payload ? [outcome.payload] : [])));
    reports.push(made.report, made.libraryReport);
  }
  payloads.push(...payloadsOf(turns));
  const runs = payloads.flatMap((payload) => (payload.kind === "run" ? [payload] : []));
  // no empty citation: every text begins with one
  BEHIND.sources = stringsUnder(payloads, (key) => key === "citation" || key === "citations").filter((source) => source.trim() !== "");
  BEHIND.fields = new Set(runs.flatMap((run) => run.data_sources.map((source) => source.field)));
  BEHIND.details = new Set(payloads.map((payload) => toolDetail(payload).trim()));
  BEHIND.repairs = new Set(runs.flatMap((run) => run.repairs.flatMap((repair) => [repair.error, ...(repair.changes?.length ? [`→ ${repair.changes.map((change) => `${change.field}: ${fmtValue(change.from)} → ${fmtValue(change.to)}`).join("; ")}`] : [])])));
  BEHIND.service = new Set(stringsUnder(runs.map((run) => run.stats.diagram), (key) => key === "detail"));
  BEHIND.options = new Set(stringsUnder(runs.map((run) => run.diagnostics ?? []), (key) => key === "label"));
  // the reports written in English: the tutorial's recorded one and those of the conversation held on an English page (each
  // as a stored document and as its payload, which says no language); a report written on a page in another language is in it
  const englishReports = [...reports.filter((report) => languageOf(report) === "en"), ...payloads.filter((payload) => payload.kind === "report" && payload.language === undefined)];
  const given = new Set(turns.flatMap((turn) => turn.blocks.flatMap((block) => (block.kind === "tool_use" && block.name === "write_report" ? stringsUnder(block.input, (key) => key === "title") : []))));
  const titles = stringsUnder(englishReports, (key) => key === "title");
  BEHIND.givenTitles = new Set(titles.filter((title) => given.has(title)));
  BEHIND.englishReport = new Set([...stringsUnder(englishReports, (key) => key === "heading" || key === "subtitle"), ...titles.filter((title) => !given.has(title))]);
  const storedEnglish = [...english.steps.flatMap(({ outcome }) => (outcome.payload ? [outcome.payload] : [])), ...payloadsOf([...recording.turns, ...stored(english.turns)])];
  BEHIND.storedNotes = stringsUnder(storedEnglish, (key) => key === "warnings" || key.endsWith("_note"));
  BEHIND.person = new Set([...turns.map((turn) => turn.userText), ...CONVERSATIONS.map((item) => item.title), ...MEMORIES.map((memory) => memory.text)].map((words) => words.trim()));
  const assistant = [
    recording.title,
    ...turns.flatMap((turn) => turn.blocks.flatMap((block) => (["text", "suggestions", "recap", "web_search", "web_fetch"].includes(block.kind) ? stringsUnder(block, (key) => key !== "kind") : []))),
  ];
  // each whole, and each text of it as its Markdown shows it: a paragraph, an item, a word in bold
  BEHIND.assistant = new Set(assistant.flatMap((words) => [words, ...textsWithLang(renderIn("en", h(Markdown, { text: words }))).map(({ text }) => text)]).map((text) => text.trim()));
}

/** Whether a text is a source's, or begins one, or is one that a longer text begins with (a study's title before its year). */
const ofSources = (text: string) => BEHIND.sources.some((source) => text.startsWith(source) || (text.length >= 12 && source.startsWith(text)));
/** A source's address, shown as a link: one that a source holds. */
const ofAddresses = (text: string) => /^https?:\/\/\S+$/.test(text) && BEHIND.sources.some((source) => source.includes(text));

type Kept = {
  why: string;
  /** How it may be marked: as English (lang="en"), as someone's words (lang=""), as a language of its own; null for what no screen shows. */
  marked: ("en" | "" | "its own")[] | null;
  takes: ((text: string, screen: string) => boolean) | null;
};
/**
 * Every text that a page in another language shows in English, each with why: the list is closed. A text marked as in English
 * or as someone's words that no entry takes fails, and so does an entry that no page shows. What stays English and no screen
 * shows is listed too, with why it shows nowhere here. English that is not marked is found by the checks above.
 */
const KEPT: Kept[] = [
  { why: "The agreement of /consent: its consent text and its links to the terms and the privacy notice stay English; the page says so in its language.", marked: ["en"], takes: (_, screen) => [...AGREEMENT_PAGES, ...CONSENT_FORMS].includes(screen) },
  { why: "The tutorial: its steps and its practice conversation stay English until stage 5; the page says so in its language.", marked: ["en"], takes: (_, screen) => screen === TUTORIAL },
  { why: "Each language's name in the language menu, written in that language: English among them.", marked: ["en", "its own"], takes: (text) => Object.values(LOCALE_NAMES).includes(text) },
  {
    why: "The sources: a citation, the stored title and address of a data source, a study's title as published, and a run's data sources (each field by its code name, its value and its citation).",
    marked: ["en"],
    takes: (text) => ofSources(text) || ofAddresses(text) || BEHIND.fields.has(text) || BEHIND.sources.some((source) => text.startsWith("= ") && text.endsWith(` — ${source}`)),
  },
  { why: "The technical detail of a failure: CONFIG ERROR, FETCH ERROR or SIMULATION ERROR and what follows, as the tools and the simulation service write it; headed in the page's language.", marked: ["en"], takes: (text) => /^message: (?:CONFIG|FETCH|SIMULATION) ERROR: /.test(text) },
  {
    why: "A step's detail in the Activity section: the first fields of what the tool returned, by their code names (lib/client/toolLine.ts). The mark is known to be wrong in two places: a translated warning inside a configure step's detail is marked English with the rest of it, and a held run's line, marked as its note's language, leaves the code name before the note (\"message\", in LATIN_NAMES) unmarked. The fix, the detail in marked pieces, is not done.",
    marked: ["en"],
    takes: (text) => BEHIND.details.has(text),
  },
  { why: "A run's repairs: the simulation service's error, and the values that were changed.", marked: ["en"], takes: (text) => BEHIND.repairs.has(text) },
  { why: "The simulation service's own words on the arrows of a run's diagram: a rate or a duration, as Starsim's diagram writes it.", marked: ["en"], takes: (text) => BEHIND.service.has(text) },
  { why: "An option under a run whose label the app cannot rebuild, letter for letter, from its intervention: the service's English sentence, whole, which the button sends.", marked: ["en"], takes: (text) => BEHIND.options.has(text) },
  {
    why: "A report written in English, before stage 4 or on a page in English, and the tutorial's recorded report (stage 5): its headings, its line (\"EpiChat report · version 1 · …\") and a title the app wrote, as written, marked English (a stored report is not rewritten). Only on the screens of what was stored in English: a report written on a page in another language is in that language.",
    marked: ["en"],
    takes: (text, screen) => STORED_SCREENS.test(screen) && BEHIND.englishReport.has(text),
  },
  {
    why: "A note or a warning stored in English, before this stage or from a page in English, and those of the tutorial's recorded conversation: shown as stored, marked English (stored rows are not rewritten).",
    marked: ["en"],
    takes: (text, screen) => STORED_SCREENS.test(screen) && BEHIND.storedNotes.some((note) => text.includes(note)),
  },
  { why: "The person's words: their messages, the titles of their conversations and the memories (the test's data, in English), each whole.", marked: [""], takes: (text) => BEHIND.person.has(text) },
  {
    why: "The assistant's words: its replies, suggestions and recaps, what it searched for and the titles of the pages it read (the test's data, in English; the tutorial's recorded conversation too), each whole or a whole text of its Markdown.",
    marked: [""],
    takes: (text) => BEHIND.assistant.has(text),
  },
  {
    why: "The assistant's words in a report written in English: the title it gave the report (the test's data; the tutorial's recorded report too), marked English with the report it heads, on the screens of what was stored in English. A report's title is marked with the report's language, never as someone's words.",
    marked: ["en"],
    takes: (text, screen) => STORED_SCREENS.test(screen) && BEHIND.givenTitles.has(text),
  },
  // English, and no screen here shows it
  { why: "A run's warnings in a report: English until stage 4 (the stored run keeps its warnings in English; the page shows those of its payload).", marked: null, takes: null },
  {
    why: "The unit of an asymptomatic share in a literature warning (notes.literature.asymptomaticInUnit): the database's own English word (\"per 100 infections\") inside the translated sentence. No disease of today's database reaches it.",
    marked: null,
    takes: null,
  },
  { why: "The profile's list of languages: English, and the profile says so in the page's language (tests/app/profile.test.ts); a static render shows its choices as values, not as text.", marked: null, takes: null },
  { why: "The terms and the privacy notice (pages of the website), and /admin with the readers' page: English.", marked: null, takes: null },
  { why: "Names of people and products (EpiChat, Starsim, Google, Python, Emory University…): the same in every language, not marked (SHARED, LATIN_NAMES).", marked: null, takes: null },
];

const markOf = (lang: string): "en" | "" | "its own" => (lang === "en" ? "en" : lang === "" ? "" : "its own");
/** The texts of a page marked as in another language than the page's, or as someone's words: each with a letter, trimmed. */
const marked = (locale: Locale, name: string) =>
  textsWithLang(page(name, locale)).flatMap(({ text, lang }) => (lang !== null && lang !== HTML_LANG[locale] && /\p{L}/u.test(text) ? [{ text: text.trim(), lang }] : []));

/** The share of a screen's texts outside the elements marked as in another language: a third at least, but on the page /consent, which marks its agreement English. */
const FAIR_SHARE = 1 / 3;

describe("each screen in each language, as a reader of that language sees it", () => {
  it("renders every screen that has an English recording, and names each that stays English", () => {
    const recorded = readdirSync(new URL("../fixtures/english/", import.meta.url)).filter((file) => file.startsWith("screen-")).map((file) => file.slice("screen-".length, -".html".length));
    expect(NAMES.filter((name) => !STEP_SCREENS.includes(name)).sort()).toEqual(recorded.sort());
    expect([...AGREEMENT_PAGES, ...PLACED].filter((name) => !NAMES.includes(name))).toEqual([]);
    expect(NAMES.filter((name) => /^(consent|tutorial)-/.test(name) && ![...AGREEMENT_PAGES, ...PLACED].includes(name))).toEqual([]);
  });

  it.each(OTHERS)("in %s, each screen shows text, a fair share of it outside the parts marked as in another language; the page /consent marks its agreement English", (locale) => {
    for (const name of NAMES) {
      const html = page(name, locale);
      const all = shownTexts(html).length;
      expect(all, `${name} shows nothing`).toBeGreaterThan(0);
      if (PLACED.includes(name)) continue;
      const own = shownTexts(withoutKeptText(html)).length / all;
      if (AGREEMENT_PAGES.includes(name)) expect(own, `${name} marks its agreement English`).toBeLessThan(1);
      else expect(own, `${name}: ${Math.round(own * 100)}% of its texts in the page's language`).toBeGreaterThanOrEqual(FAIR_SHARE);
    }
  });

  it.each(LOCALES)("in %s, no screen shows undefined, NaN or [object", (locale) => {
    for (const name of NAMES) expect(page(name, locale), name).not.toMatch(/undefined|NaN|\[object/);
  });

  it.each(OTHERS)("in %s, no screen shows an English text of the catalogue, or the fixed words of one", (locale) => {
    const english = englishOf(locale, en);
    const found = NAMES.flatMap((name) => englishShown(withoutData(withoutKeptText(page(name, locale))), english).map((words) => `${name}: ${words}`));
    expect(found).toEqual([]);
  });

  it.each(OTHERS)("in %s, no screen shows a text in the very words of the English screen, but the shared names, the names and the test's data", (locale) => {
    const samples = { ...LATIN_NAMES, ...NAMES_IN_TEXTS, ...SAMPLES[locale] };
    const found = NAMES.flatMap((name) => sameAsEnglish(locale, withoutOwnNames(locale, withoutData(page(name, "en"))), withoutOwnNames(locale, withoutData(page(name, locale))), samples).filter((text) => !isCompact(text)).map((text) => `${name}: ${text}`));
    expect(found).toEqual([]);
  });

  it("in zh, no screen shows a word of three Latin letters or more but the names", () => {
    const found = NAMES.flatMap((name) => shownTexts(withoutData(withoutKeptText(page(name, "zh")))).flatMap((text) => latinWords(text).map((word) => `${name}: ${word} (in "${text}")`)));
    expect(found).toEqual([]);
  });

  it("takes out no datum that a text of the catalogue is written with, which taking it out would hide", () => {
    const data = wholeWords(Object.keys(DATA));
    for (const locale of OTHERS) expect(englishOf(locale, en).filter((text) => text.search(data) >= 0 && !Object.hasOwn(SAME_AS_A_NAME, text)), locale).toEqual([]);
    // and a name kept in the renders is one that a text of the catalogue is written with
    expect(Object.keys(NAMES_IN_TEXTS).filter((name) => !OTHERS.flatMap((locale) => englishOf(locale, en)).some((text) => text !== name && text.search(wholeWords([name])) >= 0))).toEqual([]);
  });

  it.each(OTHERS)("in %s, shows in English, or as someone's words, only what KEPT lists, each with why", (locale) => {
    const found = NAMES.flatMap((name) =>
      marked(locale, name)
        .filter(({ text, lang }) => !KEPT.some((kept) => kept.marked?.includes(markOf(lang!)) && kept.takes!(text, name)))
        .map(({ text, lang }) => `${name} [lang="${lang}"]: ${text}`),
    );
    expect([...new Set(found)]).toEqual([]);
  });

  it.each(LOCALES)("in %s, shows under the latest run an option the service labels as the page rebuilds it, in the page's language and not marked English", (locale) => {
    const html = PAGES.get(`${locale} chat-every-step`)!;
    const own = escaped(catalogueFor(locale).suggestions.options.campaign(90, 20, 50));
    const at = html.indexOf(`>${own}</button>`);
    expect(at).toBeGreaterThan(-1);
    expect(html.slice(html.lastIndexOf("<button", at), at)).not.toContain(" lang=");
    if (locale === "en") expect(own).toBe(escaped(SERVICE_OPTION));
    else expect(html).not.toContain(escaped(SERVICE_OPTION));
  });

  it("lists nothing in KEPT that no page shows, and the rest as shown nowhere", () => {
    const shown = KEPT.filter((kept) => kept.takes !== null).filter((kept) => !OTHERS.some((locale) => NAMES.some((name) => marked(locale, name).some(({ text, lang }) => kept.marked?.includes(markOf(lang!)) && kept.takes!(text, name)))));
    expect(shown.map((kept) => kept.why)).toEqual([]);
    expect(KEPT.filter((kept) => (kept.marked === null) !== (kept.takes === null)).map((kept) => kept.why)).toEqual([]);
  });

  it("lists no data and no name that no screen shows", () => {
    const shown = (locale: Locale) => NAMES.map((name) => page(name, locale)).join("\n");
    const english = shown("en");
    expect([...Object.keys(DATA), ...Object.keys(NAMES_IN_TEXTS)].filter((text) => !english.includes(escaped(text)))).toEqual([]);
    const chinese = shown("zh");
    expect(Object.keys(LATIN_NAMES).filter((text) => !chinese.includes(escaped(text)))).toEqual([]);
    for (const locale of OTHERS) {
      const html = shown(locale);
      expect(Object.keys(SAMPLES[locale]).filter((text) => !html.includes(`>${escaped(text)}<`)), locale).toEqual([]);
    }
  });
});
