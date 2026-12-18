# EpiChat in other languages, stage 3 (the app's own sentences): Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The sentences EpiChat writes itself (notes and warnings, suggestion buttons, failures) and the names of diseases and countries show in English, Spanish, French or Simplified Chinese, and what the assistant reads stays English.

**Architecture:** The texts join the catalogue of stages 1 and 2. A sentence that a tool writes and stores is written twice, once with `en` for the assistant and once with the catalogue of the request's language for the screen; `ToolDeps` carries that catalogue. A sentence the page builds from stored values takes the page's catalogue. The assistant's language block is changed with each kind of message a button sends.

**Tech Stack:** Next.js 16.3.8 (read `web/node_modules/next/dist/docs/` first, as `web/AGENTS.md` says), React 19.2, TypeScript 5, vitest 5, Tailwind v4. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-16-multi-language-design.md`, with the "Stage 3" items of its two "Found by … review" sections. The owner approved the outline of this plan on 2026-12-17 ("Start").

## Global Constraints

- English is unchanged, word for word: every tool result's `content`, `systemBlocks` for an account that is offered one language, the "About" block, `tests/fixtures/parity.json`, the downloaded script, and every page. The named exceptions, and no others: the duration of a run and the result tiles' markup (Task 8).
- What the assistant reads stays English: tool results, tool errors, the "About" block, the instructions. No builder has a default language: callers pass `en` or the person's catalogue.
- A sentence is one entry. No sentence is joined from pieces of sentences; a list is joined from whole items. A sentence is never half in English: where a part cannot be translated, the whole stays English and is marked so (`useEnglish()`).
- Codes `en`, `es`, `fr`, `zh`. Register: Spanish "tú", no regional forms; French "vous"; Chinese 您, mainland terms. The glossaries (`web/lib/i18n/glossary/`) bind.
- Numbers are written one way in every language: 12,345.6, through `commaInt` or `fmtValue`. Dates go through `lib/i18n/dates.ts`.
- Staying English: citations, the titles, notes and populations of the literature, the stored titles of data sources, the simulation service's own messages, `CONFIG ERROR…`, `FETCH ERROR…` and `SIMULATION ERROR…`, the titles of the run's automatic checks and the report (stage 4), the tutorial (stage 5), the profile's list of languages, `/admin`, the agreement part of `/consent`, the terms and the privacy notice.
- Stored rows are not rewritten. A conversation, run or notice stored before this stage shows its English, marked as English.
- A form that takes a name from a list sends the code or the key, never the translated name.
- `OFFERED_LANGUAGES` stays `en` in production. No database migration.
- One pull request from branch `i18n-sentences`. main is protected; the owner merges.
- From `web/`, before each commit that ends a task: `node node_modules/vitest/vitest.mjs run`, `node node_modules/typescript/bin/tsc --noEmit`, `node node_modules/eslint/bin/eslint.js lib tests app components`. From the repository's root, when `web/docs/DEPLOY.md` or a text it quotes changes: `.venv/Scripts/python.exe -m pytest tests/test_readme.py -q`.

## Review Focus

1. **A disease name inside another word or another disease's name**: 荨麻疹 (hives) is not 麻疹 (measles), 德国麻疹 is rubella, 禽流感 (avian influenza) is not the database's influenza; Spanish "rubéola" is rubella while English "rubeola" is measles; English "gripe" (a complaint) is not influenza. Pinned in Task 2.
2. **A conversation stored before this stage, opened in Spanish**: its warnings and notices show their English and are marked as English; a run made after it shows Spanish and is not marked. Pinned in Tasks 4 and 6.
3. **An option under a run the app cannot rebuild** (a label of an older service, a new kind of intervention, a lever without its days): the button shows the service's English sentence whole and sends it. Pinned in Task 3.
4. **A saved profile opened in another language**: a disease and a country saved as codes show in the page's language, and saving without touching them sends the same codes; a name typed in English on a Spanish page is still understood. Pinned in Task 2.
5. **A very large number on a narrow Dashboard** (1,380,004,385 people, and its range over replicates): nothing runs past its tile. Pinned in Task 8.

## Decisions this plan makes

- **Every text stays in the one catalogue**, also those only the server uses. Splitting them out would take the compiler's, the glossary's and the readers' page's checks off them. Task 9 measures what the pages' script grows by.
- **Country names are a file made once** by a script from the Unicode names (`Intl.DisplayNames`) and kept in the repository, not asked of each browser: the server and the browser can hold different versions of the names, which would make React redraw the page, and a reader can check a file. The United Nations' groups (54 regions and income groups) are translated by hand.
- **A note's language is kept beside it.** A payload written in a language other than English says so (`language`), so that the page can mark an older one as English. Absent means English.
- **The English of a "Try next" button is the service's own label, always.** In another language the label is rebuilt from the lever, and shown only if the same rule, in English, gives the service's label letter for letter.
- **The titles of a run's automatic checks wait for stage 4**: only the report shows them.

## File Structure

New catalogue areas (each `web/lib/i18n/catalogue/<code>/<area>.ts`, with its examples and notes): `names` (diseases, countries), `suggestions` (welcome questions, stage drafts, options under a run, the message of "Use this value", the lines of attached counts), `notes` (warnings and notes of scenarios, data, runs, fits), `problems` (failures and notices of the chat and the routes).

New files outside: `web/scripts/countryNames.mjs` (writes `web/lib/i18n/catalogue/<code>/countries.ts`), `web/lib/disease/otherNames.ts` (the names of the diseases in the three languages, for matching; server only), `web/lib/client/optionLabel.ts`.

Paths below are from `web/`.

---

### Task 1: Record what the assistant is sent and what English says

**Files:**
- Modify: `tests/helpers/screens.ts`, `tests/i18n/englishUnchanged.test.ts`
- Create: files in `tests/fixtures/english/`

**Interfaces:**
- Produces: recordings every later task is held to. `TOOL_STEPS` gains the labels below; `conversation()` keeps its shape.

No production code changes in this task.

- [ ] **Step 1: Add tool calls** so that each sentence this stage touches is in at least one recorded tool result: every warning of `lib/disease/checkParams.ts`; `seedAboveFirstCount`, `turnWithoutCause` (both reporting-rate forms), `rateNotInCounts` (each of its three endings); `runNotes`; the treatment and the isolation that start too late; the reference and the web values that kept beta, with and without an R0 that no longer stands; the fit that ended because the interventions changed; the area larger than its country; both contact-matrix notes of `lib/tools/fetchDemographics.ts`; a run held for a small seed; a run that timed out; and every branch of `calibrationNotes` (through `calibrationTold`).

- [ ] **Step 2: Add a recording `notes.txt`**: `calibrationNotes` for one result per branch, each under a line naming the branch. A test holds the list to the code: each `notes.push` and each ending chosen inside one is reached (count them in the source and say the number in the test's comment).

- [ ] **Step 3: Add a recording `messages.txt`**: every sentence a route or the chat can answer with, as `<file>: <sentence>`: the constants of `lib/chat/events.ts`, `handleChat.ts` and `request.ts`, `capMessage` for each reservation, the messages of `app/api/**/route.ts`, and `apiRefusal` for each status. Where a constant is not exported, call the route with fakes as `tests/api/` does.

- [ ] **Step 4: Add a recording `buttons.txt`**: `INTRO_QUESTIONS`, `DRAFTS` by stage, `referenceMessage` (with and without a year, a disease and a unit; a long title), `countsBlock` (a file and a picture; one row; gaps; odd cells; labels; a column with no name), and the five options of `epichat/sim/diagnostics.py` `_what_if`, for a hybrid and a random network, as literal payloads.

- [ ] **Step 5: Run twice**, once with `WRITE_ENGLISH=1` and once without: `node node_modules/vitest/vitest.mjs run tests/i18n/englishUnchanged.test.ts`. Expected the second time: PASS. `git diff --stat` shows no change to a recording that existed.

- [ ] **Step 6: Commit** `Tests: record the app's own sentences in English`

---

### Task 2: Names of diseases and countries

**Files:**
- Create: `scripts/countryNames.mjs`, `lib/i18n/catalogue/{es,fr,zh}/countries.ts`, `lib/i18n/catalogue/{en,es,fr,zh}/names.ts`, `lib/disease/otherNames.ts`, `tests/disease/otherNames.test.ts`, `tests/i18n/names.test.ts`
- Modify: `lib/client/format.ts` (`countryName`, its callers), `lib/client/profile.ts`, `lib/profile/{homeCountry,options,schema}.ts`, `lib/disease/db.ts`, `components/ProfileSetup.tsx`, `components/panel/{ProfilePanel,ScenarioSection,DataSection,LiteratureTable,ReferenceList}.tsx`, `lib/client/activity.ts`, `lib/client/parameters.ts`, `lib/report/compose.ts`, `lib/profile/about.ts`, `lib/tools/*` (callers)

**Interfaces:**
- Produces:
  - `t.names.diseases: Record<DiseaseKey, string>` (a label: "Sarampión", "Rougeole", "麻疹"; English is the database's `display_name`) and `t.names.diseasesInText` (the form inside a sentence: "sarampión", "rougeole"; English as `display_name`, since English sentences use it so today).
  - `t.names.countries: Record<string, string>` by ISO3, for all 291 codes of `data/country_names.json`.
  - `countryName(t: Catalogue, iso3: string): string`; `diseaseName(t: Catalogue, key: string | null, fallback: string): string` in `lib/client/format.ts`.
  - `detectDisease(text: string, locale?: Locale): string | null`, `resolveDisease(name: string): ResolvedName` (signatures of today plus the locale).
  - `countryIso3For(t, text)`, `homeCountryIso3For(t, text)`, `diseaseKeyFor(t, text): string | null`.

- [ ] **Step 1: Write the tests of matching** (`tests/disease/otherNames.test.ts`):

```ts
it.each([
  ["Hay un brote de sarampión en Kenia", "measles"], ["brote de rubéola", "rubella"], ["casos de tos ferina", "pertussis"], ["paperas", "mumps"],
  ["une épidémie de rougeole au Mali", "measles"], ["la coqueluche", "pertussis"], ["les oreillons", "mumps"], ["la grippe saisonnière", "influenza"],
  ["模拟肯尼亚的麻疹疫情", "measles"], ["德国麻疹", "rubella"], ["风疹疫情", "rubella"], ["猴痘", "mpox"], ["新冠疫情", "covid19"],
])("finds the disease named in %s", (text, key) => expect(detectDisease(text)).toBe(key));
it.each(["荨麻疹", "a common gripe about the model", "他发麻疹子似的"])("finds none in %s", …null);
it("reads a word two languages share in the page's language", () => {
  expect(detectDisease("rubeola outbreak")).toBe("measles");            // English, as today
  expect(detectDisease("brote de rubeola", "es")).toBe("rubella");      // Spanish without its accent
  expect(detectDisease("una ola de gripe")).toBe(null);
  expect(detectDisease("una ola de gripe", "es")).toBe("influenza");
});
it("looks for English names first, so English text is read as today", …)  // each text of the parity fixture and of tests/disease
it("takes a name with another word beside it for another disease", () => {
  expect(resolveDisease("禽流感")).toEqual({ key: null, near: "influenza" });
  expect(resolveDisease("gripe aviar")).toEqual({ key: null, near: "influenza" });
  expect(resolveDisease("Sarampión")).toEqual({ key: "measles", near: null });
});
```

(If 他发麻疹子似的 proves unreasonable to exclude, drop that line and say so.) `chosenReference` with `disease: "Sarampión"` accepts a measles reference; with "Rougeole" on a scenario of influenza it refuses, naming the keys in English.

- [ ] **Step 2: See them fail; implement.** `otherNames.ts`: for each of the 16 keys, the names and common spellings in each language, each optionally `only: Locale` (a word that means something else in another language: "gripe", "rubeola") and `not: string[]` (longer words that contain it: 荨麻疹). Latin-script names match between characters that are not letters (`\p{L}`), case-insensitive, with their accents as written or without any, unless the entry is `only` one language's. Chinese names match anywhere, longest first. `resolveDisease` splits what is left on `[^\p{L}\p{N}]+`. The call sites that know the request's language pass it (`scenarioDisease` gets it from its callers' deps; Task 4 puts the catalogue there: until then the route's locale is passed the same way).

- [ ] **Step 3: Write `scripts/countryNames.mjs`.** It holds an ISO3 → ISO 3166 alpha-2 table, writes the three `countries.ts` files from `Intl.DisplayNames(locale, { type: "region", fallback: "none" })`, keeps a hand-written table for the codes without an alpha-2 code, and prints each country whose English Unicode name differs from the UN's name in meaning, not in form (Taiwan, Hong Kong, Macao, Kosovo, Palestine, Western Sahara and any other), for the pull request. Tests: each of the 291 codes has a name in each language; no name is empty or equals its code; no two codes share a name in one language; the files are what the script writes today with the Node of this machine (skip with a message on another ICU version).

- [ ] **Step 4: Write the tests of the forms** (`tests/i18n/names.test.ts` and the existing profile tests): on a Spanish page the suggestion lists hold "Sarampión" and "Kenia" and are no longer marked English; a stored `measles` / `KEN` shows "Sarampión" / "Kenia"; saving untouched sends `measles` / `KEN`; typing "kenia", "Kenya", "KEN" sends `KEN`; typing "Sarampión", "measles", "Measles" sends `measles`; a disease not in the list is sent as typed; the questionnaire's kept answers (`lib/client/keptAnswers.ts`) written on a French page and read on a Chinese one keep the code. The languages' list stays as it is, marked English.

- [ ] **Step 5: Implement**, and pass `en` in every caller that writes for the assistant, the report, the script or `/admin`. A sentence with a country or disease in it is read again in each language with the translated name in it (`t.quantities.national`, `t.activity.lookedUp`, `t.data…heading`, `t.quantities.population`): its wording must hold for any name, without an article or a contraction that depends on it ("en Kenia", "au Kenya", "aux États-Unis"), so use a form such as "País: Kenia" or brackets where needed.

- [ ] **Step 6:** Full checks of Global Constraints. **Commit** `Names of diseases and countries in the page's language`

---

### Task 3: Suggestion buttons and the options under a run

**Files:**
- Create: `lib/i18n/catalogue/{en,es,fr,zh}/suggestions.ts`, `lib/client/optionLabel.ts`, `tests/client/optionLabel.test.ts`
- Modify: `lib/client/{welcome,drafts,tryNext,references}.ts`, `lib/counts/table.ts`, `lib/client/attachCounts.ts`, `components/{Welcome,Suggestions,RunSummary,TurnBlocks,Chat}.tsx`, `components/panel/ReferenceList.tsx`, `lib/tutorial/recording.ts`, `lib/chat/prompt.ts`

**Interfaces:**
- Consumes: `t.names.diseasesInText` (Task 2).
- Produces: `introQuestions(t): string[]`, `draftsOf(t): Record<Stage, string[]>`, `chipsFor(t, stage, suggestions)`, `tryNextLabels(t, payload): { label: string; english: boolean }[]`, `optionLabel(t, lever: Lever): string | null`, `referenceMessage(t, …)`, `countsBlock(t, …)`, `parseTable(t, …)` (for the name of a column without one).

- [ ] **Step 1: Write the tests of the options** (`tests/client/optionLabel.test.ts`): for each option recorded in Task 1, `optionLabel(en, lever)` is the service's label letter for letter; in each language it gives a whole sentence with the same numbers; a lever whose label differs from the rebuilt English, of an unknown type, with two interventions or without its days gives the service's label and `english: true`; on an English page the label is always the service's, rebuilt or not; at most three, none after a warning, no duplicates, as today.

- [ ] **Step 2: Implement** `optionLabel` from the lever's one entry (`type`, `kind`, `coverage`, `layer`, `scale`, `start_day`, `end_day`); entries in `t.suggestions.options`.

- [ ] **Step 3: Move** the welcome questions, the stage drafts, the message of "Use this value" and the lines of attached counts to `t.suggestions`, with tests: a Spanish welcome shows and sends Spanish; `chipsFor` marks only what is English; the paper's title in a reference message stays as published; the counts' numbers are the same in every language; a message box filled from a file on a Chinese page has Chinese lines. `lib/tutorial/recording.ts` compares with `en`; a test renders the tutorial with a Spanish page language and finds the recording's own buttons in it, pressable to the end.

- [ ] **Step 4: Change the assistant's block** in `languageBlock` (`lib/chat/prompt.ts`) in the same commit, tests first (`tests/chat/prompt.test.ts`): the quoted list of app messages is the interface language's (`introQuestions(t)`, `draftsOf(t)`); the forms the buttons send in the language are given beside the English form the instructions know ("Use <disease> reference N for …", the two headers of attached counts, the two notes under them, an option under a run), each made by calling the catalogue with placeholders, so it cannot drift; it says that such a message is the app's and that `use_reference` takes the database's English names; "what is still in English" loses the welcome's suggestions and the options under a run. English: unchanged.

- [ ] **Step 5:** Full checks. **Commit** `Suggestion buttons and options in the page's language`

---

### Task 4: Notes and warnings of scenarios, data and runs

**Files:**
- Create: `lib/i18n/catalogue/{en,es,fr,zh}/notes.ts`, `tests/tools/notesInLanguages.test.ts`
- Modify: `lib/tools/{types,shared,configureSimulation,fetchDemographics,fetchVaccinationCoverage,fetchHealthSystem,runSimulation}.ts`, `lib/disease/checkParams.ts`, `lib/chat/handleChat.ts`, `lib/client/format.ts` (`describeField`'s notes), `components/panel/{ScenarioSection,DataSection,RunsSection}.tsx`, `tests/tools/helpers.ts`

**Interfaces:**
- Consumes: `countryName(t, …)`, `t.names.diseasesInText`.
- Produces: `ToolDeps.texts: Catalogue` (the request's language; `en` in the tests' `makeDeps`); `paramWarnings(t, …)`, `runNotes(t, …)`, `calibrationWarnings(t, …)`, `checkParams(t, …)`; `language?: Locale` on `ConfigPayload`, `DataPayload` and `RunPayload`, set only when the notes in it were written in another language than English.

- [ ] **Step 1: Write the tests** (`tests/tools/notesInLanguages.test.ts`): for each tool call of Task 1 that gives a warning or a note, run in each language: `content` is the recorded English, byte for byte; `payload.warnings` has as many entries as the English, in the same order, none of them an English sentence, with the same numbers in each (compare the numbers found by `/\d[\d,.]*/g` as sorted lists; a source's citation keeps its English); `payload.language` is the language; the record given to `onRun` has the person's language; in English the payload has no `language`.

- [ ] **Step 2: Implement.** Each builder takes `t` first. A caller makes both: `const write = (t: Catalogue) => [...]`, `write(en)` for `content`, `deps.texts === en ? told : write(deps.texts)` for `payload` and `runs.warnings`. `count_notes` goes to the assistant only and stays English. `SMALL_SEED_HELD` is the person's: translated in the payload. `handleChat` sets `texts: catalogueFor(deps.locale)`.

The long warnings (`turnWithoutCause`, `rateNotInCounts`, `seedAboveFirstCount`) become entries per whole variant or with whole-phrase arguments only where the phrase stands by itself in each of the four languages; a parameter named for the assistant ("calibration.reporting_rate", "past_infection", "seed_count") is left out of the person's sentence in the other languages and said in words from the screen. `checkParams` names the parameter from `t.quantities.parameterLabels` in the other languages.

- [ ] **Step 3: Show them.** A payload with `language` equal to the page's is not marked; one with another language gets that `lang`; one without is marked English. A test opens, in Spanish, a conversation stored before this stage and one stored in French.

- [ ] **Step 4:** Full checks. **Commit** `Notes and warnings of scenarios and runs in the person's language`

---

### Task 5: The notes of a fit

**Files:**
- Modify: `lib/i18n/catalogue/{en,es,fr,zh}/notes.ts`, `lib/sim/calibration.ts`, `components/FitChart.tsx`, `lib/report/compose.ts`, `tests/tools/calibration.test.ts`

**Interfaces:**
- Produces: `calibrationNotes(t: Catalogue, c: CalibrationResult): string[]`; `calibrationTold` and the report pass `en`.

The notes are built from the stored result when the page is drawn, so they follow the page's language for earlier runs too.

- [ ] **Step 1: Write the tests**: for each result of Task 1's `notes.txt`, in each language: as many notes as in English, in the same order; the same numbers in each; no English sentence; R₀ kept. `notes.txt` unchanged.

- [ ] **Step 2: Implement.** A note with choices inside (the options to consider, the delay, the share of deaths) is written as whole sentences per choice or as a list of whole items, as Task 4 does. Settings named for the assistant (`death_delay_days`, `fit_death_delay`) are said in words in the other languages. The notes are no longer marked English in `FitChart`.

- [ ] **Step 3:** Full checks. **Commit** `The notes of a fit in the page's language`

---

### Task 6: Failures and notices

**Files:**
- Create: `lib/i18n/catalogue/{en,es,fr,zh}/problems.ts`
- Modify: `lib/i18n/server.ts`, `lib/chat/{events,handleChat,request,runTurn}.ts`, `lib/db/turns.ts`, `lib/participant.ts`, `lib/participant.server.ts`, every `app/api/**/route.ts` that answers with a message, `lib/client/{problem,attachCounts,download,profile,turn}.ts`, `components/{Chat,Turn,TurnBlocks,Welcome,ToolLine}.tsx`, `components/panel/{ProfilePanel,ActivitySection}.tsx`

**Interfaces:**
- Produces: `requestLocale(known?: { email: string | null }): Promise<Locale>` (looks nobody up when the caller knows who is signed in); `t.problems`; `language?: Locale` on a notice's block and on a turn's `notice`, as in Task 4.

- [ ] **Step 1: Write the tests**: each message of `messages.txt` in each language through its route or `handleChat`, with the cookie set, by a researcher and by a person offered the language; a person not offered it gets English; the codes and the HTTP statuses are as before; the chat route reads the language before the stream starts (a test where reading cookies later throws) and looks the person up once per turn (count the calls of `getUser`); a notice stored without a code in English is still recognised as kept (`KEPT_NOTICES`), and a Spanish one by its code; the length limit and the memory limit are written 12,345.

- [ ] **Step 2: Implement.** A message the model reads back (`TOOL_LIMIT_RESULT`, `STOPPED_TOOL`, the tools' errors) stays English. `WEB ERROR: <code>`: the words are the catalogue's, the code stays. A `CONFIG ERROR`, `FETCH ERROR` or `SIMULATION ERROR` shown to the person stays English, marked, under a translated heading ("Technical detail", `t.problems.technicalDetail`) wherever a page shows it as a sentence; the one-line tool detail keeps its place. If no route's message is English any more, remove `Problem.english` and `problemAsItCame`.

- [ ] **Step 3:** Check the sign-in page's failures (`lib/signIn/flows.ts`, `components/signIn/`) for any sentence still in English on a Spanish page, and translate it.

- [ ] **Step 4:** Full checks. **Commit** `Failures and notices in the person's language`

---

### Task 7: What the assistant is told, and where the language menu is

**Files:**
- Modify: `lib/chat/prompt.ts`, `lib/chat/handleChat.ts`, `app/api/chat/route.ts`, `docs/DEPLOY.md`, `tests/chat/prompt.test.ts`

**Interfaces:**
- Consumes: `offeredLocales(setting, researcher)`; `t.languageMenu.label`.
- Produces: `systemBlocks(locale: Locale, offered: readonly Locale[])`, `languageBlock(locale: Locale, offered: readonly Locale[]): string | null`; `ChatDeps.offered`.

- [ ] **Step 1: Write the tests**: for `("en", ["en"])` the blocks are the recorded ones and the language block is null; for `("en", all)` a short block says where the menu is and what it lists, and nothing else; for `("es", all)` the block also says it, with the menu's Spanish name. What it says: the menu is in the top bar (a globe on a phone), its name, the languages by their own names, that choosing one reloads the page and keeps the message being written, that it changes the pages and not the language of the assistant's answers, which follow the language the person writes in. With one language offered the assistant is told nothing, and so says what it says today.

- [ ] **Step 2: Implement, then read the whole block again** in each language against the screen: what is still in English is now the tutorial, the sources and their titles, the technical detail of a failure, and reports (until stage 4); a warning or note written before a change of language keeps its language. No line may name something Tasks 2 to 6 translated. Disease and country names: the assistant writes them in the language of its answer and passes the English key or the ISO3 code to the tools.

- [ ] **Step 3:** `docs/DEPLOY.md`, the checklist before a language is offered: bring it up to what is translated now. Run `tests/test_readme.py`.

- [ ] **Step 4:** Full checks. **Commit** `The assistant knows the language menu and the translated messages`

---

### Task 8: Two small finds: large numbers, and the duration of a run

**Files:**
- Modify: `components/RunSummary.tsx`, `lib/client/format.ts`, `lib/client/parameters.ts`, `lib/client/compare.ts` (if it shows the duration), `lib/report/compose.ts` (through `configurationRows`), the recordings that hold a duration or the tiles
- Test: `tests/client/format.test.ts`, `tests/components/` or where `StatTiles` is tested today

**Interfaces:**
- Produces: `runDuration(t: Catalogue, years: number): string`.

- [ ] **Step 1: Write the tests** of `runDuration`: `0.4932` → "180 days"; `0.0027` → "1 day"; `1` → "1 year"; `1.5` → "1.5 years"; `2.7397` → "1,000 days"; in Spanish "180 días", French "180 jours", Chinese "180 天". Below a year, days, as the simulation counts them (`simDays`, `lib/sim/units.ts`); from a year up, years when two decimals hold the value exactly, else days. Every place a person reads a run's duration uses it: the Scenario section, the Parameters section, the comparison, the report. The assistant's numbers and the downloaded script do not change.

- [ ] **Step 2: Implement; rewrite the recordings** that change, and list in the report each changed line, old and new: only durations.

- [ ] **Step 3: The tiles.** In a card 280 to 560 px wide, "1,380,004,385" and a range "1,080,004,385–1,380,004,385" stay inside their tile at the card's font; the usual card in the chat (about 494 px inside, numbers up to eight digits) keeps its four tiles in one row. Use a container query and, where a value is longer than the tile at four in a row holds, two in a row. The test reads the rule from the rendered classes for a short and a long value. Then look at it: render the card to a static page with the app's built CSS in `C:/Users/Yuke/.claude/jobs/7ddc14a7/tmp`, at 280, 328, 360, 494 and 560 px, in the four languages, and measure `scrollWidth` against `clientWidth` of each value.

- [ ] **Step 4:** Full checks. **Commit** `Run durations in days below a year; large numbers stay in their tiles`

---

### Task 9: Each language read as a whole, every page in each language, the documents

**Files:**
- Modify: `tests/i18n/pagesInLanguages.test.ts`, the three catalogues, the glossaries, `docs/superpowers/specs/2026-12-16-multi-language-design.md` (its stage 3 items: where each was done)
- Test: `tests/i18n/pagesInLanguages.test.ts`

- [ ] **Step 1:** Extend the test of every page: a conversation made in the page's language, with warnings, a fit with notes, options under its run, a notice and a failure; nothing English outside what Global Constraints keeps. Each text that stays English is listed with its reason.

- [ ] **Step 2:** A fresh reader for each language reads every text new in this stage beside its English on the readers' page's data (`lib/i18n/review.ts`), for meaning first, then grammar, register, glossary, and agreement with the words of stage 2; and the country names for anything wrong or sensitive. Corrections are applied; what needs a person goes to the questions for the owner's fluent readers.

- [ ] **Step 3:** Measure what the sign-in page and the chat page load in English before and after this stage (the sizes of `next build`), for the pull request.

- [ ] **Step 4:** Look at the pages in a browser from static renders as in Task 8 (a signed-in run is tried on production after the merge): the welcome, a run with options, the warnings and a fit's notes, at 360 px and at desktop width, in each language.

- [ ] **Step 5:** Full checks with `--testTimeout 60000 --hookTimeout 60000`, and `node node_modules/next/dist/bin/next build`. **Commit** `Stage 3 read as a whole in each language`
