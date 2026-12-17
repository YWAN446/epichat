# EpiChat in other languages, stage 2 (the interface): Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every page a person works in, apart from the Researcher view and the tutorial, shows its labels and short sentences in English, Spanish, French or Simplified Chinese, with English unchanged.

**Architecture:** The catalogue of stage 1 grows by area files, one per part of the screen and language. Functions that build text take the catalogue as their first argument; components pass `useTexts()`, and the tools, the report and the downloaded code pass `en`. Before any of that, a test records what English says today (the pages, the tool results, the report, the script) and holds every later task to it.

**Tech Stack:** Next.js 16.3.8 (read `web/node_modules/next/dist/docs/` first, as `web/AGENTS.md` says), React 19.2, TypeScript 5, vitest 5, the platform's `Intl`. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-16-multi-language-design.md`, with its two "Found by … review" sections.

## Global Constraints

- English is unchanged: the same words on every page, and every tool result's `content`, `systemBlocks("en")`, the "About" block, the report, the downloaded script and `tests/fixtures/parity.json` byte-identical. The only English wording change is one table cell of `docs/docs.html` (Task 13).
- Codes `en`, `es`, `fr`, `zh`; `<html lang>` `en`, `es`, `fr`, `zh-Hans`. Register: Spanish "tú", no regional forms; French "vous"; Chinese 您, mainland terms.
- Numbers are written one way in every language: 12,345.6. Entries format a number with `commaInt` or `fmtValue` (`lib/sim/pyformat.ts`), never `${n}` or `toLocaleString`. Where English prints a bare number today (a run, a day, a version, a year), it stays bare.
- Dates go through `lib/i18n/dates.ts`.
- A sentence is one entry. No entry is lower-cased, cut, stripped or joined to another to make a sentence; a list ("a, b, c") is joined from whole items.
- What the assistant reads stays English. A builder's callers outside the screen pass `en` explicitly; no builder has a default language.
- Staying English in this stage, each marked by `useEnglish()` (Task 2): the agreement part of `/consent`; `/admin`; the tutorial; citations, titles and notes of the literature; messages of API routes and of the simulation service; stored notices and warnings; `calibrationNotes`; suggestion buttons (`DRAFTS`, `INTRO_QUESTIONS`, "Try next"); the message of "Use this value" and the text added by attached counts; disease, country and language names and the lists of the profile forms. Stage 3 takes the messages, the notes, the buttons and the names.
- `OFFERED_LANGUAGES` stays `en` in production. No database migration; stored rows are not rewritten.
- One pull request from branch `i18n-interface`. main is protected; the owner merges.
- From `web/`, before each commit that ends a task: `node node_modules/vitest/vitest.mjs run`, `node node_modules/typescript/bin/tsc --noEmit`, `node node_modules/eslint/bin/eslint.js lib tests app components`.

## Review Focus

1. **A run stored before today's fields** (no `by_age`, no `diagram`, an `effective_params` that no longer validates, an unknown tool name, source or parameter key): the page opens in every language and shows the raw name where it has no word for it; it never shows "undefined". Pinned in Tasks 5, 7, 8 and 9.
2. **A count of 0, 1, 2 or a million in each language** ("1 jour", "0 jour", "1.5 jour", "2 jours", "1,000,000 de personnes", "2 天"): the right form, with the number still written 12,345.6. Pinned in Tasks 2 and 6.
3. **A stale tab whose cookie names a language this account is not offered**: it does not reload each time it gets the focus. Pinned in Task 12.
4. **A half-written message, then a change of language**: the text is back in the box after the reload, in its own conversation only, once. Pinned in Task 12.
5. **A narrow phone with the longest words** (320 px, French, a researcher): nothing overlaps or runs off the edge, and the menu, Share and the Dashboard button can all be pressed. Pinned in Task 4, and looked at in a browser in Task 14.

## Decisions this plan makes

- **The report line of the assistant's block** (the design left it to this plan): until stage 4 the assistant is told to write a report in English unless the person asks for another language, and to say so in a sentence. The headings, the tables and the check of run numbers are English until then, so a report written in French would be half and half, and a wrong run number in it would pass unnoticed.
- **The tutorial is shown in English until stage 5**, whole, with one line in the person's language above it. Its steps quote the screen's labels and its recording matches the English buttons; a screen in another language would not have the words the steps point at.
- **The long notes under a fitted chart** (`calibrationNotes`) wait for stage 3, with the other run notes. The tiles, the charts' words and the one line that says what was fitted are in this stage.
- **Each task writes its three translations**, from the glossary of Task 3, because the compiler refuses a catalogue with a missing text. Task 14 then reads each language as a whole.

## File Structure

`web/lib/i18n/catalogue/en.ts` keeps the stage 1 areas and imports the new ones from `web/lib/i18n/catalogue/en/<area>.ts`; the same for `es`, `fr`, `zh`. Each area file exports one object named as the area. Areas: `common` (words used in several parts: "Run 3", "Days", "Loading the curve…", Save, Cancel, Retry, "(opens in a new tab)"), `chat`, `sidebar`, `share`, `dashboard`, `activity`, `quantities`, `interventions`, `parameters`, `data`, `charts`, `results`, `profile`, `firstSteps`.

New files outside the catalogue: `lib/i18n/{plural,marks,notes,textLanguage}.ts`, `lib/i18n/glossary/{es,fr,zh,index}.ts`, `components/i18n/useEnglish.ts`, `lib/client/{draftText,staleTab}.ts`.

Paths below are from `web/` unless they start with `docs/`.

---

### Task 1: Record what English says today

**Files:**
- Create: `tests/i18n/englishUnchanged.test.ts`, `tests/fixtures/english/` (one file per recording), `tests/helpers/screens.ts`

**Interfaces:**
- Produces: `screens(): Promise<Record<string, ReactNode>>` in `tests/helpers/screens.ts`, every screen of this stage by name, for this test and for Task 14; `recorded(name: string, text: string): void`, which compares with `tests/fixtures/english/<name>` and writes it when `WRITE_ENGLISH=1`.

No production code changes in this task.

- [ ] **Step 1: Write `recorded` and the recordings of what the assistant and the files get**, text compared whole:

```ts
it.each(TOOL_CALLS)("the assistant reads the same result of %s", async (name, call) => recorded(`tool-${name}.txt`, (await call()).content));
it("the assistant's instructions and the About block", …);   // system.txt, about.txt
it("the report, as Markdown and as HTML", …);                // report.md.txt, report.html.txt
it("the sources written into the downloaded script", …);     // script.txt
```

`TOOL_CALLS` uses `makeDeps` of `tests/tools/helpers.ts` and covers each place a tool uses a shared builder: `run_simulation` with `chart_views` (a run with hospital, Rt, by age, replicates and a diagram); `configure_simulation` with a country, an area, a fit, a calibration and a chosen reference; `fetch_demographics`, `fetch_health_system`, `fetch_vaccination_coverage` with the contact settings of a country; `lookup_disease`; `describe_parameters`; `write_report`. The report is the one of `tests/report/fixture.ts`; the About block is `lib/profile/about.ts` on a full profile.

- [ ] **Step 2: Write `screens()` and record each as static markup in English.** The chat page empty, with the tutorial offer, and with the recorded conversation (`loadRecording()` of `lib/tutorial/recording.ts`); the shared conversation of the same turns; `DetailsPanel` with every section open, for a run that has every chart view, interventions of every type, a calibration of cases and deaths, data of every source and a report; the same for a run stored without `by_age`, `diagram` and valid `effective_params`; every chart view of `Chart` and of `CompareRuns`; `ProfileSetup` new and completed; `ProfilePanel`; `ConsentForm` for each combination of `ask` and `member`; the `/consent` page taking part and not; `ShareDialog` with and without a link; the tutorial's first step. Mock as `tests/i18n/signInPage.test.ts` does. What a static render cannot reach (a closed section, a loaded list) is rendered through its inner component.

- [ ] **Step 3: Write the recordings, then run without the variable**

Run: `WRITE_ENGLISH=1 node node_modules/vitest/vitest.mjs run tests/i18n/englishUnchanged.test.ts`, then the same without the variable, twice.
Expected: PASS each time (no date, id or order that changes between runs), and no "undefined" in a recording.

- [ ] **Step 4: Show that it catches a change.** Change one word in `VIEW_LABELS` by hand, run, see `tool-run_simulation.txt` and a screen fail, undo.

- [ ] **Step 5: Commit** (`Tests: what English says today, on every page and to the assistant`). A later task rewrites a recording only where its text below says so.

### Task 2: The catalogue by areas, plurals, and the rules as tests

**Files:**
- Create: `lib/i18n/plural.ts`, `lib/i18n/marks.ts`, `lib/i18n/textLanguage.ts`, `components/i18n/useEnglish.ts`, `lib/i18n/catalogue/{en,es,fr,zh}/common.ts`, `tests/i18n/plural.test.ts`
- Modify: `lib/i18n/catalogue/{en,es,fr,zh}.ts`, `lib/i18n/examples.ts`, `lib/i18n/review.ts`, `components/i18n/placed.ts`
- Test: `tests/i18n/{catalogue,clientImports}.test.ts`, `tests/app/layout.test.ts`

**Interfaces:**
- Produces:
  - `Catalogue.locale: Locale`, so a builder that has the catalogue can reach dates and plurals; `reviewRows` leaves it out.
  - `plural(locale: Locale, n: number, forms: { one?: string; many?: string; other: string }): string`, by `Intl.PluralRules`; a class without a form takes `other`.
  - `useEnglish(): { lang?: "en" }`, to spread on an element whose text stays English: `{}` on an English page, so English markup does not change. `useWritten(): { lang?: "" }`, the same for text a person or the assistant wrote (its language is not known). Both are client hooks over `englishIn(locale)` and `writtenIn(locale)` of `lib/i18n/textLanguage.ts`, which the pages rendered on the server (`/consent`, `/profile`, `/s/[token]`, `/tutorial`) call themselves.
  - `MARK_OPEN`, `MARK_CLOSE` in `lib/i18n/marks.ts`; `placed.ts` and `review.ts` import them, so `lib` no longer imports from `components`.
  - `t.common.run(n: number)`: "Run 3", and each language's word for a run from Task 3's glossary; the other shared words as later tasks need them.

- [ ] **Step 1: Write the failing tests**

```ts
it("picks each language's form", () => {
  const days = { one: "jour", many: "de jours", other: "jours" };
  expect([0, 1, 1.5, 2, 1_000_000].map((n) => plural("fr", n, days))).toEqual(["jour", "jour", "jour", "jours", "de jours"]);
  expect([0, 1, 1.5, 2].map((n) => plural("en", n, { one: "day", other: "days" }))).toEqual(["days", "day", "days", "days"]);
  expect(plural("zh", 1, { other: "天" })).toBe("天");
});
```

In `catalogue.test.ts`, the generic `EXAMPLES` and `COUNTS` give way to `examplesFor(catalogueFor(locale))`, which the compiler already makes complete and which can hold a name beside a count:

```ts
it("write each text they are given once, and each number as commaInt or fmtValue writes it", …);
it("write a large count as 12,345", …); // each entry that takes a count, called with 12345
```

Two lists in `tests/helpers/i18n.ts`, keyed by entry, each item with its reason: `BARE_NUMBERS` (a run, a day, a version, a year) and `SPELLED_OUT` (an entry that writes "one" or leaves the count out for some value). An item that is no longer needed fails the test.

In `clientImports.test.ts`: `isClient` accepts a block comment before `"use client"`; a client file is followed through its value imports inside `web/`, so that one that reaches `catalogue/index` or a language file by any path fails. `LANGUAGE` also matches `catalogue/<code>/<area>`. In `layout.test.ts`, the dynamic imports are matched whatever their spacing and quotes.

- [ ] **Step 2: Run them.** Expected: FAIL (`plural` does not exist; a followed import is not seen).
- [ ] **Step 3: Implement.** Put the number rule at the top of `en.ts`: "An entry writes a number with commaInt or fmtValue, never as it is; a run, a day, a version and a year are bare, and are listed in BARE_NUMBERS." Stage 1's two raw entries (`resendCodeIn`, `passwordRules.length`) follow it.
- [ ] **Step 4: Run the whole suite, tsc, eslint.** Expected: PASS, with Task 1's recordings unchanged.
- [ ] **Step 5: Commit** (`The catalogue by areas, plurals by language, and one way to write a number in it`).

### Task 3: The glossaries, and a readers' page that says where a text appears

**Files:**
- Create: `lib/i18n/glossary/{es,fr,zh,index}.ts`, `lib/i18n/notes.ts`, `tests/i18n/glossary.test.ts`
- Modify: `app/admin/texts/page.tsx`, `app/admin/page.tsx`, `lib/i18n/review.ts`, `app/globals.css`, `lib/i18n/catalogue/{es,fr,zh}/common.ts`
- Test: also `tests/i18n/review.test.ts`

**Interfaces:**
- Produces: `type Term = { en: string; text: string; avoid?: string[]; note?: string }`; `GLOSSARIES: Record<Exclude<Locale, "en">, Term[]>`; `NOTES: Record<string, string>` (a key path or an area → where the text appears); the rows of `reviewRows` gain `note: string | null` (the entry's, else its area's).

The terms, the same list for the three languages: run, scenario, simulation, outbreak, epidemic, attack rate, peak, peak day, infected, infectious, exposed, susceptible, recovered, incidence, cumulative, disease death, case fatality, R₀, reproduction number (Rt), infectious period, incubation period, exposed period, immunity, waning, asymptomatic, presymptomatic, case, count, reporting rate, reporting delay, fit, calibration, interval, median, range, replicate, agent, agent-based model, compartmental model, population, age group, age structure, contact matrix, contact network, household, transmission rate, susceptibility, seeding, imported case, vaccination coverage, efficacy, vaccination campaign, routine vaccination, treatment, testing, isolation, contact reduction, behaviour response, baseline, infections averted, intervention, warning, source, citation, estimate; and the parts of the screen: Dashboard, "This conversation", Profile, Scenario, Data, Parameters, Runs, Report, Activity, the six stages.

- [ ] **Step 1: Write the failing test.** For each language: the same English terms in the same order; no empty text; for each term with `avoid`, no entry of that language's catalogue contains an avoided word, and the failure names the entry. Every area of the catalogue has a note.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Write the glossaries.** Terms as public-health agencies of each language write them (PAHO and Spain's health ministry; Santé publique France; China CDC), checked on the web where in doubt, with the source in `note`. "Run" as a noun and "fit" get one word each, kept everywhere. Where stage 1's catalogue disagrees with a term, the catalogue is changed.
- [ ] **Step 4: The readers' page.** A first table with the glossary; then the texts with a fourth column "Where it appears". Cells of a language use that language's fonts: in `globals.css`, the rule with the Chinese font list also sets `font-family: var(--font-serif)` on the element that carries the `lang` (today only the variable changes, and the column keeps the Latin list it inherited). The `/admin` pages carry `lang="en"` on their `main`. Tests: the page's markup for `zh` has the notes and the `lang` attributes; the rule is in `globals.css`.
- [ ] **Step 5: Whole suite, tsc, eslint; commit** (`A glossary for each language, and where each text appears on the readers' page`).

### Task 4: The frame: top bar, sidebar, message box, stages, sharing

**Files:**
- Create: `lib/i18n/catalogue/<code>/{chat,sidebar,share}.ts`, `tests/i18n/frame.test.ts`
- Modify: `components/{ChatHeader,LanguageMenu,AccountMenu,ConversationList,Composer,RecapBar,StageStrip,Suggestions,Welcome,ShareDialog,WorkspaceShell,SignOutButton,Chat}.tsx`, `lib/client/{conversations,share,drafts,welcome,attachCounts,turn}.ts`, `lib/i18n/dates.ts`
- Test: also the existing tests of these files

**Interfaces:**
- Consumes: `plural`, `useEnglish`, `t.common`.
- Produces: `dayLabel(t: Catalogue, iso: string, now: Date)`, `groupsFor(t, items, now)`, `describeShare(t, share)`, `requestShare(t, conversationId, send?)`, `revokeShare(t, conversationId, send?)`, `attachedNote(t, attached, name)`, `attachCounts(t, file, deps?)`. `STAGE_LABELS`, `STAGE_HINTS`, `WELCOME_HEADING`, `ATTACH_LABEL`, `INTERRUPTED`, `STOP_FAILED`, `STOP_SLOW` leave `lib/client` for `t.chat`. `Chat` keeps the note under its box as `{ kind: "stop_failed" | "stopped" | "attached"; text: string }`, so nothing compares a sentence.
- `shortDate(locale: Locale, date: Date, withYear: boolean): string` in `dates.ts`, in the browser's time zone: English exactly as today ("Sep 30", "Dec 25, 2025"); the others by `Intl` (`day: "numeric", month: "short"`).

- [ ] **Step 1: Write the failing tests.** In each of the three languages, every component listed renders with no English sentence of the new areas (the check of `signInPage.test.ts`); `dayLabel` gives today, yesterday, a date this year and one last year in each language; EpiChat's own chips (`DRAFTS`, `INTRO_QUESTIONS`) carry `lang="en"` outside English, and the assistant's carry `lang=""`.
- [ ] **Step 2: The top bar, test first.** Below 640 px: the language menu is a globe the size of the other icons, with the native select laid over it (the same accessible name and options); the Researcher view link is not in the bar, and the account menu has it for a researcher, at every width; the Dashboard button shows `t.header.dashboardShort` (en "Dashboard", es "Panel", fr "Tableau", zh "仪表板") and keeps the full name as its label. No button wraps or shrinks (`shrink-0 whitespace-nowrap`). In the recordings of the chat page only these classes, the globe and the short name's element may change; they are rewritten in this task.
- [ ] **Step 3: Move the texts, write the translations, run the suite.** A message of an API route shown as it is (a share, an attachment, a chat turn) is English and carries `useEnglish()`; EpiChat's own fallback sentence does not.
- [ ] **Step 4: Commit** (`The frame of the workspace in four languages, and a top bar that fits a phone`).

### Task 5: The Dashboard's frame, the steps of a reply, the downloads

**Files:**
- Create: `lib/i18n/catalogue/<code>/{dashboard,activity}.ts`
- Modify: `lib/client/{activity,toolLine,artifacts,turn,download}.ts`, `components/{ActivityLine,ToolLine,ReportLine,Turn,RunCode}.tsx`, `components/panel/{DetailsPanel,PanelTabs,ShowAll,Section,ActivitySection,ReportSection}.tsx`
- Test: `tests/client/{activity,toolLine,artifacts,turn,download,runCodeRender}.test.ts`

**Interfaces:**
- Produces: `summarizeActivity(t, blocks)`, `formatDuration(t, ms)`, `toolName(t, name): { icon: string; name: string }` (icon and words apart, so nothing cuts a label), `toolLine(t, name, payload, ok)`, `fetchReport(t, url, send?)`. `TurnProgress.status` becomes `"thinking" | { tool: string } | null`, and the page writes the words: `statusText(t, status)`. `ActivityItem` loses `label`: `deriveArtifacts` has no language, and the section names the step from `name`. `t.dashboard.sections: Record<DetailsSection, string>`.

- [ ] **Step 1: Write the failing tests.** In English, every sentence of `activity.test.ts` as it is. In French: one fetch and three, a failed step, a run with its time. A tool the catalogue has no word for shows its own name, in every language, in a line, as a status and as a failure. The section titles, the report's line of version, sections and words, and the failure of a download in each language.
- [ ] **Step 2: Implement; translate; whole suite; commit** (`The Dashboard's frame and the steps of a reply in four languages`). The `key: value` detail of a tool line is technical detail: `useEnglish()`. The four format names (Markdown, HTML, Word, PDF) are in `SHARED`.

### Task 6: Quantities, periods and interventions

**Files:**
- Create: `lib/i18n/catalogue/<code>/{quantities,interventions}.ts`, `tests/client/spans.test.ts`
- Modify: `lib/client/{format,spans}.ts`; every caller the compiler names (`lib/report/compose.ts`, `lib/sim/scriptSources.ts`, `lib/tools/*`, `components/**`)
- Test: also `tests/client/format.test.ts`

**Interfaces:**
- Produces, each with `t: Catalogue` first: `formatQuantity(t, value, unit?)`, `formatRange(t, min, max, unit?)`, `durationText(t, d)`, `importsText(t, perDay)`, `seedText(t, seed)`, `populationText(t, value, place, origin)`, `nationalNote(t, view, iso3)`, `networkLabel(t, n)`, `contactsSourceLabel(t, source)`, `fitText(t, target, value)`, `fitValueText(t, target, value)`, `ageStructure(t, value)`, `interventionLines(t, params)`, `interventionSpans(t, params, lastDay)`, `parameterLabel(t, name)`. `countryName(iso3)` and `sourceOfCitation` stay as they are.
- `windowText` returns the window without its comma, and the caller joins; the three `replace(/^, /, "")` go. A singular is a form in the catalogue, not a word with its last letter cut.

- [ ] **Step 1: Write the failing tests.** English: the existing sentences, plus a testing, an isolation and a treatment line each with an open window, a closed one, a single day and none. In each language: 0, 1, 1.5, 2 and 1,000,000 days and people; "gamma (sd 2.4)"; one line of every type of intervention with every optional part, with no English word and no "undefined".
- [ ] **Step 2: Implement.** Calls from the tools, the report and the script pass `en`.
- [ ] **Step 3: Whole suite; commit** (`Quantities, periods and interventions in four languages`). Task 1's tool, report and script recordings are unchanged.

### Task 7: The Scenario and Parameters sections

**Files:**
- Create: `lib/i18n/catalogue/<code>/parameters.ts`
- Modify: `lib/client/{parameters,format}.ts`, `lib/sim/{library,calibration}.ts`, `lib/report/compose.ts`, `components/panel/{ParametersSection,ScenarioSection,RunsSection}.tsx`
- Test: `tests/client/{parameters,parametersRender,populationRender}.test.ts`, `tests/report/compose.test.ts`

**Interfaces:**
- Produces: `type ParameterRowId` (a union of the spec rows' ids, with `` `library_${string}` ``) and `type ViewRowId`, so that `t.parameters.rows` and `t.parameters.scenario`, records over them, miss no label; `run_as` is renamed `solver`, and the report's `ran_as` stays. `parameterGroups(t, params, sources?, references?)`, `parameterTable(t, runs)`, `configurationRows(t, …)`, `scenarioRows(t, …)`, `populationRow(t, view)`, `defaultRows(t, params): { id: ParameterRowId; label: string; value: string }[]`, `libraryValueText(t, model, p)`, `calibrationSetting(t, c)`, `periodWord(t, days, plural)`; `t.parameters.sourceTags`, `t.parameters.solvers`.
- `ParameterGrid.columns` and a grid row's first cell become `{ id: string; label: string }`, used as the React keys. A group has `about` ("disease parameters", for the screen reader's "Show all"), an entry of its own in place of the lower-cased title.
- The names of a library model's parameters are in `t.parameters.library` by name (the 12 of `data/library_models.json`); one that is not there shows the file's English label.

- [ ] **Step 1: Write the failing tests.** Every row of every model and network in each language, with no English sentence; a library run; the two grids; two rows that have the same label in one language are both shown; a source tag in each language; stored parameters that no longer validate give the sentence that says so. The report's table in English is as before.
- [ ] **Step 2: Implement; translate; whole suite; commit** (`The scenario and its parameters in four languages`).

Warnings stored with a configuration are English text: `useEnglish()` on their list.

### Task 8: The Data section and the literature

**Files:**
- Create: `lib/i18n/catalogue/<code>/data.ts`
- Modify: `lib/client/{format,references}.ts`, `components/panel/{DataSection,LiteratureTable,ReferenceList}.tsx`; callers in `lib/tools/chosenReference.ts`, `lib/sim/scriptSources.ts`, `lib/report/compose.ts`
- Test: `tests/client/{format,references,referenceRender}.test.ts`

**Interfaces:**
- Produces: `describeField(t, key, value): { label: string; value: string }`, with the source labels, the labels and units of `FIELDS`, the vaccines, the levers and the age sources in `t.data`; `referenceValue(t, ref, unit?)`, `referenceMeta(t, ref)`, `referenceButtonLabel(t, summary)`. `referenceMessage(parameter, index, ref, unit?, disease?)` keeps its signature and writes English with `en`: the assistant is told to recognise that sentence.
- A vaccine's coverage is an entry that takes the vaccine's name, and "… fitted to …" an entry that takes both names, so a language orders them its own way.

- [ ] **Step 1: Write the failing tests.** Every key of `FIELDS`, each vaccine, a fitted lever, a chosen reference, a fit, a calibration set and ended, interventions set and removed, and an unknown key and source (their own names, in words), in each language; "Use this value" sends the English sentence in every language.
- [ ] **Step 2: Implement; translate; whole suite; commit** (`The data and the literature in four languages`).

### Task 9: The charts, the comparison and the diagram

**Files:**
- Create: `lib/i18n/catalogue/<code>/charts.ts`
- Modify: `lib/client/{chart,compare,byAge,diagram}.ts`, `components/{Chart,ModelDiagram,ByAgeTable,RunSummary}.tsx`, `components/panel/{RunsSection,CompareRuns}.tsx`, `lib/tools/runSimulation.ts`, `lib/report/compose.ts`
- Test: `tests/client/{chart,chartRender,viz,viz2,runsRender}.test.ts`

**Interfaces:**
- Produces: `seriesFor(t, view, series, ageGroups?)`, `ageLines(t, series, ageGroups?, max?)`, `runViews(t, series, stats, all)`, `compareLines(t, view, runs)`, `compareSpans(t, runs)`, `rtNote(t, missing)`, `rtNotes(t, runs): { index: number; text: string }[]`, `byAgeRows(t, ages, repeats): { columns: { id: string; label: string }[]; rows: string[][] }`, `byAgeNote(t, ages, repeats, shownRun?)`, `layoutDiagram(t, diagram)`, `flowWords(t, flow)`; `t.charts.views: Record<ChartView, string>`, `t.charts.compareViews`, `t.charts.modelDiagram`. Flow names are translated by Starsim's name; one the catalogue does not have is shown as it is.
- `run_simulation` passes `en` to `runViews`, so `chart_views` stays English.

- [ ] **Step 1: Write the failing tests.** Each view's lines, legend, bands and readout in each language; the comparison with an averted total above and below zero; the reasons a run has no Rt, and a reason the page does not know; the by-age table keyed by id; a run with no diagram, no ages and no series in each language; the hospital beds are still found by the English description, and their label is in the page's language.
- [ ] **Step 2: Implement; translate; whole suite; commit** (`The charts and the comparison of runs in four languages`). Repairs, data sources and warnings of a run carry `useEnglish()`; the line "interventions" among a run's parameters uses Task 6's names.

### Task 10: The tiles and the line of a fit

**Files:**
- Create: `lib/i18n/catalogue/<code>/results.ts`
- Modify: `lib/sim/{headline,calibration}.ts`, `components/{RunSummary,FitChart}.tsx`, `lib/report/compose.ts`, `lib/tools/{runSimulation,configureSimulation}.ts`
- Test: `tests/sim/headline.test.ts`, `tests/tools/calibration.test.ts`

**Interfaces:**
- Produces: `headline(t, stats, attackRatePct, fallback?, peoplePerAgent?, unfinished?)`, `posteriorNote(t, p)`, `posteriorBrackets(t, p)`, `runScale(t, solver, peoplePerAgent)`, `replicateNote(t, s)`, `fittedSeries(t, c)`, `calibrationText(t, c)`, `fittedR0Text(t, c)`; `t.results.tiles: Record<HeadlineId, { label: string; soFar: string }>` (the "so far" label is its own entry). `calibrationNotes(c)` and `calibrationTold(c)` keep their signatures and stay English; the notes carry `useEnglish()`.

- [ ] **Step 1: Write the failing tests.** Every case of `headline.test.ts` in English as today, and in each language: replicates with none, some, all but one and all died out; an unfinished run, rising and in its tail; a fitted run whose band holds each combination of fitted values; a fit of cases, of deaths and of both, with one and with three other values fitted (the "and" of a list by `Intl.ListFormat` outside English; English keeps its own).
- [ ] **Step 2: Implement; translate; whole suite; commit** (`A run's numbers and its fit in four languages`).

### Task 11: The first steps, the profile, the shared page, and the tutorial's English

**Files:**
- Create: `lib/i18n/catalogue/<code>/{profile,firstSteps}.ts`
- Modify: `app/consent/page.tsx`, `app/profile/page.tsx`, `app/s/[token]/page.tsx`, `app/tutorial/page.tsx`, `components/{ConsentForm,ProfileSetup,SharedConversation}.tsx`, `components/panel/ProfilePanel.tsx`, `lib/client/profile.ts`, `lib/signIn/humanCheck.ts`, `components/signIn/HumanCheck.tsx`
- Test: `tests/app/{firstSteps,profile,share,pages}.test.ts`, `tests/i18n/signInPage.test.ts`, `tests/client/profile.test.ts`

**Interfaces:**
- Produces: `t.profile.{roles,experiences,goals,resultsPrefs,memoryKinds}` by the enums' values. `ROLE_LABELS` and the others stay in `lib/enums.ts` for the About block; a test holds the English entries equal to them. `memoryAddedLine(t, memory)`; `patchProfile(t, …)` and the other requests give `t.profile.saveFailed`. `widgetOptions(siteKey, handlers, locale)` sets the human check's `language` (the codes confirmed in Cloudflare's Turnstile documentation).
- The language menu on `/consent`, `/profile` and `/s/[token]`, placed as on the sign-in page and shown under the same rule. The shared page offers only the public languages (it has no account).

- [ ] **Step 1: The agreement stays English, test first.** For each language and each combination of `ask` and `member`, the agreement part of `/consent` (the terms, the boxes, the study, every button, the hints and the errors) sits in an element with `lang="en"` and is, apart from that, byte for byte the English one; above it stands `t.legal.englishOnly` in the page's language, and on an English page neither is there. The page's own frame ("Before you start", "Signed in as", "Sign out", "Back to the chat") is translated. For someone who has finished the first steps, the line saying whether they take part, the consent text, the button and the line on what they agreed to are the agreement part.
- [ ] **Step 2: The questionnaire and the Profile tab.** Labels, notes, choices, problems and dates are translated. The three lists (diseases, countries, languages) keep their English names, with `lang="en"` on each `datalist`, and what is sent does not change. Tests: in each language the form sends the same body as in English; the menu never changes a stored "Preferred language".
- [ ] **Step 3: The shared conversation** in the reader's language, its dates too. The words of a person or the assistant carry `useWritten()`, there and in the chat.
- [ ] **Step 4: The tutorial in English.** The page wraps its workspace in `EnTexts` and `lang="en"`, passes it no languages (so it has no menu), and outside English shows one line above it in the person's language: "The tutorial is in English for now." Test: in French the workspace's markup is the English recording, and the line is French.
- [ ] **Step 5: Whole suite; commit** (`The first steps, the profile and shared conversations in four languages; the agreement stays in English and says so`).

### Task 12: Changing the language without losing anything

**Files:**
- Create: `lib/client/draftText.ts`, `lib/client/staleTab.ts`, `tests/client/{draftText,staleTab}.test.ts`
- Modify: `components/{LanguageMenu,Chat,ChatHeader}.tsx`

**Interfaces:**
- Produces: `keepDraft(conversationId: string | null, text: string, store?: Storage): void`; `takeDraft(conversationId: string | null, store?: Storage): string`, which removes it; `staleLanguage(input: { cookie: string | undefined; page: Locale; offered: Locale[]; busy: boolean }): boolean`. `LanguageMenu` gains `onBeforeReload?: () => void`.

- [ ] **Step 1: Write the failing tests**

```ts
expect(staleLanguage({ cookie: "fr", page: "en", offered: ["en", "fr"], busy: false })).toBe(true);
expect(staleLanguage({ cookie: "fr", page: "en", offered: ["en", "fr"], busy: true })).toBe(false);   // a reply is running
expect(staleLanguage({ cookie: "fr", page: "en", offered: ["en"], busy: false })).toBe(false);         // not offered: a reload would change nothing, every time
expect(staleLanguage({ cookie: undefined, page: "es", offered: ["en", "es"], busy: false })).toBe(false);
expect(staleLanguage({ cookie: "xx", page: "en", offered: ["en", "fr"], busy: false })).toBe(false);
```

A draft kept for one conversation is not given to another, and is given once; a store that throws (a private window) loses the draft and nothing else.

- [ ] **Step 2: Implement.** `sessionStorage`, one key. `Chat` keeps the draft before the menu's reload and before its own, takes it after mounting (so the server's markup matches), and checks `staleLanguage` when the tab becomes visible or gets the focus; `busy` is what disables the menu.
- [ ] **Step 3: Whole suite; commit** (`A change of language keeps the message being written, and reaches the other open tabs`).

### Task 13: What the assistant is told about the screen

**Files:**
- Modify: `lib/chat/prompt.ts`, `docs/docs.html:462`, `web/docs/DEPLOY.md`, the design document
- Test: `tests/chat/prompt.test.ts`

- [ ] **Step 1: Write the failing tests.** `languageBlock("en")` is null and `systemBlocks("en")` is the recording of Task 1. For each other language the block holds, read from the catalogue: the Dashboard, its two tabs, its six sections, the six stages, every chart view and "Model diagram", "Download Starsim code" and "Use this value", each as `"<English>" is "<shown>"`; the word for a run, as `t.common.run(3)`; and not the line "Write a report in <language>, every section of it".
- [ ] **Step 2: Implement.** Added above the list: "These instructions and the tool results name the parts of the screen in English. The person sees the names below: use those when you name a part of the screen." The report line becomes: "Write a report in English, every section of it, unless the person asks for another language: its headings and tables are in English for now. Say so in one sentence when you offer or write one." In a report a run is "Run 3"; in a reply it is the language's word.
- [ ] **Step 3: The website and the checklist.** `docs/docs.html:462`: "Replies in that language; the app's own labels stay in English" becomes "Replies in that language; the app's own labels are in English, or in a language its menu offers" (true before and after a language is offered; the owner approves it through the pull request). `web/docs/DEPLOY.md`: what to do before adding a language to `OFFERED_LANGUAGES` (its reader has approved the readers' page; stages 3 to 5 are done, or the owner has decided not to wait for them; the language was tried on production with a researcher account).
- [ ] **Step 4: Mark this stage's items done in the design's two "Found by" lists, and put what is left under the stage that takes it; whole suite; commit** (`The assistant names the screen as the person sees it`).

### Task 14: Each language read as a whole

**Files:**
- Create: `tests/i18n/pagesInLanguages.test.ts`
- Modify: any catalogue file; a component only where the test finds a hard-coded word

- [ ] **Step 1: Write the test, over `screens()` of Task 1.** For each language and screen, after taking out the elements with `lang="en"` or `lang=""` and their contents:
  - no English entry of the catalogue, nor the fixed words of one, is shown (text, `aria-label`, `title`, `placeholder`);
  - in Chinese, no word of three or more Latin letters is left, outside a list in the test of names that are the same everywhere (EpiChat, Starsim, SEIR, Prem, WPP, UNICEF, Word, PDF, the disease and country names of the fixtures), each with its reason. This finds a word that never reached the catalogue;
  - no "undefined", "NaN" or "[object".
- [ ] **Step 2: Run it; fix what it finds.**
- [ ] **Step 3: One reading per language**, by a fresh reader each, from the readers' rows printed to a file: the glossary kept, one word for one thing, register, plurals, gender and number, a length that fits its button, the meaning against the English. Corrections go into the catalogue; doubts go into a list for the owner's fluent readers, in the pull request's text.
- [ ] **Step 4: Whole suite, tsc, eslint, `node node_modules/next/dist/bin/next build`; commit** (`Each language read as a whole, and a test that finds English left on a page`).
- [ ] **Step 5: Look at it in a browser** (the controller, on a local production build with `OFFERED_LANGUAGES=en,es,fr,zh`; signing in is the owner's, so the pages behind it are looked at on production after the merge, with the researcher account, as in stage 1):
  - the top bar at 320, 360, 390 and 430 px in each language, for a researcher and for anyone else, with Share shown;
  - the Dashboard, every section and chart view, in each language;
  - a slow connection (Chrome's "Slow 4G"): the first page shown is in its language, and pressing or typing before the page is ready does not blank it or change its language;
  - a change of language with text in the box, and a second tab left open;
  - `OFFERED_LANGUAGES=en`: no menu anywhere, and English as it is on production.
