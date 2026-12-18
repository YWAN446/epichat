# EpiChat in other languages, stage 4 (the report): Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A report written on a Spanish, French or Chinese page is in that language from its title line to its appendix, in all four downloads (Markdown, HTML, Word, PDF), and an English report is what it is today, byte for byte.

**Architecture:** `composeReport` takes the catalogue of the language the report is written in, as every text builder has since stage 2; the fixed words of a report become a catalogue area `report`. The document says its language (`ReportDocument.language`, already stored in `reports.language`), and every renderer reads its few own words from the catalogue of that language, so a stored report keeps its language whatever page it is opened from. The Python renderer (`sim/report_render.py`) has no words of its own left: the document carries them. The check of run numbers reads the word for a numbered run in all four languages.

**Tech Stack:** Next.js 16.3.8 (read `web/node_modules/next/dist/docs/` first, as `web/AGENTS.md` says), React 19.2, TypeScript 5, vitest 5; the simulation service in Python 3.12 (FastAPI, matplotlib, python-docx, reportlab), deployed with the web app as a Vercel service. No new npm or pip dependency. One font file is added (Task 7), if the owner agrees.

**Spec:** `docs/superpowers/specs/2026-12-16-multi-language-design.md`: "The report" under "What a person sees", "Fonts", stage 4 in the list of stages, and the "Stage 4 (the report)" items of "Found by stage 0's review" and "Decided in stage 3". The owner asked for this stage on 2026-12-18 ("Start stage 4").

## Global Constraints

- English is unchanged, byte for byte: the document `composeReport` returns for an English page, `renderMarkdown` and `renderHtml` of it, every tool result's `content`, `systemBlocks` for an account that is offered one language and for an English page with the menu, the `Content-Disposition` of a title in ASCII, and what the Python renderer draws for a document stored before this stage. No exception is planned: a change to an English recording is a finding, to be reported, not rewritten.
- What the assistant reads stays English: `write_report`'s `content`, its refusals (`REPORT NOT READY…`, `REPORT NOT WRITTEN…`, `REPORT NOT SAVED…`), the instructions. No builder has a default language: callers pass `en` or the person's catalogue.
- A report is in one language: the language of the page at the moment it is written. A stored report is never rewritten or re-composed: it renders from its stored document, in its own language, from any page. A document without `language`, or with `"en"`, is English.
- A sentence is one entry. No sentence is joined from pieces of sentences; a list is joined from whole items by the catalogue's own list rule. A sentence is never half in English: where a part cannot be translated (a check the catalogue does not know), the whole sentence is the English one.
- Codes `en`, `es`, `fr`, `zh`. Register: Spanish "tú" where a person is addressed, Latin America's Spanish, no regional forms; French "vous"; Chinese 您, mainland terms. A report addresses nobody: impersonal sentences. The glossaries (`web/lib/i18n/glossary/`) bind; a numbered run is `common.run(n)` ("Simulación 3", "Simulation 3", "第 3 次运行").
- French has a no-break space (U+00A0) before : ; ! ? % and inside « »; Spanish before %. The catalogue-wide tests of stage 3 hold this for the new area too.
- Numbers are written one way in every language: 12,345.6, through `commaInt` or `fmtValue`. Dates go through `lib/i18n/dates.ts` (`longDate`).
- Staying English inside a report, by decision: the assistant's own words when it wrote them in English; citations and the "Consensus source" of the literature; the names of data sources; Starsim's statement of a rate or duration ("gamma(mean 12 days, std 3.5 days)"); a repair's error and its field names; "EpiChat", "Starsim", version numbers. Staying English elsewhere: the tutorial and its practice report (stage 5), `/admin`, the agreement part of `/consent`, the terms and the privacy notice.
- `OFFERED_LANGUAGES` stays `en` in production. No database migration: `reports.language` exists.
- One pull request from branch `i18n-report`. main is protected; the owner merges.
- From `web/`, before each commit that ends a task: `node node_modules/vitest/vitest.mjs run` (the whole suite pinned to the efficiency cores with `--testTimeout 60000 --hookTimeout 60000`), `node node_modules/typescript/bin/tsc --noEmit`, `node node_modules/eslint/bin/eslint.js lib tests app components`. From the repository's root: `.venv/Scripts/python.exe -m pytest tests/test_readme.py -q`, and, when `sim/` changes, `.venv/Scripts/python.exe -m pytest sim/tests -q`.

## Review Focus

1. **A report stored in one language, opened from a page in another**: its Markdown, HTML, Word and PDF are in the report's language, whole; the Dashboard shows its title and section list marked with the report's language; nothing is re-composed. Pinned in Task 4.
2. **A report stored before this stage**: no `language` beyond `"en"`, no words for the two-column tables in its document; every download is what it was. Pinned in Tasks 1, 3 and 7.
3. **A run number in the narrative that the tables do not cover, written in Spanish, French or Chinese** ("Simulaciones 2 y 5", "les simulations 3 à 5", "第 2 和第 5 次运行"), also in a narrative on an English page; and a number after the word that is a count, not a run ("una simulación de 30 días", "第 3 次运行了 200 次"). Pinned in Task 5.
4. **A title with no Latin letter** ("肯尼亚麻疹疫情"), and one with accents ("Sarampión en Kenia"): the download has a usable file name in every browser, and the header is valid. Pinned in Task 6.
5. **A Chinese report as PDF and Word**: no empty box in a figure's axis, legend or a diagram's boxes; a long Chinese label stays inside its box. Pinned in Task 7.

## Decisions this plan makes

- **The report's language is the page's, and the document carries it.** The panel and the conversation's line show a report's title and headings in the report's language, marked (`storedIn`), as stage 3 does for stored notes.
- **On an English page the instructions are unchanged**: a person who writes in Spanish on an English page still gets the assistant's sections in Spanish under English headings, as today. On a page in another language the assistant is told to write every section in that language.
- **The check of run numbers reads all four languages every time**, whatever the report's language, because the narrative can be in any of them.
- **Only the titles of checks a report can show are translated**: those of severity "warning" (the report prints no other). A test reads `epichat/sim/diagnostics.py` and fails when a warning check has no title in the catalogue. The design said 15 ids; the other titles reach no page.
- **The Python renderer learns no language.** The headers of a two-column table travel in the document (`keyValues.columns`); an older document without them gets "Setting" and "Value", as today.
- **Chinese in the figures of Word and PDF needs a font file**, because the figures are pictures drawn by matplotlib, whose own font has no Chinese. The plan adds a subset of Noto Sans SC (SIL Open Font License) to `sim/fonts/`. This is the owner's decision (a third-party file in a public repository, downloaded once); until it is made, Task 7 builds everything else and leaves the figures of a Chinese report with English labels, whole.
- **The PDF's text keeps the font it uses today for Chinese** (reportlab's built-in STSong-Light, which the reader's PDF viewer supplies). Embedding a font in the PDF is not in this stage.

## File Structure

New catalogue area `report` (`web/lib/i18n/catalogue/<code>/report.ts`, with its examples and notes in `lib/i18n/examples.ts` and `lib/i18n/notes.ts`).

Changed: `lib/report/compose.ts`, `document.ts`, `markdown.ts`, `html.ts`; `lib/tools/writeReport.ts`; `lib/sim/headline.ts`; `lib/i18n/dates.ts`; `lib/chat/prompt.ts`; `components/panel/ReportSection.tsx`, `components/ReportLine.tsx`; `app/api/reports/[id]/route.ts`; `sim/report_render.py`. New: `lib/report/fileName.ts`, `sim/fonts/` (Task 7).

Paths below are from `web/` unless they start with `sim/`, `epichat/`, `docs/` or `tests/test_`.

---

### Task 1: Record every sentence a report can hold, in English

**Files:**
- Modify: `tests/report/fixture.ts`, `tests/helpers/screens.ts`, `tests/i18n/englishUnchanged.test.ts`
- Create: files in `tests/fixtures/english/`

**Interfaces:**
- Produces: recordings every later task is held to; `tests/report/fixture.ts` exports `everyBranch(): ComposeInput[]`.

No production code changes in this task.

- [ ] **Step 1: Write `everyBranch()`**: inputs that between them reach every fixed sentence of `lib/report/compose.ts`. At least: one run and several; a baseline with and without interventions; a difference of zero, of one day, with and without a share; repeat infections in every run and in some; hospital columns; each of the five "delivered" columns; a warning check of each id that `diagnostics.py` gives severity "warning", and an unfinished run both "rising" and not; runs stored before 7 December 2026 mixed with later ones; a fit's posterior; replicates with none, some and all died out, with and without a median; a band of replicates, of a fit, and of both; intervention spans; cumulative and Rt figures, Rt missing for a run; a calibration to cases and to deaths with every branch of `calibrationNotes` already recorded in stage 3 left alone; by age; a run without a curve; an area with its own population; a fit to one number; data sources of each kind and none; a web value; a diagram too large to draw; repairs; a seed that ran as one agent and as several; the literature table with each status; Starsim versions that agree, differ and are missing; no decisions and no recap; a title given and not.
- [ ] **Step 2: Record** for each input `report-branch-<name>.json.txt` (the document, `JSON.stringify(doc, null, 1)`), and for three of them the Markdown and the HTML. A test counts the template strings and string literals of `compose.ts` that hold a letter and says in its comment how many there are and that each is reached; a sentence no input reaches is listed by name with the reason.
- [ ] **Step 3: Record `report-words.txt`**: `namedRuns` for forty texts (every list form, every unit of `NOT_A_RUN`, numbers above the highest run), `wordCount` for five narratives, `slugOf` and the `Content-Disposition` header for eight titles, the three refusals and the success `content` of `write_report`, and `systemBlocks` for an English page with the menu.
- [ ] **Step 4: Run twice**, once with `WRITE_ENGLISH=1` and once without: `node node_modules/vitest/vitest.mjs run tests/i18n/englishUnchanged.test.ts`. Expected the second time: PASS. `git diff --stat` shows no change to a recording that existed.
- [ ] **Step 5: Commit** `Tests: record every sentence of a report in English`

### Task 2: The results of a report in the catalogue

**Files:**
- Create: `lib/i18n/catalogue/{en,es,fr,zh}/report.ts`; entries in `lib/i18n/examples.ts`, `lib/i18n/notes.ts`, `lib/i18n/glossary/*.ts`
- Modify: `lib/report/compose.ts`, `lib/sim/headline.ts`, `lib/tools/writeReport.ts` (the call only), `tests/report/*.test.ts`
- Test: `tests/report/compose.test.ts`, `tests/report/reportInLanguages.test.ts` (new)

**Interfaces:**
- Consumes: Task 1's recordings.
- Produces: `composeReport(input: ComposeInput, now: Date, t: Catalogue): ReportDocument`; `runLabels(t: Catalogue, runs: ReportRun[]): string[]`; `t.report.results.*`; `t.report.list(items: string[]): string` (the language's "a, b and c"); `soFarCells(run diagnostics): HeadlineId[]` exported once from `lib/sim/headline.ts` and used by both callers (the design's duplicate).

- [ ] **Step 1: Write the failing tests.** (a) `composeReport(input, now, en)` equals each recording of Task 1. (b) For `es`, `fr`, `zh` and every input of `everyBranch()`: the results section holds no sentence of the English catalogue outside the texts this plan leaves English; every number of the English document is in the translated one, in the same block; every block kind and order is the same.
- [ ] **Step 2: Run** `node node_modules/vitest/vitest.mjs run tests/report`. Expected: FAIL (no third argument, no `report` area).
- [ ] **Step 3: Move the results section's words to `t.report.results`**: the captions and columns of "Results by run" and of the differences ("same day", "no change", "points of attack rate"), "so far", every note (`warningOn`, `endedEarly`, `olderRuns`, `posterior`, `medians`, `diedOut`, `noCurve`), the three figure captions with their axis labels and "Shaded:", the fitted figures, the by-age caption. Each sentence with a count takes the count and chooses its form itself (plural.ts); a list of runs is `t.report.list(runs.map(t.common.run))`. Every `en` passed to a builder inside `results` becomes `t`.
- [ ] **Step 4: Translate** the area into `es`, `fr`, `zh` with the glossaries; add each entry's example and reader's note.
- [ ] **Step 5: The titles of the checks.** `t.report.checks: Record<WarningCheckId, (evidence) => string>` for each check of severity "warning" in `epichat/sim/diagnostics.py`, written as the middle of `warningOn` reads in that language (no lower-casing of a title in code). A check the catalogue does not know gives the whole note in English, from `en`, with the service's title. Test: reads `diagnostics.py` as text and fails when a `Diagnostic("<id>", "warning", …)` has no entry and is not in `NOTED`.
- [ ] **Step 6: Run** the tests of Step 1, then the whole suite, tsc, eslint. Expected: PASS; no English recording changed.
- [ ] **Step 7: Commit** `The results of a report follow the report's language`

### Task 3: The rest of the document, and the renderers' own words

**Files:**
- Modify: `lib/report/compose.ts`, `lib/report/document.ts`, `lib/report/markdown.ts`, `lib/report/html.ts`, `lib/i18n/catalogue/*/report.ts`, `lib/i18n/dates.ts`, `lib/i18n/examples.ts`, `lib/i18n/notes.ts`
- Test: `tests/report/reportInLanguages.test.ts`, `tests/report/markdown.test.ts`, `tests/report/html.test.ts`

**Interfaces:**
- Consumes: `composeReport(input, now, t)` of Task 2.
- Produces: `t.report.sections: Record<SectionId, string>` (replaces `SECTION_HEADINGS`, which is removed); `t.report.{title, subtitle, modelled, structure, appendix, decisions, renderers}`; `ReportBlock` `keyValues` gains `columns?: [string, string]`; `ReportDocument.language` set from `t.locale` (every catalogue carries its code); `renderMarkdown(doc)` and `renderHtml(doc)` keep their signatures and read `catalogueFor(languageOf(doc))`, where `languageOf(doc: { language?: string }): Locale` (exported from `lib/report/document.ts`) gives `en` for a missing or unknown code.

- [ ] **Step 1: Write the failing tests.** The checks of Task 2, Step 1 (b) for the whole document. `renderMarkdown` and `renderHtml` of a Spanish, a French and a Chinese document hold none of "Setting", "Value", "Figure:", "Diagram:", "The chart is in", "The drawing is in"; of an English document, and of a document of Task 1's recordings with `columns` removed, they are byte for byte the recordings. `<html lang>` is `es`, `fr` or `zh-Hans`, and `en` as recorded.
- [ ] **Step 2: Run** `node node_modules/vitest/vitest.mjs run tests/report`. Expected: FAIL.
- [ ] **Step 3: Move the words**: the default title (`scenarioTitle(t, scenario, name)`: one entry per shape, with and without a place, a model and a duration; the disease by `diseaseName` through `t.names`), the subtitle with `longDate(t.locale, now)`, "What was modelled" (the rows' words "not named", "not set", "(approx.)", the fit and calibration rows, "Data sources" and its columns, "Literature", "Web", the two "No real data was fetched" paragraphs), the diagram's caption and the structure table, the appendix ("Effective parameters", "asked; ran as … agents, about … people", "Repairs", "Literature parameters" with `t.data.literature.status`, "Report format", "not recorded"), "The conversation recorded no decisions.", and the national note. `rows.splice(3, 0, …)` becomes an insertion after the row with id `country` (or `model` when there is none), and the comparison with "—" becomes a test of the row's value being absent.
- [ ] **Step 4: The renderers.** `compose` writes `columns: [t.report.renderers.setting, t.report.renderers.value]` on every `keyValues` block of a report that is not English (an English document stays as recorded, without the field). `markdown.ts` takes the two headers from the block, else from the catalogue of the document's language; its figure and diagram lines are `t.report.renderers.figure(caption)` and `.diagram(caption)`. `html.ts`: for `zh`, the page's Chinese serif fonts (`app/globals.css`, `:lang(zh-Hans)`: "Songti SC", "Noto Serif CJK SC", "Source Han Serif SC", SimSun) follow Georgia, and `<html lang>` is the tag the pages use (`zh-Hans`); for the other three it is the code.
- [ ] **Step 5: Tidy `lib/i18n/dates.ts`**: one options object for the four long formats.
- [ ] **Step 6: Translate, add examples and notes, run** everything. Expected: PASS; no English recording changed.
- [ ] **Step 7: Commit** `A report's title line, tables and appendix follow its language`

### Task 4: A report keeps its language, on every page

**Files:**
- Modify: `lib/tools/writeReport.ts`, `lib/report/document.ts`, `components/panel/ReportSection.tsx`, `components/ReportLine.tsx`, `lib/i18n/catalogue/*/dashboard.ts`, `tests/helpers/screens.ts`
- Test: `tests/tools/writeReport.test.ts`, `tests/i18n/dashboard.test.ts`, `tests/i18n/pagesInLanguages.test.ts`

**Interfaces:**
- Consumes: Tasks 2 and 3.
- Produces: `writeReport` composes with `deps.texts`; `ReportPayload` gains `language?: Locale` (absent means English) and its `sections[].heading` are in that language; `wordCount(narrative): { count: number; unit: "words" | "characters" }` (characters when more than half of what it counts is Han; each Han character is one, each run of other letters or digits one); `ReportPayload.words` stays the count and gains `unit?: "characters"`; `t.dashboard.report.facts(version, sections, count, unit)`.

- [ ] **Step 1: Write the failing tests.** On a Spanish page `write_report` stores `language: "es"` in the row, the document and the payload, and its `content` is the English recording of Task 1 with the Spanish title. The Dashboard on an English page shows that report's title and headings with `lang="es"`; on a Spanish page, unmarked; an older payload (no `language`) on a Spanish page shows `lang="en"`. `wordCount` of a Chinese narrative counts characters, of a Spanish one words, of the English recordings what it did. `facts` says "characters" in the page's language for a Chinese report.
- [ ] **Step 2: Run** those tests. Expected: FAIL.
- [ ] **Step 3: Implement.** The panel and the line mark with `storedIn(page, payload.language)` (stage 3's helper); `ReportSection` drops its comment that headings are English.
- [ ] **Step 4: `pagesInLanguages.test.ts`**: the conversation made in the page's language now has its report in that language; the `KEPT` entry "A report's headings and its line: English until stage 4" and the entry for the titles of a run's automatic checks are removed; the tutorial's practice report stays listed (stage 5).
- [ ] **Step 5: Run** the whole suite, tsc, eslint. Expected: PASS; no English recording changed.
- [ ] **Step 6: Commit** `A report is written in the page's language and keeps it`

### Task 5: Run numbers in four languages, and what the assistant is told

**Files:**
- Modify: `lib/tools/writeReport.ts`, `lib/chat/prompt.ts`, `lib/i18n/catalogue/*/common.ts` (only if a form is missing)
- Test: `tests/tools/writeReport.test.ts` (where `namedRuns` is tested today), `tests/chat/prompt.test.ts`

**Interfaces:**
- Produces: `namedRuns(text: string, highest: number): number[]` keeps its signature and reads every language; the language block's two report lines change.

- [ ] **Step 1: Write the failing tests.** English: every case of Task 1's recording, unchanged. Spanish: "Simulación 3" → [3]; "la simulación 3" → [3]; "Simulaciones 3 y 5" → [3, 5]; "Simulaciones 3, 4 y 5"; "simulaciones 3 a 5" → [3, 4, 5]; "Simulación n.º 3"; "una simulación de 30 días" → []; "Simulación 3 veces" → []; "Simulación 20 réplicas" → []. French: "Simulation 3"; "la simulation 3"; "Simulations 3 et 5"; "simulations 3 à 5"; "Simulation n° 3"; "une simulation de 30 jours" → []; "Simulation 3 fois" → []. Chinese: "第 3 次运行" and "第3次运行" → [3]; "第 3 和第 5 次运行" → [3, 5]; "第 3、4 和 5 次运行"; "第 3 至 5 次运行" and "第 3 到第 5 次运行" → [3, 4, 5]; "运行 3" → [3]; "运行 30 天" → []; "第 3 次运行了 200 次" → [3]; "运行了 3 次" → []. Mixed: a Spanish narrative naming "Run 2". A number above `highest` is a count in every language. `write_report` with a Spanish summary naming "Simulación 2" when the report covers runs 1 and 3 answers `REPORT NOT WRITTEN…` (the English sentence of today).
- [ ] **Step 2: Run** `node node_modules/vitest/vitest.mjs run tests/tools`. Expected: FAIL.
- [ ] **Step 3: Implement** one pattern per language beside the English one (the English `RUN_LIST` and `NOT_A_RUN` untouched), each with its own unit words; `namedRuns` is the union.
- [ ] **Step 4: The language block** (`lib/chat/prompt.ts`, the two lines stage 2 wrote for this): on a page that is not English, "Write a report in <language>, every section of it and the decisions, also when the conversation is in another language: its headings, tables and figures are in <language>. This replaces "Write in the user's language." under "## Report"." and "Name a run as the pages do, in a reply and in a report: "<t.common.run(3)>"." The sentence asking the assistant to say that the report is in English goes. Tests: the block for `es`, `fr`, `zh` holds the new lines and not "in English for now"; `systemBlocks("en", ["en"])` and `systemBlocks("en", all four)` equal Task 1's recordings.
- [ ] **Step 5: Run** the whole suite, tsc, eslint. Expected: PASS.
- [ ] **Step 6: Commit** `The report's check of run numbers reads four languages`

### Task 6: A file name for every title

**Files:**
- Create: `lib/report/fileName.ts`
- Modify: `app/api/reports/[id]/route.ts` (the shared report, `app/s/[token]/report/route.ts`, is shown in the page and has no file name: unchanged)
- Test: `tests/report/fileName.test.ts`, the route's test in `tests/api/`

**Interfaces:**
- Produces: `fileName(title: string, version: number): { ascii: string; full: string }` and `attachment(name: { ascii: string; full: string }, ext: string): string` (the `Content-Disposition` value); `slugOf` moves here and keeps its results for ASCII titles.

- [ ] **Step 1: Write the failing tests.** "Measles in Kenya, SIR model" v1 → `attachment; filename="measles-in-kenya-sir-model-v1.pdf"`, exactly today's header. "Sarampión en Kenia" v2 → `attachment; filename="sarampion-en-kenia-v2.pdf"; filename*=UTF-8''sarampi%C3%B3n-en-kenia-v2.pdf`. "肯尼亚麻疹疫情" v1 → `filename="report-v1.pdf"; filename*=UTF-8''%E8%82%AF…-v1.pdf`. A title of 200 Chinese characters is cut at 60 characters, not in the middle of a character or a surrogate pair. A title of punctuation only → "report". Quotes, backslashes, slashes, colons and line breaks never reach either form.
- [ ] **Step 2: Run** `node node_modules/vitest/vitest.mjs run tests/report/fileName.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement**: `full` keeps letters and digits of any script (`\p{L}\p{N}`), lower-cased, other runs to "-"; `ascii` is `full` with accents removed (NFD, marks dropped) and anything not `a-z0-9-` dropped, "report" when nothing is left; `filename*` only when `full` differs from `ascii`. The route uses it.
- [ ] **Step 4: Run** the whole suite, tsc, eslint. Expected: PASS.
- [ ] **Step 5: Commit** `A report's download has a file name for a title in any script`

### Task 7: Word and PDF

**Files:**
- Modify: `sim/report_render.py`, `sim/tests/test_report_render.py`, `vercel.json` (only if the font file must be named for the function's bundle)
- Create (with the owner's agreement): `sim/fonts/NotoSansSC-Regular-subset.ttf`, `sim/fonts/OFL.txt`, `sim/fonts/README.md`

**Interfaces:**
- Consumes: `keyValues.columns` (Task 3).
- Produces: `_table_rows(block)` reads `block.get("columns")`, else `["Setting", "Value"]`; `validate_document` accepts `columns` as two strings and rejects anything else; `figure_png` and `diagram_png` draw Chinese when the font file is present.

- [ ] **Step 1: Write the failing tests** (`sim/tests/test_report_render.py`): a `keyValues` block with `columns` gives those headers in Word and PDF, without them "Setting" and "Value"; `columns` of three strings, or of a number, is a validation problem; a document of Task 1's recordings renders to the same Word text and PDF text as before this task (extract the text with python-docx and with pypdf if it is installed, else compare the flowables' text).
- [ ] **Step 2: Run** `.venv/Scripts/python.exe -m pytest sim/tests/test_report_render.py -q`. Expected: FAIL.
- [ ] **Step 3: Implement** the headers.
- [ ] **Step 4: The font, when the owner has agreed.** A subset of Noto Sans SC Regular holding the 6,763 characters of GB 2312, the CJK punctuation and full-width forms, made once with fontTools (which matplotlib installs), with its licence and a README saying where it came from and how it was made. `figure_png` and `diagram_png` add it to matplotlib's font manager once and set the family list `["DejaVu Sans", "Noto Sans SC"]`, so Latin text is drawn as today and only missing characters fall to the new font. Tests: a figure and a diagram with Chinese labels raise no "Glyph … missing from font" warning (matplotlib warns; the test turns the warning into an error); every Han character and punctuation mark of `web/lib/i18n/catalogue/zh/**` is in the font; an English figure's PNG is byte for byte what it was before this task. In `diagram_png` a label's width counts a wide character as two, so a Chinese name is set smaller before it leaves its box.
- [ ] **Step 5: Without the owner's agreement at the time this task runs**: Steps 1 to 3 and the box rule only; the web composes a Chinese report's figures (`figure` and `diagram` blocks only: axis labels, legend, the diagram's box and arrow names) with `en`, whole, and `t.report.renderers.figureLabelsEnglish` says so in the figure's caption in Chinese. Say in the report which of Step 4 or Step 5 was built.
- [ ] **Step 6: Look.** Render a Spanish, a French and a Chinese document (from `everyBranch()`, written to the job's temp folder by a small script) to Word and PDF with `sim/report_render.py`; open each PDF page as a picture and look for empty boxes, a clipped label, a table cell that overflows, « » and no-break spaces, and R₀. Name the pictures in the report.
- [ ] **Step 7: Run** `.venv/Scripts/python.exe -m pytest sim/tests -q` and the web suite. Expected: PASS.
- [ ] **Step 8: Commit** `Word and PDF: a report's words and Chinese figures`

### Task 8: Each language read as a whole; documents

**Files:**
- Modify: `lib/i18n/catalogue/{es,fr,zh}/report.ts` (corrections), `web/docs/DEPLOY.md`, `docs/superpowers/specs/2026-12-16-multi-language-design.md`, `lib/chat/prompt.ts` (only if the block still names a report among the parts in English), `tests/i18n/pagesInLanguages.test.ts`

- [ ] **Step 1: Apply the readers' corrections.** The controller has a fresh reader per language read the `report` area beside its English and three whole rendered reports per language; their files are given with this task.
- [ ] **Step 2: A whole report in each language**, composed from the test conversation, rendered to HTML and looked at in headless Chrome at 360 px and 1280 px and as a printed page (A4): nothing past its box, tables readable, the figures' labels in the language. Markdown read as text.
- [ ] **Step 3: Documents.** `DEPLOY.md` and the design say what a report does now, what stays English inside one and why, the font file and its licence, and what waits for stage 5. `tests/test_readme.py` passes.
- [ ] **Step 4: Full checks**, including `next build`. Expected: PASS.
- [ ] **Step 5: Commit** `Stage 4 read as a whole in each language`
