# EpiChat in other languages, stage 5 (the tutorial): Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On a Spanish, French or Chinese page the first-use tutorial is in that language: its cards, its buttons, the screen around the practice conversation, and, once a recording exists for the language, the practice conversation and its report. On an English page the tutorial is what it is today, byte for byte.

**Architecture:** The tutorial's own words become a catalogue area `tutorial`; a step names its text by key, and the card reads it from the page's catalogue. The practice conversation is a recording per language (`web/data/tutorial/recording.json` for English, `recording.<code>.json` for the others), each checked against the live buttons of its own language; a page takes its language's recording, else the English one. The conversation column is drawn with the texts of the recording's language and everything else with the page's, so a language without a recording still gets a translated tutorial around an English practice conversation, with one line saying so.

**Tech Stack:** Next.js 16.3.8 (read `web/node_modules/next/dist/docs/` first, as `web/AGENTS.md` says), React 19.2, TypeScript 5, vitest 5. No new dependency. Nothing in `sim/` changes.

**Spec:** `docs/superpowers/specs/2026-12-16-multi-language-design.md`: "The tutorial" under "What a person sees", stage 5 in the list of stages, and the "Stage 5" items of "Found by stage 0's review" and "Decided in stage 3" and "Decided in stage 4". The owner asked for this stage on 2026-12-18 ("start stage 5").

> **Reversed in the build:** the tutorial has no language menu. The plan below (its decision "The tutorial gets the language menu", Task 4 and Review Focus 3) gives it one; the build took it away after Task 4's review, because the tutorial dims the top bar from the first card to the last, so a menu there could be seen but not pressed. A person reaches the tutorial in their language, and a language changed elsewhere takes effect on reload. The design's "Decided in stage 5" has the decision as built; the plan is kept as it was written.

## Global Constraints

- English is unchanged, byte for byte: every card's text, every screen of the tutorial on an English page, the practice report's Markdown and HTML, `systemBlocks` for an account that is offered one language and for an English page with the menu, and every recording of `web/tests/fixtures/english/`. No exception is planned: a change to an English recording is a defect unless this plan names it.
- `web/data/tutorial/recording.json` is not edited. No recording is edited by hand, in any language: a recording is an export of a real conversation (`web/data/tutorial/NOTES.md`).
- A sentence is one entry. No sentence is joined from pieces or made by changing the case of another; where a card names a control of the screen (Scenario, Data, Runs, Parameters, Report, Profile, Dashboard, Incidence, Next), the entry takes that control's label as a value from the catalogue's own entry for it, so a card can never name a button by another word than the button shows.
- Codes `en`, `es`, `fr`, `zh`. Register: Spanish "tú", Latin America's Spanish, no regional forms; French "vous"; Chinese 您, mainland terms. The glossaries (`web/lib/i18n/glossary/`) bind; "Dashboard" and the section names are the catalogue's.
- French has a no-break space (U+00A0) before : ; ! ? % and inside « »; Spanish before %. The catalogue-wide tests hold this for the new area too. Every new entry has a note in `web/lib/i18n/notes.ts`, and every function entry its examples (`web/lib/i18n/examples.ts`).
- The tutorial sends nothing and saves nothing, as today: no message, no run, no conversation; the only requests are the counts of steps. The step events and their fields do not change.
- `OFFERED_LANGUAGES` stays `en` in production. No database migration, no new environment variable.
- One pull request from branch `i18n-tutorial`. main is protected; the owner merges.
- From `web/`, before each commit that ends a task: `node node_modules/vitest/vitest.mjs run --testTimeout 60000 --hookTimeout 60000` (pinned to the efficiency cores, one heavy suite at a time), `node node_modules/typescript/bin/tsc --noEmit`, `node node_modules/eslint/bin/eslint.js lib tests app components`. From the repository's root: `.venv/Scripts/python.exe -m pytest tests/test_readme.py -q`.

## Review Focus

1. **A language with no recording of its own** (every language but English until Task 7; any language whose recording a later wording change makes unplayable): the tutorial opens, its cards and the screen around the conversation are in the page's language, the conversation and its buttons are English and marked `lang="en"`, the buttons the cards point at are found and every step completes. Pinned in Task 4.
2. **A recording whose buttons no longer match the catalogue** (a reader corrects the welcome's example or a "Try next" label): that language falls back to the English recording, the chat's start page still treats the tutorial as playable, and a test names the recording and the text that no longer matches. Pinned in Task 4.
3. **The language changed in the middle of the tutorial** (the menu, or the cookie from another tab): after the reload the person is on the same step (on the same card when the two recordings have the same turns, else on the step's first card), the turns on show are the new language's and as many as that step needs, nothing is counted as a second start. Pinned in Tasks 3 and 4.
4. **A card that names a control**: in every language the name in the card is the label on the control, also after a reader changes that label. Pinned in Task 2.
5. **The practice report opened from a page in another language than its recording**: it is the recording's report, whole, in the recording's language; the panel marks its title with that language. Pinned in Task 4.

## Decisions this plan makes

- **The conversation column follows the recording, the rest follows the page.** The welcome with its examples, the turns, the run summaries inside them, the "Try next" options, the decisions so far, the stages and the suggested replies are drawn with the texts of the recording's language; the top bar, the list column, the Dashboard, the cards and the message box's placeholder with the page's. With a recording in the page's language the two are the same.
- **The line above the tutorial** appears only when the conversation is not in the page's language, and says that: "The practice conversation is in English for now." It replaces `firstSteps.tutorialInEnglish`, which goes.
- **The tutorial gets the language menu** the chat has (the languages the account is offered). Changing it reloads the page; the progress kept for the tab puts the person back on the same step.
- **The folded cards are entries of their own** ("Behind this button: your conversations are listed here. …"), written whole in each language; `behind()` goes.
- **A recording may hold questions before the first run.** Found while making the Spanish conversation on 2026-12-18: today's assistant asks a question between the data and the run (how many people aged 40 and over are immune), which the English recording of 2026-11-21 does not have, and three conversations in three languages need not ask the same number. So a recording has, between the reply that fetches the data and the reply that runs, any number of replies to a question (`press.questions`, none in English's); each gets one card with one text for all of them, inside step 4, so the steps keep their numbers and the step events do not change. English's recording has none and plays as today. Whether English is recorded again, to show today's assistant, is the owner's to decide.
- **A recording says nothing about its language**: the file name does (`recording.es.json`), and the check holds that its report's `language` is that code. The shape stays `version: 1`.
- **The assistant is told the tutorial is English only where it is**: the line of the language block names "the tutorial's practice conversation" for a language without a recording and drops the tutorial for a language with one.
- **Making the three recordings needs the owner** (Task 7): the conversations are run on the live site under the owner's researcher account, and the export reads the database with the secret key, which the owner approves each time. Until then every language plays the English conversation inside a translated tutorial, which is a complete state to merge.
- **One small find rides along** (Task 5): the indicator `age_distribution_pct` has no name in the catalogue, so the Data table of a report prints its key in words ("Age distribution pct") in every language. English keeps those words; the three languages get a name.

## File Structure

- `web/lib/i18n/catalogue/{en,es,fr,zh}/tutorial.ts`: the area. `web/lib/tutorial/steps.ts`: a part's `text` is a key of the area's `cards`.
- `web/lib/tutorial/recording.ts`: the shape and the check, against a given catalogue. `web/lib/tutorial/recordings.ts`: the files by language, and which one a page plays. `web/lib/tutorial/recorded.ts`: the list of languages with a recording, with no JSON import, for the prompt.
- `web/components/tutorial/*`, `web/components/panel/ReportSection.tsx` (`PracticeReport`), `web/app/tutorial/page.tsx`, `web/app/tutorial/report/route.ts`, `web/app/chat/page.tsx`.
- `web/scripts/export-recording.mjs`, `web/data/tutorial/NOTES.md`.

---

### Task 1: Record the tutorial in English

Pins what an English page shows before anything moves, in `web/tests/fixtures/english/`, held by `tests/i18n/englishUnchanged.test.ts` as the other recordings are.

**Files:** Modify `web/tests/helpers/screens.ts`, `web/tests/i18n/englishUnchanged.test.ts`; create the fixtures.

- [ ] Record `tutorial-cards.txt`: for every step and part of `STEPS` in order, its number, target, text, and its folded target and text where it has one; then `OPEN_DASHBOARD_TEXT`. One line per text, written by a function of `tests/helpers/screens.ts` that later tasks keep working when `text` becomes a key (it then reads the English catalogue).
- [ ] Record the markup of `StepCard` for each kind of card the workspace builds: the first (Start, "Skip the tutorial"), a press card with Skip step, a look card with Next, the card while an answer appears, a card whose target is missing (Next added), the last ("Start my own conversation"); of `ProfileSummary` for `EMPTY_PROFILE` and for `FULL_PROFILE`; of `PracticeReport`; and the practice report's Markdown and HTML as `app/tutorial/report/route.ts` renders them from the recording. `screen-tutorial-first-step.html` exists and stays.
- [ ] The texts the workspace holds itself and no static render reaches (the sentence in the Report section before there is a report, the placeholder, the list column's two lines, "The assistant is answering…") go into `tutorial-cards.txt` as a second block, read from the source by exported constants: move each to a named constant of `TutorialWorkspace.tsx` or `steps.ts` first, without changing a letter.
- [ ] Run the checks; `git diff --stat main -- web/tests/fixtures/english` shows only new files. Commit.

### Task 2: The tutorial's words in the catalogue, in four languages

**Files:** Create `web/lib/i18n/catalogue/{en,es,fr,zh}/tutorial.ts`; modify the four catalogue files, `web/lib/i18n/notes.ts`, `web/lib/i18n/examples.ts`, the glossaries where a term is new ("practice run"), `web/lib/tutorial/steps.ts`, `web/lib/tutorial/machine.ts`, `web/components/tutorial/{StepCard,ProfileSummary,TutorialWorkspace,Spotlight}.tsx`, `web/components/panel/ReportSection.tsx`, `web/tests/tutorial/*.test.ts`; create `web/tests/tutorial/tutorialInLanguages.test.ts`.

**Interfaces:**
- Produces: `Catalogue["tutorial"]` with `cards` (one entry per card text, a function where the card names a control), `band` (`practice`, `step(n, last)`, `finished`), `buttons` (`start`, `next`, `skipStep`, `end`, `skipTutorial`, `ownConversation`), a card `question` ("The assistant asks before it assumes. Press this reply to answer."; not shown by the English recording, which has no question), `answering`, `name` (the card's name for a screen reader), `list` (the list column's two lines), `placeholder`, `noReportYet`, `practiceReport` (the line under the downloads), `profile` (the summary's line, its labels with no entry of the same English in `profile`, and "Not set"), `conversationInEnglish`.
- Produces: `type CardText = keyof Catalogue["tutorial"]["cards"]`; `Part.text: CardText`; `Part.folded.text: CardText`; `cardText(t: Catalogue, key: CardText): string`, which gives each entry the labels it needs from `t`. `OPEN_DASHBOARD_TEXT` becomes the key `openDashboard`.
- Consumes: Task 1's fixtures.

- [ ] Write the failing tests: `cardText(en, …)` for every part equals Task 1's recording letter for letter; for each of es, fr, zh every card text differs from English, holds no English label of a control, and holds the language's own label of each control it names (`tests/tutorial/tutorialInLanguages.test.ts`, with the list of which card names which control written once and checked against the English texts too); the area passes the catalogue-wide tests (notes, examples, punctuation, glossary).
- [ ] Move the words. The components read `useTexts()`. `ProfileSummary` takes the roles, experiences and goals from `t.profile` and its labels from `t.profile` where the English is the same letter for letter, else from `t.tutorial.profile`; the language's name stays `languageLabel`. `app/tutorial/page.tsx` still gives English texts in this task, so no page changes yet.
- [ ] Translate the area into es, fr and zh under the constraints above. A folded card is its own entry.
- [ ] Run the checks; no English recording changes. Commit.

### Task 3: Questions before the run

**Files:** Modify `web/lib/tutorial/recording.ts`, `web/lib/tutorial/steps.ts`, `web/lib/tutorial/machine.ts`, `web/lib/tutorial/session.ts`, `web/components/tutorial/TutorialWorkspace.tsx`, `web/scripts/export-recording.mjs`, `web/scripts/recordingLib.mjs`, `web/tests/tutorial/*.test.ts`, `web/tests/helpers/screens.ts`.

**Interfaces:**
- `Recording.press` gains `questions?: string[]` (absent or empty: none). The turns are, in order: the example, the data reply, each question's reply, the run reply, the option, the report reply; so `turns.length === 5 + questions`. The shape's check allows `questions` and 5 or more turns; `version` stays 1.
- `readRecording`: each question's reply is among the chips the workspace shows after the turns before it; the first run is in the run reply's turn (`turns[2 + questions]`), and no turn before it holds a run; the Data check stays at `turns.slice(0, 2)`. Every "is among the replies" check uses what the workspace shows (`chipsFor`), not only the assistant's own suggestions.
- `stepsFor(questions: number): Step[]`: today's steps with, at the start of step 4, one press part per question (`target: "reply"`, `text: "question"`, `completes: { type: "reply" }`, `showTurns: 3 + i`, `press: { question: i }`), and every later `showTurns` raised by `questions`. `STEPS = stepsFor(0)` stays exported and is today's, part for part. `Part.press` is `"example" | "dataReply" | "runReply" | "option" | "reportReply" | { question: number }`; `pressText(recording, press): string` reads it.
- Every function of `machine.ts` that reads the steps takes them as its first argument (`currentPart(steps, state, narrow)`, `advance`, `skip`, `skipPart`, `completedStep`, `restore`); the workspace builds `stepsFor(recording.press.questions?.length ?? 0)` once.
- `saveProgress(state, replay, shape)` and `loadProgress(steps, shape)`, where `shape` is the recording's language and its number of questions as one string (`"es:1"`): progress saved under another shape comes back at the first part of its step, with the turns `steps` show before that step and the open sections, tab, view and sheet as saved. `KEY` becomes `epichat.tutorial.3`.
- `toRecording` (`recordingLib.mjs`) and the export script: five or more turns; `press` is read from the turns by position (first, second, the ones between, third from last, second from last, last), with `questions` left out when there is none, so an export of the English conversation is the file it is today.

- [ ] Failing tests: `stepsFor(0)` equals today's steps and `tutorial-cards.txt` does not change; a recording made in the test from the English one with a question turn inserted after the data turn (its reply one of that turn's chips) reads, plays from the first card to the last by `advance` alone with each step number completed once, and shows 6 turns at the end; the same with two questions; a question's reply that is not among the chips, a run inside a question's turn, and a turn count that does not match do not read. Skip step on step 4 passes every question and the run. Progress saved as `"en:0"` at step 6 loads under `"es:1"` at step 6's first part with 4 turns on show. `toRecording` of six turns gives `questions` of one, of five gives none and the English file's `press` exactly.
- [ ] Implement. Run the checks; no English recording changes. Commit.

### Task 4: A recording per language, and the tutorial in the page's language

**Files:** Create `web/lib/tutorial/recordings.ts`, `web/lib/tutorial/recorded.ts`; modify `web/lib/tutorial/recording.ts`, `web/app/tutorial/page.tsx`, `web/app/tutorial/report/route.ts`, `web/app/chat/page.tsx`, `web/components/tutorial/TutorialWorkspace.tsx`, `web/components/panel/ReportSection.tsx`, `web/scripts/export-recording.mjs`, `web/data/tutorial/NOTES.md`, the catalogue (`firstSteps.tutorialInEnglish` removed in four languages and in the notes), `web/tests/tutorial/*.test.ts`, `web/tests/app/pages.test.ts`, `web/tests/helpers/screens.ts`.

**Interfaces:**
- `readRecording(raw: unknown, texts: Catalogue): Recording | null`: today's checks with `texts` in place of `en`, plus `recording.report.language === texts.locale`. `loadRecording(): Recording | null` stays, the English one, for the tests that use it.
- `RECORDINGS: Partial<Record<Locale, unknown>>` (`recordings.ts`; `en` only until Task 7) and `recordingFor(locale: Locale, files = RECORDINGS): { recording: Recording; language: Locale } | null` (the second argument is for tests): the locale's own when it reads against its own catalogue, else English's, else null.
- `RECORDED: readonly Locale[]` (`recorded.ts`, no JSON import): the keys of `RECORDINGS`, held equal by a test.
- `TutorialWorkspace` takes `spoken: Locale`, the recording's language, and `languages`, the menu's.
- `node scripts/export-recording.mjs <conversation id> <owner email> [language] [folder holding .env.local]`: `language` defaults to `en` and must be a code of `LOCALES`; `en` writes `recording.json`, another code `recording.<code>.json`. Nothing else in the script changes; it still prints counts only.

- [ ] Write the failing tests. A Spanish recording for the tests is made in the test itself from the English one (the two catalogue texts replaced by Spanish's, the report's language set): it reads against `es` and not against `en`; with it in `RECORDINGS` (injected, not committed) `recordingFor("es")` gives it and `recordingFor("fr")` gives English; with one of its button texts changed it does not read and `recordingFor("es")` gives English. On a Spanish page with the English recording: the cards, the top bar, the list column and the Dashboard are Spanish, the conversation column is English inside an element with `lang="en"`, the welcome shows the English examples and the one the first card presses is among them, and the line above says the practice conversation is in English; on an English page there is no line and no `lang`, and `screen-tutorial-first-step.html` is unchanged. The practice report's route gives the recording's report and, for a wrong format, the message in the page's language (English: unchanged). The export script's file name per language, through `recordingLib.mjs` or a small exported function, without reading a database.
- [ ] Implement. The page: `recordingFor(await requestLocale())`; `<Texts locale={page}>` around the workspace; the conversation column inside `<Texts locale={spoken}>` and, when `spoken` is not the page's language, an element with that language's `lang` (`storedIn`); the message box keeps the page's texts. The menu: `offeredLocales(…)` as `app/chat/page.tsx` computes it. The chat's start page: `playable` is `recordingFor(locale) !== null`. `PracticeReport` marks the title and subtitle with the recording's language (`storedIn`).
- [ ] Review Focus 3: the workspace gives Task 3's `shape` from its recording; a test that progress saved under one language restores under another, and that the workspace started with saved progress does not track a second `tutorial_started`.
- [ ] Update `NOTES.md`: one section per recording, how a language's recording is made (the example of that language's welcome, then the same turns), the command with its language, and what to do when a wording change breaks a recording (it falls back to English; record again, never edit).
- [ ] Run the checks; no English recording changes but those this task names: none. Commit.

### Task 5: What the assistant is told; one indicator's name

**Files:** Modify `web/lib/chat/prompt.ts`, `web/tests/chat/prompt.test.ts`, `web/lib/i18n/catalogue/{en,es,fr,zh}/data.ts`, the test that holds the data labels.

- [ ] Failing tests: for a language in `RECORDED` the language block's "Still in English on the screen" line does not hold the word "tutorial"; for a language not in it the line begins "- Still in English on the screen: the tutorial's practice conversation; the citations…" and the rest of the line is today's; the blocks recorded for English do not change. `describeField(t, "age_distribution_pct", …).label` is "Age distribution pct" in English and a name in each of es, fr, zh that is not English.
- [ ] Implement: `translatedOnScreen(language, recorded: boolean)`, the caller passing `RECORDED.includes(locale)`; the label in the four `data.ts`, with the comment the file already uses for names kept as English showed them.
- [ ] Run the checks. Commit.

### Task 6: Each language read as a whole; documents

- [ ] For each of es, fr, zh, one reader agent (no code changes by the reader): given every card in order with what it points at, the buttons, the list column, the profile summary and the line, beside the English, and the glossary. It reports, per text: wrong, awkward, or a question, with a correction. Apply `wrong` and `awkward` to the catalogue when the correction keeps the constraints; append the questions to the owner's questions file outside the repository (`epichat-translation-questions-2026-12.md` in the EpiChat parent folder) under "the tutorial (stage 5)".
- [ ] `web/docs/DEPLOY.md`: a "stage 5" section (what changes, how a recording is made and exported, that a language without one plays the English conversation). The design: stage 5 marked done in the list of stages, its items of the "Found by" sections marked done, and a "Decided in stage 5" list with this plan's decisions and what the build added.
- [ ] Run the checks. Commit.

### Task 7: The three recordings (with the owner)

Not an agent's task: it needs the live site, the owner's researcher account and the owner's yes to the export.

- [ ] On the live site, on a page in each of es, fr and zh: the welcome's Kenya measles example, the reply that fetches the data, a reply to each question the assistant asks before it runs, the reply that runs, the "Try next" option under the run that is the vaccination campaign, the reply that asks for a report. A conversation that asked something anywhere else is left and a new one started.
- [ ] With the owner's yes: `node scripts/export-recording.mjs <conversation id> <owner email> <code>` for each; add each file to `RECORDINGS` and its code to `RECORDED`; run `tests/tutorial`. A recording that does not read is recorded again, not edited.
- [ ] Look at the tutorial in each language in a browser: every card finds its target, every step completes, the practice report opens in the language. Fill `NOTES.md` for each recording (date, Starsim version, the five messages). Commit.
