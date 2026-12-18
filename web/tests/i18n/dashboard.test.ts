import { createElement as h, type ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { ActivityLine, ActivitySteps } from "@/components/ActivityLine";
import { ReportLine } from "@/components/ReportLine";
import { OwnRunsProvider, RunCodeView } from "@/components/RunCode";
import { SharedConversation } from "@/components/SharedConversation";
import { ToolLine } from "@/components/ToolLine";
import { Turn } from "@/components/Turn";
import { TurnBlocks } from "@/components/TurnBlocks";
import { ActivitySection } from "@/components/panel/ActivitySection";
import { DetailsPanel, type DetailsSection } from "@/components/panel/DetailsPanel";
import { PanelTabs } from "@/components/panel/PanelTabs";
import { DownloadProblem, ReportDownloads, ReportSection } from "@/components/panel/ReportSection";
import { Section } from "@/components/panel/Section";
import { ShowAll, ShowAllButton } from "@/components/panel/ShowAll";
import type { Block } from "@/lib/chat/events";
import { deriveArtifacts, emptyArtifacts } from "@/lib/client/artifacts";
import { ownProblem } from "@/lib/client/problem";
import { toolLine } from "@/lib/client/toolLine";
import { statusText } from "@/lib/client/turn";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";
import { longDate } from "@/lib/i18n/dates";
import { HTML_LANG, LOCALES, type Locale } from "@/lib/i18n/locales";
import type { ReportDocument, ReportPayload, SectionId } from "@/lib/report/document";
import type { CardPayload } from "@/lib/tools/types";
import { loadRecording } from "@/lib/tutorial/recording";
import { englishOf, englishShown, escaped, isCompact, renderIn, sameAsEnglish, withoutKeptText } from "../helpers/i18n";

const OTHERS = ["es", "fr", "zh"] as const;
/** A notice as turns stored before notices had codes, or a language, hold it: in English. */
const STOPPED_NOTICE = en.problems.notices.stopped;
const NOTHING = () => {};
const SECTIONS: DetailsSection[] = ["scenario", "data", "parameters", "runs", "report", "activity"];
const ALL_OPEN: Record<DetailsSection, boolean> = { scenario: true, data: true, parameters: true, runs: true, report: true, activity: true };

const result = (name: string, payload: CardPayload, ok = true): Block => ({ kind: "tool_result", id: `tu-${name}`, name, ok, payload });
const REPORT: ReportPayload = {
  kind: "report", report_id: "rep-1", version: 2, title: "Measles in Nairobi", words: 1500,
  sections: (Object.keys(en.report.sections) as SectionId[]).map((id) => ({ id, heading: en.report.sections[id] })),
};
/** A report written on a page in `written`, as write_report stores it there (its language only when not English), counted in characters when said. */
const reportIn = (written: Locale, unit?: "characters"): ReportPayload => {
  const t = catalogueFor(written);
  return {
    kind: "report", report_id: "rep-1", version: 2, title: t.report.title.in(t.names.diseases.measles, "Nairobi"), words: 1500,
    sections: (Object.keys(en.report.sections) as SectionId[]).map((id) => ({ id, heading: t.report.sections[id] })),
    ...(unit ? { unit } : {}), ...(written === "en" ? {} : { language: written }),
  };
};
/** The mark of a text stored in `written` on a page in `locale`: none on a page of its own language. */
const markOf = (locale: Locale, written: Locale) => (written === locale ? "" : ` lang="${HTML_LANG[written]}"`);
const QUERY = "measles cases Kenya 2026";
const PAGE = { url: "https://www.who.int/news-room/fact-sheets/detail/measles", title: "Measles fact sheet" };
/** Every kind of step a reply takes: each tool known and one that is not, a success and a failure, the web steps, a run held back. */
const STEPS: Block[] = [
  result("lookup_disease", { kind: "disease", canonical_name: "measles", display_name: "Measles", parameters: {} }),
  result("configure_simulation", { kind: "config", applied: { disease: "measles" }, approx_r0: 12, warnings: [], new_scenario: true, config: { disease: "measles", disease_type: "sir", country: "KEN", n_agents: 10000, sim_dur_years: 1, dur_inf: 8, dur_exp: null, interventions: [] } }),
  { kind: "web_search", query: QUERY },
  { kind: "web_fetch", ...PAGE },
  result("fetch_demographics", { kind: "data", source: "un_wpp", iso3: "KEN", applied: { birth_rate: 28.1 }, citations: ["UN WPP 2024"], duration_ms: 310 } as CardPayload),
  result("fetch_health_system", { kind: "data", source: "wb_data360", iso3: "KEN", applied: {}, citations: [] }),
  result("fetch_vaccination_coverage", { kind: "tool_error", message: "UNICEF timed out" }, false),
  result("describe_parameters", { kind: "parameters", model: "sir", disease: "measles", count: 31 }),
  result("run_simulation", { kind: "tool_error", message: "Not run yet" }),
  result("run_simulation", { kind: "tool_error", message: "boom" }, false),
  result("write_report", REPORT),
  result("remember", { kind: "memory", memory_id: "m1", memory_kind: "preference", text: "Prefers tables", replaced: false }),
  result("something_new", { kind: "tool_error", message: "x" }),
  result("something_new", { kind: "tool_error", message: "x" }, false),
];
const TURNS = [{ id: "t-1", blocks: STEPS }];
const steps = STEPS.filter((block) => block.kind === "tool_result" || block.kind === "web_search" || block.kind === "web_fetch");

const details = (artifacts = deriveArtifacts(TURNS)) =>
  h(OwnRunsProvider, { value: true }, h(DetailsPanel, {
    artifacts, onSectionOpen: NOTHING, onChartView: NOTHING, onReferencesOpen: NOTHING, onUseReference: NOTHING, busy: false, onExport: NOTHING, preferredFormat: "pdf",
    practice: { open: ALL_OPEN, onToggle: NOTHING, report: h(ReportSection, { report: artifacts.report, onExport: NOTHING, preferredFormat: "pdf" }) },
  }));

const TAKEN = "2026-10-09T12:00:00.000Z";
const RECORDING = loadRecording()!;
/** A shared conversation: its turns beside the Dashboard's sections, with no report and with one (the tutorial's, for its title and its line). */
const shared = (turns: { id: string; userText: string; blocks: Block[]; notice: string | null }[], report: ReportDocument | null) =>
  h(SharedConversation, { snapshot: { version: 1, title: "Measles in Nairobi", takenAt: TAKEN, turns, report }, token: "AbCdEfGhIjKlMnOpQrStUv", takenAt: TAKEN });

/**
 * The Dashboard's frame and the steps of a reply in every state, with the inner parts that only a press reaches; the shared
 * page of the tutorial's recording is a screen of its own (tests/i18n/pagesInLanguages.test.ts).
 */
function dashboard(locale: Locale): [string, ReactNode][] {
  const t = catalogueFor(locale);
  return [
    ["tabs, This conversation", h(PanelTabs, { tab: "details", onTab: NOTHING, details: "DETAILS", profile: "PROFILE" })],
    ["tabs, Profile", h(PanelTabs, { tab: "profile", onTab: NOTHING, details: "DETAILS", profile: "PROFILE" })],
    ["the tab This conversation, every section open, nothing yet", details(emptyArtifacts())],
    ["the tab This conversation, every section open, every kind of step", details()],
    ["a section, closed, with a count", h(Section, { id: "panel-x", title: t.dashboard.sections.runs, open: false, count: 3, onToggle: NOTHING, children: "BODY" })],
    ["the rest of a list, closed", h(ShowAll, { label: "Show all (12)", about: "ABOUT", children: "ROWS" })],
    ["the rest of a list, open", h(ShowAllButton, { open: true, controls: "rest", label: "Show all (12)", about: "ABOUT", onPress: NOTHING })],
    ["the report section, empty", h(ReportSection, { report: null, onExport: NOTHING })],
    ["the report section", h(ReportSection, { report: REPORT, onExport: NOTHING, preferredFormat: "docx" })],
    ["the report section, a report written on this page, counted in characters", h(ReportSection, { report: reportIn(locale, "characters"), onExport: NOTHING })],
    ["the report's downloads", h(ReportDownloads, { reportId: "rep-1", onExport: NOTHING })],
    ["a download that failed, EpiChat's reason", h(DownloadProblem, { problem: ownProblem(t.dashboard.downloads.failed) })],
    ["a download that failed, the server's reason", h(DownloadProblem, { problem: ownProblem(t.problems.routes.exportsUnavailable) })],
    ["the report line", h(ReportLine, { payload: REPORT })],
    ["the report line in practice", h(ReportLine, { payload: REPORT, practice: true })],
    ["the report line, a report written on this page", h(ReportLine, { payload: reportIn(locale) })],
    ["a run's Starsim code", h(RunCodeView, { busy: false, problem: null, onDownload: NOTHING })],
    ["a run's Starsim code, fetching", h(RunCodeView, { busy: true, problem: null, onDownload: NOTHING })],
    ["a run's Starsim code, failed", h(RunCodeView, { busy: false, problem: ownProblem(t.dashboard.downloads.failed), onDownload: NOTHING })],
    ["the steps of a reply, summed up", h(ActivityLine, { blocks: STEPS, status: null })],
    ["the steps of a reply, thinking", h(ActivityLine, { blocks: [], status: statusText(t, "thinking") })],
    ...[...Object.keys(en.activity.status.tools), "something_new"].map((tool): [string, ReactNode] => [`the steps of a reply, ${tool} running`, h(ActivityLine, { blocks: STEPS.slice(0, 2), status: statusText(t, { tool }) })]),
    ["the steps of a reply, opened", h(ActivitySteps, { steps })],
    ["a tool line with no payload", h(ToolLine, { name: "run_simulation", payload: undefined, ok: true })],
    ["the Activity section, empty", h(ActivitySection, { items: [] })],
    ["a reply while it runs", h(Turn, { turn: { id: "live", userText: "Measles in Nairobi, please", blocks: STEPS.slice(0, 2), notice: null }, status: statusText(t, { tool: "run_simulation" }) })],
    ["a reply that was stopped", h(Turn, { turn: { id: "t-2", userText: "Measles in Nairobi, please", blocks: [result("write_report", REPORT)], notice: STOPPED_NOTICE }, status: null })],
    ["a shared conversation, every kind of step, no report", shared([{ id: "t-1", userText: "Measles in Nairobi, please", blocks: STEPS, notice: null }], null)],
    ["a shared conversation with its report", shared([{ id: "t-1", userText: "Measles in Nairobi, please", blocks: STEPS, notice: en.problems.cutOff }], RECORDING.report)],
  ];
}

const AREAS = { dashboard: en.dashboard, activity: en.activity, header: en.header, parameters: en.parameters, quantities: en.quantities, data: en.data, charts: en.charts, results: en.results, share: { page: en.share.page } };
/** The test's own data, the same on every page: each with why. */
const SAMPLES: Record<string, string> = {
  SIR: "the model's name in the Scenario section: the letters of its compartments, the same in every language",
  something_new: "a tool the catalogue has no word for is named by its own name: after the wrench, and alone in the line that sums up the steps",
  "Show all (12)": "the label of the rest of a list, given by the section that has the list (Data and Parameters, translated in Tasks 7 and 8)",
  ABOUT: "what the list is of, for a screen reader, a stand-in: given by the same section",
  DETAILS: "the tab This conversation's place, a stand-in",
  PROFILE: "the Profile tab's place, a stand-in",
  BODY: "a section's place, a stand-in",
  ROWS: "the rest of a list, a stand-in",
};
const plain = (html: string) => html.replaceAll("<!-- -->", "");

describe("the Dashboard's frame and the steps of a reply in another language", () => {
  it.each(OTHERS)("in %s, show no English sentence of their areas, or the fixed words of one", (locale) => {
    const english = englishOf(locale, AREAS);
    for (const [name, node] of dashboard(locale)) {
      const html = withoutKeptText(renderIn(locale, node));
      expect(englishShown(html, english), `${name}\n\n${html}`).toEqual([]);
    }
  });

  it.each(OTHERS)("in %s, show no text in the very words of the English page, less the shared names and the test's data", (locale) => {
    const english = dashboard("en");
    dashboard(locale).forEach(([name, node], index) => {
      const shown = renderIn(locale, node);
      expect(sameAsEnglish(locale, renderIn("en", english[index][1]), shown, SAMPLES).filter((text) => !isCompact(text)), `${name}\n\n${shown}`).toEqual([]);
    });
  });
});

describe("the Dashboard's frame in every language", () => {
  it.each(LOCALES)("in %s, names the tabs and the six sections from the catalogue", (locale) => {
    const t = catalogueFor(locale);
    const tabs = renderIn(locale, h(PanelTabs, { tab: "details", onTab: NOTHING, details: "DETAILS", profile: "PROFILE" }));
    expect(tabs).toContain(`aria-label="${t.header.dashboard}"`);
    for (const tab of ["details", "profile"] as const) expect(tabs).toContain(`>${escaped(t.dashboard.tabs[tab])}</button>`);
    const panel = renderIn(locale, details());
    expect(panel).toContain(`<p class="border-b border-line px-4 py-2.5 text-xs text-ink-faint">${escaped(t.dashboard.intro)}</p>`);
    for (const section of SECTIONS) expect(panel).toContain(`<span class="flex-1">${escaped(t.dashboard.sections[section])}</span>`);
  });

  it.each(LOCALES)("in %s, gives the report's version, sections and words in one line; its title and headings are marked as the report's own", (locale) => {
    const t = catalogueFor(locale);
    const html = renderIn(locale, h(ReportSection, { report: REPORT, onExport: NOTHING }));
    expect(html).toContain(`<p class="text-xs text-ink-faint">${escaped(t.dashboard.report.facts(2, 8, 1500))}</p>`);
    expect(t.dashboard.report.facts(2, 8, 1500)).toContain("1500");
    // a payload stored without a language: a report written in English, before stage 4 or on a page in English
    const other = locale !== "en";
    expect(html).toContain(`<p${other ? ' lang="en"' : ""} class="font-medium">Measles in Nairobi</p>`);
    expect(html).toContain(`<ol${other ? ' lang="en"' : ""} class="list-decimal pl-5 text-xs text-ink-soft"><li>Summary</li>`);
    expect(html).toContain(`>${escaped(t.dashboard.downloads.open)}</a>`);
    for (const format of ["Markdown", "HTML", "Word", "PDF"]) expect(html).toContain(`>${format}</`);
    expect(renderIn(locale, h(ReportSection, { report: null, onExport: NOTHING }))).toContain(escaped(t.dashboard.report.empty));
  });

  it.each(LOCALES)("in %s, says under the reply that the report is ready, the words before the title in bold", (locale) => {
    const t = catalogueFor(locale).dashboard.report;
    const html = plain(renderIn(locale, h(ReportLine, { payload: REPORT })));
    expect(html).toContain(`<section aria-label="${escaped(t.lineLabel)}"`);
    const title = locale === "en" ? "Measles in Nairobi" : '<span lang="en">Measles in Nairobi</span>';
    expect(html).toContain(`<p class="text-sm">${escaped(t.ready(`\u0000`, `\u0001`, 2)).replace("\u0000", `<span class="font-medium">${escaped(t.readyLabel)}</span>`).replace("\u0001", title)}</p>`);
  });

  it.each(LOCALES)("in %s, marks a report's title and headings, in the section and in the line, with the language it was written in; on a page of that language, not at all", (locale) => {
    const t = catalogueFor(locale).dashboard.report;
    for (const written of LOCALES) {
      const report = reportIn(written);
      const mark = markOf(locale, written);
      const section = renderIn(locale, h(ReportSection, { report, onExport: NOTHING }));
      expect(section, written).toContain(`<p${mark} class="font-medium">${escaped(report.title)}</p>`);
      expect(section, written).toContain(`<ol${mark} class="list-decimal pl-5 text-xs text-ink-soft">${report.sections.map((s) => `<li>${escaped(s.heading)}</li>`).join("")}</ol>`);
      // the line under the conversation: the page's own words around the report's title
      const title = mark === "" ? escaped(report.title) : `<span${mark}>${escaped(report.title)}</span>`;
      expect(plain(renderIn(locale, h(ReportLine, { payload: report }))), written).toContain(`${escaped(t.ready(`\u0000`, `\u0001`, 2)).replace("\u0000", `<span class="font-medium">${escaped(t.readyLabel)}</span>`).replace("\u0001", title)}</p>`);
    }
  });

  it.each(LOCALES)("in %s, counts a report written in Chinese in characters, in the page's words; one in words, in words", (locale) => {
    const t = catalogueFor(locale).dashboard.report;
    const characters = { en: "1,500 characters", es: "1,500 caracteres", fr: "1,500 caractères", zh: "1,500 字" }[locale];
    expect(t.factsInCharacters(2, 8, 1500)).toContain(characters);
    const chinese = renderIn(locale, h(ReportSection, { report: reportIn("zh", "characters"), onExport: NOTHING }));
    expect(chinese).toContain(`<p class="text-xs text-ink-faint">${escaped(t.factsInCharacters(2, 8, 1500))}</p>`);
    expect(chinese).not.toContain(escaped(t.facts(2, 8, 1500)));
    const spanish = renderIn(locale, h(ReportSection, { report: reportIn("es"), onExport: NOTHING }));
    expect(spanish).toContain(`<p class="text-xs text-ink-faint">${escaped(t.facts(2, 8, 1500))}</p>`);
  });

  it.each(LOCALES)("in %s, marks a shared report's title and line with the language it was written in; a document stored without one is English", (locale) => {
    for (const written of LOCALES) {
      const t = catalogueFor(written);
      const report: ReportDocument = { version: 1, title: t.report.title.unnamed, subtitle: t.report.subtitle(2, longDate(written, new Date(TAKEN))), generatedAt: TAKEN, language: written, sections: [] };
      const html = renderIn(locale, shared([], report));
      const mark = markOf(locale, written);
      expect(html, written).toContain(`<p${mark} class="font-medium">${escaped(report.title)}</p>`);
      expect(html, written).toContain(`<p${mark} class="text-xs text-ink-faint">${escaped(report.subtitle)}</p>`);
    }
    const before: Partial<ReportDocument> = { ...RECORDING.report };
    delete before.language;
    const html = renderIn(locale, shared([], before as ReportDocument));
    expect(html).toContain(`<p${markOf(locale, "en")} class="text-xs text-ink-faint">${escaped(RECORDING.report.subtitle)}</p>`);
  });

  it.each(LOCALES)("in %s, says why a download failed: EpiChat's own reason and the server's, each in the page's language", (locale) => {
    const t = catalogueFor(locale).dashboard.downloads;
    expect(renderIn(locale, h(DownloadProblem, { problem: ownProblem(t.failed) }))).toBe(`<p role="status" class="mt-2 text-xs text-warn-ink">${escaped(t.failed)}</p>`);
    const server = catalogueFor(locale).problems.routes.exportsUnavailable;
    expect(renderIn(locale, h(DownloadProblem, { problem: ownProblem(server) }))).toBe(`<p role="status" class="mt-2 text-xs text-warn-ink">${escaped(server)}</p>`);
  });

  it.each(LOCALES)("in %s, closes a long list with its own words", (locale) => {
    expect(renderIn(locale, h(ShowAllButton, { open: true, controls: "rest", label: "Show all (12)", about: "ABOUT", onPress: NOTHING }))).toContain(`>${escaped(catalogueFor(locale).dashboard.showFewer)}<span class="sr-only">`);
  });
});

describe("the steps of a reply in every language", () => {
  it.each(LOCALES)("in %s, lists each step by its tool's name; the technical detail stays English and the web's words are marked as the page's or the assistant's", (locale) => {
    const t = catalogueFor(locale);
    const other = locale !== "en";
    const section = plain(renderIn(locale, h(ActivitySection, { items: deriveArtifacts(TURNS).activity })));
    expect(section).toContain(`<span class="font-medium">⚙️ ${escaped(t.activity.tools.configure_simulation)}</span>`);
    expect(section).toContain(`<span class="font-medium">⚠ 🔧 ${escaped(t.activity.tools.fetch_vaccination_coverage)}</span>`);
    expect(section).toContain(`<span class="font-medium">🔧 something_new</span>`);
    expect(section).toContain(`<span class="ml-1 text-xs text-ink-faint">${escaped(t.activity.seconds(1))}</span>`);
    expect(section).toContain(`<p${other ? ' lang="en"' : ""} class="text-xs break-words text-ink-soft">message: UNICEF timed out</p>`);
    expect(section).toContain(`<p${other ? ' lang=""' : ""} class="text-xs break-words text-ink-soft">${QUERY}</p>`);
    expect(section).toContain(`<p${other ? ' lang=""' : ""} class="text-xs break-words text-ink-soft">${PAGE.title}</p>`);
    expect(renderIn(locale, h(ActivitySection, { items: [] }))).toContain(escaped(t.dashboard.activityEmpty));

    const opened = plain(renderIn(locale, h(ActivitySteps, { steps })));
    expect(opened).toContain(`<strong class="font-semibold">🔎 ${escaped(t.activity.tools.web_search)}</strong> — ${other ? `<span lang="">${QUERY}</span>` : QUERY}</p>`);
    expect(opened).toContain(`<strong class="font-semibold">📄 ${escaped(t.activity.tools.web_fetch)}</strong> — <a${other ? ' lang=""' : ""} href="${PAGE.url}"`);
    const detail = toolLine(t, "describe_parameters", { kind: "parameters", model: "sir", disease: "measles", count: 31 }, true).detail;
    expect(opened).toContain(`<strong class="font-semibold">📋 ${escaped(t.activity.tools.describe_parameters)}</strong> — ${other ? `<span lang="en">${detail}</span>` : detail}</p>`);
  });

  it.each(LOCALES)("in %s, sums the steps up in one line, and words the status while a reply runs", (locale) => {
    const t = catalogueFor(locale);
    const line = renderIn(locale, h(ActivityLine, { blocks: STEPS, status: null }));
    expect(plain(line)).toContain(`${escaped(t.activity.summary.lookedUp(t.names.diseasesInText.measles))} · ${escaped(t.activity.summary.newScenario)} · `);
    expect(plain(line)).toContain(`⚠ ${escaped(t.activity.summary.failed("something_new"))}`);
    expect(plain(renderIn(locale, h(ActivityLine, { blocks: [], status: statusText(t, "thinking") })))).toContain(`>${escaped(t.activity.status.thinking)}</button>`);
  });

  it.each(LOCALES)("in %s, heads a technical detail (CONFIG, FETCH or SIMULATION ERROR) \"Technical detail\" in the Activity section, outside English only", (locale) => {
    const t = catalogueFor(locale);
    const failure = (name: string, message: string, language?: Locale) => result(name, { kind: "tool_error", message, ...(language ? { language } : {}) }, false);
    const activity = (block: Block) => renderIn(locale, h(ActivitySection, { items: deriveArtifacts([{ id: "t-1", blocks: [block] }]).activity }));
    const heading = `<p class="text-xs text-ink-faint">${escaped(t.problems.technicalDetail)}</p>`;
    for (const [name, message] of [["configure_simulation", "CONFIG ERROR: an area needs its name."], ["fetch_demographics", "FETCH ERROR: no data returned for KEN"], ["run_simulation", "SIMULATION ERROR: the run failed."]]) {
      const detail = `<p${locale === "en" ? "" : ' lang="en"'} class="text-xs break-words text-ink-soft">message: ${message}</p>`;
      expect(activity(failure(name, message))).toContain(locale === "en" ? `</span>${detail}` : `</span>${heading}${detail}`);
    }
    // plain words have no such heading: a held run's message in English (stored before, or written on an English page) or in
    // the page's language, a failure that is not a technical one, and a step that went well
    const plainWords = [
      failure("run_simulation", en.notes.heldForChoice),
      failure("run_simulation", t.notes.heldForChoice, locale === "en" ? undefined : locale),
      failure("write_report", "The report could not be saved. Please try again."),
      result("lookup_disease", { kind: "disease", canonical_name: "measles", display_name: "Measles", parameters: {} }),
    ];
    for (const block of plainWords) expect(activity(block)).not.toContain(escaped(t.problems.technicalDetail));
    expect(deriveArtifacts([{ id: "t-1", blocks: plainWords }]).activity.map((item) => item.technical)).toEqual([undefined, undefined, undefined, undefined]);
  });

  it.each(LOCALES)("in %s, marks a reply's notice stored in English as English, and the person's message as theirs", (locale) => {
    const html = renderIn(locale, h(Turn, { turn: { id: "t-2", userText: "Measles in Nairobi, please", blocks: [], notice: STOPPED_NOTICE }, status: null }));
    const other = locale !== "en";
    expect(html).toContain(`<p${other ? ' lang=""' : ""} class="ml-auto w-fit`);
    expect(html).toContain(`<p role="status"${other ? ' lang="en"' : ""} class="my-2 rounded-r-lg`);
  });

  it.each(LOCALES)("in %s, shows a reply's notice in the language it was written in, marked when that is not the page's", (locale) => {
    const notice = (written: Locale) => renderIn(locale, h(Turn, { turn: { id: "t-2", userText: "Measles", blocks: [], notice: catalogueFor(written).problems.cutOff, ...(written === "en" ? {} : { noticeLanguage: written }) }, status: null }));
    expect(notice(locale)).toContain(`<p role="status" class="my-2 rounded-r-lg border-l-[3px] border-warn bg-warn-wash px-3.5 py-2 text-sm text-warn-ink">${escaped(catalogueFor(locale).problems.cutOff)}</p>`);
    const other = locale === "es" ? "fr" : "es";
    expect(notice(other)).toContain(`<p role="status" lang="${other}" class="my-2 rounded-r-lg`);
  });

  it.each(LOCALES)("in %s, words a stopped reply's notice by its code in the page's language, whatever language it was stored in", (locale) => {
    const t = catalogueFor(locale);
    const shown = (block: Block) => renderIn(locale, h(TurnBlocks, { blocks: [block] }));
    const plainNotice = (text: string, lang = "") => `<p role="status"${lang} class="my-2 rounded-r-lg border-l-[3px] border-warn bg-warn-wash px-3.5 py-2 text-sm text-warn-ink">${escaped(text)}</p>`;
    expect(shown({ kind: "notice", message: STOPPED_NOTICE, code: "stopped" })).toBe(plainNotice(t.problems.notices.stopped));
    expect(shown({ kind: "notice", message: catalogueFor("zh").problems.notices.time_limit, code: "time_limit", language: "zh" })).toBe(plainNotice(t.problems.notices.time_limit));
    // a notice without a code: as it was stored, and marked when not in the page's language (English, for one stored before)
    expect(shown({ kind: "notice", message: STOPPED_NOTICE })).toBe(plainNotice(STOPPED_NOTICE, locale === "en" ? "" : ' lang="en"'));
    const webError = catalogueFor("es").problems.webError("max_uses_exceeded");
    expect(shown({ kind: "notice", message: webError, language: "es" })).toBe(plainNotice(webError, locale === "es" ? "" : ' lang="es"'));
  });
});
