import { existsSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Suggestions } from "@/components/Suggestions";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { DEFAULT_LAYOUT } from "@/lib/client/layout";
import { en } from "@/lib/i18n/catalogue/en";

const read = (file: string) => readFileSync(file, "utf8");

describe("the Dashboard's name (round-1 UI cleanup)", () => {
  it("calls the right-hand panel the Dashboard, with tabs This conversation and Profile", () => {
    const tabs = read("components/panel/PanelTabs.tsx");
    expect(tabs).toContain("{texts.dashboard.tabs[id]}");
    expect(en.dashboard.tabs).toEqual({ details: "This conversation", profile: "Profile" });
    expect(tabs).toContain("aria-label={texts.header.dashboard}");
    expect(en.header.dashboard).toBe("Dashboard");
    expect(tabs).not.toContain(">Details</Tab>");
    expect(read("components/SharedConversation.tsx")).toContain("<aside aria-label={texts.header.dashboard}");
    expect(read("components/Welcome.tsx")).toContain("{t.profileHint}");
    expect(en.chat.welcome.profileHint).toBe("Your profile shapes the answers. Edit it in the Dashboard's Profile tab.");
    expect(read("components/ProfileSetup.tsx")).toContain("{t.setup.intro}");
    expect(en.profile.setup.intro).toContain("the Dashboard's Profile tab");
  });
});

describe("the columns by screen width (round-1 UI cleanup)", () => {
  const shell = (over: Partial<Parameters<typeof WorkspaceShell>[0]>) =>
    renderToStaticMarkup(createElement(WorkspaceShell, { header: null, sidebar: "LIST", panel: "DASH", drawerOpen: false, sheetOpen: false, onClose: () => {}, columnRef: { current: null }, layout: DEFAULT_LAYOUT, onResize: () => {}, ...over } as Parameters<typeof WorkspaceShell>[0], "MAIN"));
  const aside = (html: string, label: string) => html.match(new RegExp(`<aside aria-label="${label}"[^>]*>`))![0];

  it("shows the Dashboard as a column from lg and the list from xl", () => {
    const html = shell({});
    expect(aside(html, "Dashboard")).toContain("lg:flex");
    expect(aside(html, "Dashboard")).toContain("lg:relative");
    expect(aside(html, "Dashboard")).not.toContain("xl:");
    expect(aside(html, "Conversations")).toContain("xl:flex");
    expect(aside(html, "Conversations")).not.toContain("lg:");
  });

  it("keeps the page itself from scrolling: every scrolling column is positioned and the shell clips (manual testing, 2026-12-09)", () => {
    // a screen-reader label (sr-only: position absolute) inside a static scrolling column is laid out against the row, and far
    // down a long Dashboard it made the page scroll into blank space
    const html = shell({});
    expect(aside(html, "Dashboard")).toMatch(/\babsolute\b.*\blg:relative\b/);
    expect(aside(html, "Conversations")).toMatch(/\babsolute\b.*\bxl:relative\b/);
    expect(html.match(/<main[^>]*>/)![0]).toMatch(/class="relative [^"]*overflow-y-auto/);
    expect(html).toMatch(/^<div class="flex h-dvh flex-col overflow-clip">/);
    expect(html).not.toMatch(/\b(lg|xl):static\b/);
  });

  it("keeps 480 px for the conversation however wide the Dashboard was left", () => {
    expect(aside(shell({ layout: { ...DEFAULT_LAYOUT, right: { open: true, width: 640 } } }), "Dashboard")).toContain("lg:max-w-[calc(100vw-30rem)]");
  });

  it("puts a backdrop behind the list drawer up to xl, and behind the Dashboard sheet only below lg", () => {
    expect(shell({ drawerOpen: true })).toMatch(/aria-label="Close"[^>]*xl:hidden/);
    expect(shell({ sheetOpen: true })).toMatch(/aria-label="Close"[^>]*lg:hidden/);
    expect(shell({})).not.toContain('aria-label="Close"');
  });

  it("lets the drawer's backdrop cover the Dashboard column: no stacking order of its own from lg (final review 1)", () => {
    expect(aside(shell({ drawerOpen: true }), "Dashboard")).toContain("lg:z-auto");
  });

  it("collapses the Dashboard column when it is closed, and sizes each handle at its own breakpoint", () => {
    const html = shell({ layout: { ...DEFAULT_LAYOUT, right: { open: false, width: 384 } } });
    expect(aside(html, "Dashboard")).toContain("lg:hidden");
    const open = shell({});
    expect(open).toMatch(/aria-label="Resize the conversations column"[^>]*xl:block/);
    expect(open).toMatch(/aria-label="Resize the dashboard column"[^>]*lg:block/);
  });

  it("reads each side's own breakpoint in the chat", () => {
    const chat = read("components/Chat.tsx");
    expect(chat).toContain('useColumn("left")');
    expect(chat).toContain('useColumn("right")');
    expect(chat).not.toContain("useWide");
  });
});

describe("the suggested replies (round-1 UI cleanup)", () => {
  it("wrap instead of scrolling sideways", () => {
    const html = renderToStaticMarkup(createElement(Suggestions, { items: ["Run it with a school closure from day 30 and compare the peaks"], source: "model", disabled: false, onPick: () => {} }));
    for (const gone of ["overflow-x-auto", "whitespace-nowrap", "shrink-0"]) expect(html).not.toContain(gone);
    expect(html).toContain("flex-wrap");
    expect(html).toContain("text-left");
    expect(html).toContain("max-w-full");
  });

  it("reports every chart view, the infected one included", () => {
    expect(read("components/Chat.tsx")).not.toContain('view !== "infected"');
  });
});

describe("the Dashboard says what it is (tutorial spec, outside the tutorial)", () => {
  it("describes itself above its sections, once, and its old empty-state lines are gone", () => {
    const panel = read("components/panel/DetailsPanel.tsx");
    expect(en.dashboard.intro).toBe("What this conversation has set up and produced: the scenario, its data, every run, and the report.");
    expect(panel.match(/\{t\.intro\}/g)).toHaveLength(1);
    expect(panel.indexOf("{t.intro}")).toBeLessThan(panel.indexOf("title={t.sections.scenario}"));
    const sources = ["ScenarioSection", "DataSection", "ParametersSection", "RunsSection", "ReportSection", "ActivitySection"].map((name) => read(`components/panel/${name}.tsx`)).join("");
    for (const old of ["The configuration appears here once", "Real data appears here once it is fetched", "Parameters appear here once a scenario", "Results appear here after the first run", "The report appears here once you ask", "Steps appear here as the assistant works"]) expect(sources).not.toContain(old);
  });
});

describe("the reply in the middle column", () => {
  it("has no thumbs and no typing animation (round-1 UI cleanup)", () => {
    expect(existsSync("components/FeedbackControl.tsx")).toBe(false);
    expect(read("components/Turn.tsx")).not.toContain("FeedbackControl");
    const welcome = read("components/Welcome.tsx");
    for (const gone of ["useTypewriter", "animate-pulse", "WELCOME_PHRASES", "prefers-reduced-motion"]) expect(welcome).not.toContain(gone);
    expect(welcome).toContain("{t.heading}");
    expect(en.chat.welcome.heading).toBe("Which infectious disease scenario would you like to explore today?");
  });

  it("renders the user's bubble, one activity line, the blocks, and the thumbs", () => {
    const turn = read("components/Turn.tsx");
    for (const piece of ["<ActivityLine", "<TurnBlocks", "turn.userText", "export type DisplayTurn"]) expect(turn).toContain(piece);
  });

  it("offers what_if's replies under the latest run only, never while a reply streams and never on the share page (follow-up spec 7.4)", () => {
    const summary = read("components/RunSummary.tsx");
    for (const piece of ["texts.results.tryNext", "options.map(", "onPick(label)", 'type="button"']) expect(summary).toContain(piece);
    const blocks = read("components/TurnBlocks.tsx");
    for (const piece of ["tryNextLabels(", "tryNext?.key ===", "onPick={offered?.onPick}"]) expect(blocks).toContain(piece);
    expect(read("components/Turn.tsx")).toContain("tryNext={tryNext}");
    const chat = read("components/Chat.tsx");
    // locked: a reply streams, or the page is leaving for a reload (tests/client/staleTab.test.ts)
    for (const piece of ["const locked = live !== null || leaving;", "tryNextKey(turns, locked)", 'send(label, "option")']) expect(chat).toContain(piece);
    expect(chat.match(/tryNext=\{tryNext\}/g)).toHaveLength(1);                             // the stored turns; the live turn gets none
    expect(read("components/SharedConversation.tsx")).not.toContain("tryNext");
  });

  it("lets the participant apply a literature estimate from the reference list, not on the share page (follow-up spec 9.2)", () => {
    const list = read("components/panel/ReferenceList.tsx");
    for (const piece of ["{r.use}", "referenceUsable(", "referenceMessage(texts, parameter, index + 1, ref, unit, disease)", "diseaseNameInText(texts, diseaseKey, refs.display_name)", "disabled={busy}"]) expect(list).toContain(piece);
    expect(en.data.references.use).toBe("Use this value");
    expect(read("components/panel/DetailsPanel.tsx")).toContain("canUseReferences(");
    for (const file of ["components/panel/LiteratureTable.tsx", "components/panel/DataSection.tsx", "components/panel/DetailsPanel.tsx"]) expect(read(file)).toContain("onUseReference");
    const chat = read("components/Chat.tsx");
    for (const piece of ['send(message, "reference")', "const locked = live !== null || leaving;", 'onUseReference={(message) => void send(message, "reference")} busy={locked}']) expect(chat).toContain(piece);
    expect(read("components/SharedConversation.tsx")).not.toContain("onUseReference");
  });

  it("shows prose, the run summary, and notices only; tool lines live in the activity list", () => {
    const blocks = read("components/TurnBlocks.tsx");
    expect(blocks).toContain("withoutHidden(");
    expect(blocks).toContain("<RunSummary");
    expect(blocks).not.toContain("<ToolLine");
    expect(blocks).not.toContain("Web search");
    const line = read("components/ActivityLine.tsx");
    for (const piece of ["summarizeActivity(", "aria-expanded", "<ToolLine", 'label("web_search")', 'label("web_fetch")']) expect(line).toContain(piece);
    expect([en.activity.tools.web_search, en.activity.tools.web_fetch]).toEqual(["Web search", "Read page"]);
  });

  it("draws the run's tiles and curve, fetching a replayed series through the loader", () => {
    const summary = read("components/RunSummary.tsx");
    for (const piece of ["headline(texts, payload.stats", "replicateNote(texts, ", "loadSeries(", "initialSeriesState(", "texts.charts.unavailable", 'view="infected"']) expect(summary).toContain(piece);
    const chart = read("components/Chart.tsx");
    for (const piece of ["<svg", "viewBox", "seriesFor(", "thinPoints(", "niceTicks(", "linePath(", "nearestIndex(", "onPointerMove", "c.unavailable"]) expect(chart).toContain(piece);
    expect(en.charts.unavailable).toBe("Series unavailable.");
    expect(existsSync("components/Chart.tsx")).toBe(true);
  });
});

describe("the details panel", () => {
  it("has six collapsible sections, Parameters between Data and Runs, with the spec's empty states", () => {
    const panel = read("components/panel/DetailsPanel.tsx");
    for (const piece of ["<ScenarioSection", "<DataSection", "<ParametersSection", "<RunsSection", "<ReportSection", "<ActivitySection", "runs.length"]) expect(panel).toContain(piece);
    const order = ["scenario", "data", "parameters", "runs", "report", "activity"].map((section) => panel.indexOf(`title={t.sections.${section}}`));
    expect(Object.values(en.dashboard.sections)).toEqual(["Scenario", "Data", "Parameters", "Runs", "Report", "Activity"]);
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(read("components/panel/ScenarioSection.tsx")).toContain("{texts.parameters.scenarioEmpty}");
    expect(en.parameters.scenarioEmpty).toBe("The outbreak you describe appears here: the disease, the place, the population and any interventions.");
    expect(read("components/panel/DataSection.tsx")).toContain("texts.data.empty");
    expect(en.data.empty).toBe("Once the assistant looks up real data, each figure and its source is listed here.");
    expect(read("components/panel/ParametersSection.tsx")).toContain("texts.parameters.empty");
    expect(en.parameters.empty).toBe("The exact values a run will use appear here once a scenario is set up.");
    expect(read("components/panel/RunsSection.tsx")).toContain("{texts.charts.runs.empty}");
    expect(en.charts.runs.empty).toBe("Each simulation you run appears here with its key numbers and chart.");
    expect(read("components/panel/ActivitySection.tsx")).toContain("{texts.dashboard.activityEmpty}");
    expect(en.dashboard.activityEmpty).toBe("Each step the assistant takes is listed here as it works.");
    const section = read("components/panel/Section.tsx");
    expect(section).toContain("aria-expanded");
    expect(section).toContain("aria-controls");
  });

  it("shows the current parameters in words, with the interventions, and opens when they change after a run", () => {
    const section = read("components/panel/ParametersSection.tsx");
    for (const piece of ["parameterGroups(", "group.lines", "texts.parameters.noInterventions", "texts.parameters.intro", "texts.parameters.showAll("]) expect(section).toContain(piece);
    expect(en.parameters.noInterventions).toBe("No interventions.");
    expect(en.parameters.intro).toContain("the next run");
    expect(en.parameters.showAll(12)).toBe("Show all (12)");
    const panel = read("components/panel/DetailsPanel.tsx");
    for (const piece of ["artifacts.params", "parameters: true", "PARAMETER_TOOLS", "artifacts.runs.length > 0"]) expect(panel).toContain(piece);
  });

  it("tells the truth about a scenario stored before the payloads carried parameters", () => {
    const section = read("components/panel/ParametersSection.tsx");
    expect(section).toContain("configured");
    expect(section).toContain("texts.parameters.notRecorded");
    expect(en.parameters.notRecorded).toBe("This scenario's parameters were not recorded; they appear after the next change or run.");
    expect(read("components/panel/DetailsPanel.tsx")).toContain("configured={artifacts.config !== null}");
    expect(read("components/SharedConversation.tsx")).toContain("configured={artifacts.config !== null}");
    // follow-up spec 8.4: both pages hand the section the sources that came with the parameters
    expect(read("components/panel/DetailsPanel.tsx")).toContain("sources={artifacts.sources}");
    expect(read("components/SharedConversation.tsx")).toContain("sources={artifacts.sources}");
  });

  it("keeps the literature table out of Scenario and puts it at the top of Data", () => {
    const scenario = read("components/panel/ScenarioSection.tsx");
    for (const piece of ["in the literature", "<ReferenceList", "<table"]) expect(scenario).not.toContain(piece);
    const literature = read("components/panel/LiteratureTable.tsx");
    for (const piece of ["t.heading(diseaseName(texts, disease.canonical_name, disease.display_name))", "<ReferenceList", "referenceButtonLabel(", "references = true"]) expect(literature).toContain(piece);
    expect(en.data.literature.heading("Measles")).toBe("Measles in the literature");
    const data = read("components/panel/DataSection.tsx");
    expect(data).toContain("<LiteratureTable");
    expect(data.indexOf("<LiteratureTable")).toBeLessThan(data.indexOf("texts.data.empty"));
  });

  it("gives every run its tiles, a chart with the four views, its parameters, repairs, and sources", () => {
    const runs = read("components/panel/RunsSection.tsx");
    for (const piece of ["<StatTiles", "<Chart", "CHART_VIEWS", "useRunSeries(", "run.effective", "defaultRows(", "repairs", "data_sources", "onChartView("]) expect(runs).toContain(piece);
  });
});

describe("the bottom stack, the sidebar, and the header", () => {
  it("shows the decisions so far, collapsed to the first one", () => {
    const bar = read("components/RecapBar.tsx");
    for (const piece of ["{t.label}", "aria-expanded", "t.more(items.length - 1)"]) expect(bar).toContain(piece);
    expect([en.chat.recap.label, en.chat.recap.more(2)]).toEqual(["Decisions so far", "+2 more"]);
  });

  it("marks the current stage and explains it", () => {
    const strip = read("components/StageStrip.tsx");
    for (const piece of ["{t.stages[candidate]}", "{t.stageHints[stage]}", "STAGE_INDEX", "aria-current={", '"step"']) expect(strip).toContain(piece);
  });

  it("lists conversations by day with New at the top and a two-press delete", () => {
    const list = read("components/ConversationList.tsx");
    for (const piece of ["groupsFor(", "{t.newConversation}", "{t.empty}", "t.confirmDelete", "onRemoved(", "aria-current"]) expect(list).toContain(piece);
    expect([en.sidebar.newConversation, en.sidebar.empty, en.sidebar.confirmDelete]).toEqual(["New conversation", "A conversation appears here after your first message.", "Delete?"]);
  });

  it("gives the header the two toggles at every width; New's reset lives in the sidebar", () => {
    const header = read("components/ChatHeader.tsx");
    expect([en.header.conversations, en.header.dashboard]).toEqual(["Conversations", "Dashboard"]);
    for (const piece of ["aria-label={t.conversations}", "aria-label={t.dashboard}", "aria-expanded"]) expect(header).toContain(piece);
    expect(header).not.toContain("xl:hidden");
    expect(read("components/ConversationList.tsx")).toContain("onClick={onNew}");
  });
});

describe("the shell", () => {
  it("lays out three regions, overlays on narrow screens, and closes them on Escape", () => {
    const shell = read("components/WorkspaceShell.tsx");
    for (const piece of ["aria-label={t.header.conversations}", "aria-label={t.header.dashboard}", "<main", "xl:relative", "lg:relative", "xl:hidden", "lg:hidden", '"Escape"', "overflow-y-auto", "h-dvh"]) expect(shell).toContain(piece);
  });

  it("composes the chat from the shell, the panel, the strip, the recap, and the chips, and reports the panel events", () => {
    const chat = read("components/Chat.tsx");
    for (const piece of ["<WorkspaceShell", "<DetailsPanel", "<AccountMenu", "<StageStrip", "<RecapBar", "<Suggestions", "deriveArtifacts(", "chipsFor(", "lastRecap(", "summaryFor(", 'kind: "scenario_panel_opened"', 'kind: "chart_view_changed"', 'card: "activity"', 'card: "recap"', "source"]) expect(chat).toContain(piece);
    expect(chat).not.toContain("window.scrollTo");
    expect(chat).not.toContain("EXAMPLES");
    expect(chat).not.toContain("draftsOf(");
  });
});

describe("review fixes", () => {
  it("deleting the current conversation resets the chat the way New does, not only the address", () => {
    const chat = read("components/Chat.tsx");
    expect(chat).toContain("function resetConversation(");
    const removed = /function onRemoved\(id: string\) \{[\s\S]*?\n  \}/.exec(chat)?.[0] ?? "";
    expect(removed).toContain("resetConversation()");
    expect(removed).toContain('router.push("/chat")');
    const fresh = /function startNew\(\) \{[\s\S]*?\n  \}/.exec(chat)?.[0] ?? "";
    expect(fresh).toContain("resetConversation()");
  });

  it("groups the sidebar by day only once the browser's clock is known", () => {
    const list = read("components/ConversationList.tsx");
    expect(list).toContain("useClientNow()");
    expect(list).toContain("useSyncExternalStore(");
    expect(list).toContain("groupsFor(texts, items, now)");
    expect(list).not.toContain("groupByDay(");
  });

  it("draws the panel chart at the panel's width and lets vertical swipes scroll", () => {
    const chart = read("components/Chart.tsx");
    expect(chart).toContain("width = 640");
    expect(chart).toContain("touch-pan-y");
    expect(chart).not.toContain("touch-none");
    expect(read("components/panel/RunsSection.tsx")).toContain("width={320}");
  });
});

describe("readable values", () => {
  it("writes the scenario in words: country names, parameter labels, units", () => {
    expect(read("components/panel/ScenarioSection.tsx")).toContain("scenarioRows(");
    const literature = read("components/panel/LiteratureTable.tsx");
    for (const piece of ["parameterLabel(", "formatQuantity(", "formatRange("]) expect(literature).toContain(piece);
    expect(literature).not.toContain("${p.unit}");
    expect(literature).not.toContain("{name}</td>");
  });

  it("writes every applied data field with a label and a unit, under the country's name", () => {
    const data = read("components/panel/DataSection.tsx");
    for (const piece of ["describeField(", "countryName("]) expect(data).toContain(piece);
    expect(data).not.toContain("{key}</dt>");
    expect(data).not.toContain("{entry.iso3}");
  });

  it("calls deaths what they are: deaths the disease caused", () => {
    expect(en.charts.views.deaths).toBe("Disease deaths");
    expect(read("components/RunSummary.tsx")).not.toContain('["Deaths",');
  });
});

describe("references behind a parameter", () => {
  it("turns the estimate count into a button that opens the list under the row", () => {
    const literature = read("components/panel/LiteratureTable.tsx");
    for (const piece of ["<ReferenceList", "aria-expanded", "aria-controls", "referenceButtonLabel(", "onReferencesOpen"]) expect(literature).toContain(piece);
    expect(literature).not.toContain("p.n_estimates > 0 &&");
    expect(literature).not.toContain("` (${p.n_estimates})`");
  });

  it("heads the column with what it holds: the references, not a status", () => {
    const literature = read("components/panel/LiteratureTable.tsx");
    expect(literature).toContain(">{t.columns.references}</th>");
    expect(en.data.literature.columns.references).toBe("References");
    expect(literature).not.toContain(">Status</th>");
    expect(literature).toContain("t.status");                                              // the status words stay beside the button
    expect(Object.values(en.data.literature.status)).toEqual(["under review", "estimates only", "no source"]);
  });

  it("lists the consensus source first, then every estimate with its link, value, and study line", () => {
    const list = read("components/panel/ReferenceList.tsx");
    for (const piece of ["loadReferences(", "referenceHref(", "referenceDetail(", "r.consensusFrom", "{r.loading}", "{r.unavailable}", 'rel="noreferrer"']) {
      expect(list).toContain(piece);
    }
    // the study line: the estimate's value, then the line about the study, in parts (lib/client/references.ts)
    expect(read("lib/client/references.ts")).toMatch(/export function referenceDetail[\s\S]*?referenceValue\(t, ref, unit\)[\s\S]*?metaParts\(t, ref\)/);
    expect([en.data.references.consensusFrom("x"), en.data.references.loading, en.data.references.unavailable]).toEqual(["Consensus value from x", "Loading references…", "References unavailable."]);
  });

  it("reports an opened reference list as a card expansion", () => {
    expect(read("components/panel/DetailsPanel.tsx")).toContain("onReferencesOpen");
    expect(read("components/Chat.tsx")).toContain('card: "references"');
  });
});

describe("the welcome", () => {
  it("centers the heading, the composer, the four introduction questions, and the examples while the conversation is empty", () => {
    const welcome = read("components/Welcome.tsx");
    expect(en.chat.welcome.tryAnExample).toBe("Or try an example");
    for (const piece of ["{t.heading}", "introQuestions(texts)", "draftsOf(texts).understand", "{t.tryAnExample}", "justify-center"]) {
      expect(welcome).toContain(piece);
    }
    expect(welcome).toContain('"intro"');
    const chat = read("components/Chat.tsx");
    for (const piece of ["<Welcome", "<Composer", "empty ? (", "<footer"]) expect(chat).toContain(piece);
    expect(chat).not.toContain("<textarea");
    expect(chat).not.toContain("What would you like to model?");
  });

  it("shares one composer between the welcome and the footer", () => {
    const composer = read("components/Composer.tsx");
    for (const piece of ["<textarea", "aria-label={t.label}", "t.placeholder", "texts.common.working", "maxLength", "onKeyDown", "{t.send}"]) expect(composer).toContain(piece);
    const t = en.chat.composer;
    expect([t.label, t.placeholder, en.common.working, t.send]).toEqual(["Message", "Message EpiChat", "Working…", "Send"]);
  });

  it("records a pressed chip on the first turn too, once the conversation exists", () => {
    const chat = read("components/Chat.tsx");
    const first = /const opened = \(id: string, turnId: string\) => \{[\s\S]*?\n    \};/.exec(chat)?.[0] ?? "";
    expect(first).toContain('kind: "suggestion_used"');
    expect(first).toContain("conversationId: id");
    expect(chat).toContain("if (!startedWith) opened(id, turnId);");
  });
});

describe("collapsible, resizable columns", () => {
  it("lets each side column collapse and be dragged or keyed to a width on wide screens", () => {
    const shell = read("components/WorkspaceShell.tsx");
    for (const piece of ['role="separator"', 'aria-orientation="vertical"', "aria-valuenow", "aria-valuemin", "aria-valuemax", "onPointerDown", "onKeyDown", "dragWidth(", "nudgeWidth(", "layout.left.open", "layout.right.open", "xl:w-(--column)", "setPointerCapture"]) {
      expect(shell).toContain(piece);
    }
    expect(shell).toContain('"Escape"');
  });

  it("remembers the layout per browser and routes the header toggles by screen width", () => {
    const chat = read("components/Chat.tsx");
    for (const piece of ["useLayout(", "useColumn(", "layoutStore.toggle(", "layoutStore.resize(", "rightColumn ?", "leftColumn ?"]) expect(chat).toContain(piece);
    expect(chat).toContain("panelVisible");
  });
});

describe("review fixes", () => {
  it("keeps a drag local to the shell and commits the width once, on release", () => {
    const shell = read("components/WorkspaceShell.tsx");
    for (const piece of ["const [dragging, setDragging]", "onDrag(side, latest)", "onDrop(side, latest)", "setDragging(null)", '"pointerup"']) expect(shell).toContain(piece);
    expect(shell).not.toMatch(/const move = [^\n]*onResize\(/);
  });
});

describe("the report in the panel", () => {
  it("shows the latest report with four downloads and Open, and the empty state", () => {
    const section = read("components/panel/ReportSection.tsx");
    for (const piece of ["{t.empty}", 'format: "md"', 'format: "html"', 'format: "docx"', 'format: "pdf"', "?format=${format}", "download", 'target="_blank"', "onExport(", "t.facts(report.version, report.sections.length, report.words)", "{texts.dashboard.downloads.open}"]) {
      expect(section).toContain(piece);
    }
    expect(en.dashboard.report.empty).toBe("Ask the assistant for a report and it appears here, with downloads.");
    expect(en.dashboard.report.facts(2, 8, 1500)).toBe("Version 2 · 8 sections · about 1500 words of narrative");
    expect(en.dashboard.downloads.open).toBe("Open");
    const panel = read("components/panel/DetailsPanel.tsx");
    for (const piece of ["<ReportSection", "title={t.sections.report}", "artifacts.report", "onExport"]) expect(panel).toContain(piece);
    const chat = read("components/Chat.tsx");
    expect(chat).toContain('kind: "export"');
    expect(chat).toContain("artifacts.report ? 1 : 0");
  });
});

describe("the report line in the conversation", () => {
  it("tells the participant the report is ready under the tool call, with the same downloads", () => {
    const line = read("components/ReportLine.tsx");
    for (const piece of ["t.readyLabel", "t.ready(", "<ReportDownloads", "onExport"]) expect(line).toContain(piece);
    expect(en.dashboard.report.ready(en.dashboard.report.readyLabel, "Measles in Nairobi", 2)).toBe("Report ready: Measles in Nairobi, version 2");
    const blocks = read("components/TurnBlocks.tsx");
    expect(blocks).toContain("<ReportLine");
    expect(blocks).toContain('block.payload.kind === "report"');
    expect(read("components/Turn.tsx")).toContain("onExport");
    const chat = read("components/Chat.tsx");
    expect(chat.match(/onExport=\{onExport\}/g)?.length ?? 0).toBeGreaterThanOrEqual(3);
  });
});

describe("review fixes (report)", () => {
  it("fetches Word and PDF so a 503 shows its message under the buttons for a minute, and keeps Markdown and HTML as plain links", () => {
    const section = read("components/panel/ReportSection.tsx");
    for (const piece of ["fetchReport(", "saveFile(", "60_000", 'role="status"', "<DownloadProblem", 'format === "md" || format === "html"']) expect(section).toContain(piece);
    // the file is handed to the browser by the helper a run's Starsim code shares (components/RunCode.tsx)
    expect(read("lib/client/download.ts")).toContain("createObjectURL");
    for (const piece of ["fetchReport(", "saveFile(", "60_000", "<DownloadProblem"]) expect(read("components/RunCode.tsx")).toContain(piece);
  });
});
