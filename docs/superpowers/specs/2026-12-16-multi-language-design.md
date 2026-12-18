# EpiChat in other languages: the interface, the assistant and the app's own sentences

Date: 2026-12-16. Size: a project in six stages, one pull request each, about 1,000 texts in three new languages. No database migration. Approved by the owner on 2026-12-16, with one number format for every language.

## Why

EpiChat is open to anyone with an email address since 14 December 2026, and the people it is meant for (public-health staff, students, modellers) do not all work in English. The owner asked for the interface in other languages, with a button to change the language, starting with a few main languages: Spanish, Chinese and French. The assistant should hold the conversation in the person's language.

The owner chose how far the first version goes (2026-12-16): **everything a person reads while working**. That is the pages, the assistant's replies, and the sentences the app writes itself: the notes and warnings with a run, the suggestion buttons, the parameter names, the report and the tutorial. Consent, terms, privacy and the sign-in emails stay in English, with a line saying so.

## Goals

- A person picks a language with a button and every page they work in shows in it; the choice is remembered.
- The assistant answers in the language the person writes in, and knows the language of the interface.
- The app's own sentences (run notes, warnings, suggestion buttons, parameter names, report, tutorial) are in the person's language.
- Dates are written the way that language writes them; numbers are written one way that no reader can misread (see "Numbers").
- Adding a language later is one new file of texts plus a reader's check, with no code change elsewhere.
- A language is offered to the public only when the owner switches it on, after a fluent reader has checked it.
- For a person using English, nothing changes: the same words, the same behaviour of the assistant.

## Non-goals

- Translations of the consent form, the terms of use and the privacy notice, and of the sign-in emails. They stay in English; a line in the person's language says so. (Whether a person can agree to the study from an English form is a question for the review board: item 5 of the owner's to-discuss list.)
- The public website (`docs/`), the Researcher view (`/admin`), the Streamlit app.
- Languages written right to left, and Traditional Chinese. "Chinese" here is Simplified Chinese.
- Texts already stored: conversations, runs and reports made before a switch keep the language they were made in. No stored row is rewritten (the owner's rule on old runs).
- The simulation service's own messages. The Python side keeps writing English; the web app translates what has an id and shows the rest as technical detail.
- The comments in the downloaded Starsim code, and the titles, notes and populations of the literature estimates (246 entries of `disease_refs.json`): English in this version.
- What the assistant reads. Tool descriptions, the parameter registry, the system prompt and tool results stay English.

## Anti-goals

- A number read wrongly because of its separators (1.234 taken for one and a bit).
- A sentence half in English and half in another language, from a translated frame around an untranslated piece.
- A translated term that changes the scientific meaning (attack rate, seeding, fit, compartmental and agent-based model).
- Any change in what the assistant is sent when the language is English, or a break in the parity between the TypeScript texts and the Python ones (`tests/sim/parity.test.ts`).
- A language shown to the public before a fluent reader has read it.

## What a person sees

- **The button.** A language menu in the top bar of the signed-in pages, and on the sign-in page, the shared-conversation page and the first-steps pages. It lists each offered language by its own name (English, Español, Français, 简体中文). It is not shown when only one language is offered.
- **Which language at first.** In order: the language chosen with the button on this browser; the browser's own language when it is an offered one; English.
- **Remembered.** The button stores the choice in a cookie on that browser. It does not touch the profile's "Preferred language": that is a survey answer the Researcher view counts to learn which languages to support, and a Portuguese speaker who picks Español must stay counted as Portuguese (builder check 2; my call). On a new browser the person gets the browser's language and can press the button again.
- **The assistant.** It answers in the language the person writes in, as it does today, and its own suggestion buttons and its recap of decisions are in that same language, being part of the reply (builder check 6; my call). It is also told the interface language, and uses it when it names a part of the screen ("la pestaña Perfil", not "the Profile tab") and when a message does not show the person's language (a pasted table, or a message the app wrote, such as a pressed button's) and opens the conversation; later in a conversation such a message is answered in the conversation's language.
- **Suggestion buttons** are in the interface language, and pressing one sends that text as the person's message, as today.
- **A switch in the middle of a conversation.** Labels the page builds from stored values follow the new language at once (panel sections, parameter rows, chart labels, the line of tools used). Sentences that were written and stored earlier stay as they were written: the assistant's replies, the warnings and notes of earlier runs, earlier reports. A new run or report is in the new language.
- **The report** is in one language: the interface language at the moment it is written. The assistant is told to write every section of it in that language, the decisions included, even when the conversation is in another; the fixed parts are in it too. It stays in that language.
- **What stays English, and says so.** The whole agreement part of the first-steps page stays in English: the consent form, the links to the terms and the privacy notice, and the controls under them ("I am 18 or older", "I agree to the terms of use…", "Join the study", "Use EpiChat without joining"), so that a person agrees under exactly the wording that was approved (builder check 3; my call, until the review board answers item 5 of the to-discuss list). A line in the person's language above it says this part is in English. The same line appears wherever the terms or the privacy notice are linked. Technical detail of a failure is shown in English under a translated heading: the simulation service's message, Starsim's error in "Repairs", and a refused setting (`CONFIG ERROR…`, which names internal fields and is written for the assistant; the assistant explains it in the person's language) (builder check 5; my call).
- **Dates** follow the language. **Numbers:** see "Numbers" below.

## Numbers (decided by the owner, 2026-12-16)

Spanish does not have one way to write a number: Spain and most of South America write 12.345,6, while Mexico, Central America and Peru write 12,345.6. French writes 12 345,6. A person who meets "1.234" or "1,234" cannot always tell one and a bit from twelve hundred, and the counts a person attaches are read the English way today ("1.234" is one and a bit). Two ways:

- **Chosen by the owner: one way of writing numbers in every language, the one used today (12,345.6).** It is what the data files, the charts, the Starsim code and the attached counts already use, and it cannot differ between what the person reads, what the assistant writes and what the app reads in. The assistant is told to write numbers this way in every language. It looks foreign in French and in the Spanish of Spain.
- *Each language's own way.* Reads naturally in French, splits Spanish readers, and needs the reading of attached counts and of numbers in button messages to follow the language too, with a warning when a file is ambiguous.

The owner chose the first on 2026-12-16 ("Let's use one number format for every language").

## Approaches

**Where the translated texts live**
- *A translation library (next-intl 4, which supports Next 16).* Message files per language in the library's notation for plurals and numbers. The compiler cannot tell that a language lacks a text or passes the wrong numbers, and about 550 texts that the app builds from numbers would be rewritten in that notation.
- **Chosen: our own typed catalogue.** One TypeScript module per language; each text is a string or a small function of its numbers. English is the source; the other languages must match its shape, so the build fails when a text is missing or takes different arguments. Nothing new is installed. Plurals and numbers use the platform's `Intl`.
- *Translating with the model as pages load.* Dropped: nobody can review it, and it costs on every page.

**How the chosen language is carried**
- *In the address (`/es/chat`), as Next's guide shows.* Every page moves under a new folder and every link, redirect and sign-in return address changes.
- **Chosen: a cookie.** Addresses stay as they are. Every page that shows text is already rendered per request.

**Sentences the app writes during a run and stores**
- **Chosen: written in the person's language at that moment.** The functions that write them take the catalogue of a language; they are called once in English for the assistant and once in the person's language for the screen. An earlier run keeps its language after a switch.
- *Stored as a code with its numbers, turned into text when shown.* A switch would re-translate earlier runs too, but it changes what is stored for about forty kinds of note, and rows stored before the change would stay English anyway.

The owner left the how to me; these are my picks, stated to the owner on 2026-12-16.

## Decided how

**One audience for each text.** Today several strings serve two readers: the person and the assistant. They are split. What the assistant reads stays the English it reads today, byte for byte; what the person reads comes from the catalogue. This applies to: the warnings and notes of `configure_simulation` and `run_simulation` (`content` keeps English; `payload` and `runs.warnings` get the person's language), the enum labels (`ROLE_LABELS` and the others, lower-cased into the assistant's "About" block), the chart view names sent as `chart_views`, and the tool failures shown verbatim (`CONFIG ERROR…`, `SIMULATION ERROR…`). The parity test with Python keeps running on the English catalogue.

**Identifiers before translation (stage 0).** Code that today recognises a thing by its English label is changed to use an id, with no visible change. Known places, from the inventory of 2026-12-16 (the builder confirms each and looks for more):
- `headline.ts` (`SO_FAR`, `startsWith("Peak")`), `report/compose.ts` (`startsWith("R₀")`), `client/parameters.ts` (rows matched by label; `SourceTag` values that are the displayed words);
- stored notice texts compared later: `KEPT_NOTICES` (`db/turns.ts`), `STOPPED_NOTHING` (`Chat.tsx`). Rows stored before the change hold the English sentences, so the comparison must keep recognising those;
- `isStateAges` and `sourceOfCitation`, which compare or parse citation text. Citations stay English in this version, so these only need a note that they depend on it.

**The catalogue.**
- English is the source of truth and holds the texts exactly as they read today. The only English wording that changes is listed under "Wording for the owner".
- Each language is a module both the server and the browser import; a catalogue is never passed from a server component to a client one (its functions cannot cross). The browser loads English and the active language, not all of them.
- Plain functions that build text (`lib/client/*`, `lib/tools/*`, `lib/report/*`) take the catalogue as an argument. Components get it from the page's language.
- Language codes: `en`, `es`, `fr`, `zh` (Simplified).
- A text with a count has a form for each plural class the language has.
- A missing translation cannot happen at build time. A language file may not hold English sentences copied unchanged, apart from a short list of names that are the same everywhere (EpiChat, Starsim, R₀, SEIR).

**Offered languages.** A setting, `OFFERED_LANGUAGES` (default `en`), lists the languages the button offers. A language in the catalogue but not in the setting cannot be reached, by cookie or browser language either, with one exception: a researcher account is offered every language in the catalogue, so that the owner can try a language on production and make its tutorial recording before it is public (builder check 8; my call). The owner adds a language in Vercel when its reader has approved it. Local runs can offer all of them.

**The language of a request.** Resolved once per request on the server, in the order under "What a person sees" (the cookie is readable in route handlers too; the proxy's matcher need not change), and used for the page, for `/api/chat` (the tools' display texts and the assistant's block) and for the other API routes' messages. The root layout sets `<html lang>`.

**What the assistant is told.** A short block added to its instructions when the interface language is not English, built from the catalogue so that it cannot drift from the screen:
- the interface language, and when to use it;
- the names of the parts of the screen it refers to, in that language (the Dashboard, the two tabs, the six stages, the chart views, "Download Starsim code"); stage 2 (Task 13) also gives the six sections, "Model diagram", "Use this value", the views of the comparison of runs, Share, the account menu's "Usability study" and the Dashboard button's short form on a phone where it differs, because the instructions send the person to each of them, and says which part is meant where one name stands for two;
- the forms that buttons send in that language, which it must recognise as today: "Use <disease> reference N for …", the header of attached counts, the "Try next" options;
- the word for a run and its number ("Run 3"), which it must use so that the report's check of run numbers (`writeReport.ts`) works; that check learns each language's word;
- how numbers are written (see "Numbers");
- that a report is written in the interface language.

The fenced blocks the code parses (`next`, `recap`) and `stage:` lines keep their English keywords. In English the instructions are unchanged.

**Privacy and the profile.** The survey answer "Preferred language" stays what the privacy notice says it is: collected, not given to the assistant, not used to set anything. What is new is the interface language: a cookie on the person's browser, and one line told to the assistant. The privacy notice gains a sentence on that, and the profile's note loses "EpiChat's pages stay in English for now" (see "Wording for the owner"). The notice's date and `TERMS_VERSION` stay as they are unless the owner says otherwise, as with the sentences added on 16 December; moving them sends every person through the agreement again (builder check 7).

**Numbers and dates.** Numbers keep today's helpers and format in every language, and the reading of attached counts does not change. Dates use the language's long form in place of the fixed en-GB one. Plural forms follow the language (`Intl.PluralRules`).

**Text from the simulation service.** Diagnostic titles are translated in the web app by the diagnostic's id and its evidence (15 ids). "Try next" options are rebuilt in the person's language from the lever's structure where the web app can; an option it cannot rebuild is shown in English whole, never in a mixed sentence. The diagram's flow names are translated by id. Error text and Starsim's exception text are technical detail.

**Diseases and countries.** The 16 disease names get a translation each, and each language adds its own names and common spellings to the matching of a disease in the person's text (`detectDisease`); the matching must work for Chinese, which has no spaces between words. Country names shown to the person come from the platform's names for the language (`Intl.DisplayNames`) where a country has one, with the catalogue for the regions; the assistant keeps the English names. These names differ from the United Nations' names in English (item 4 of the owner's to-discuss list), so the English list is left as it is.

**Fonts.** Spanish and French use the fonts of today (the builder checks every accented letter and ¿ ¡ « » are present, adding the extended subset if not). Chinese uses the reader's own system fonts through a font list, with no web font to download. The report's PDF and its figures must show Chinese: the PDF already switches font for Chinese text, the figures do not yet. Done in stage 4 (Task 7): the figures and the model's diagram draw Chinese with `sim/fonts/NotoSansSC-Regular-subset.ttf`, a cut-down copy of Noto Sans SC Regular (about 2.0 MB; SIL Open Font License 1.1, `sim/fonts/OFL.txt`) made by `sim/fonts/make_subset.py` from the upstream font at the commit `sim/fonts/README.md` names, after DejaVu Sans, so Latin text is drawn as before; a Chinese report's PDF embeds the same file, with DejaVu Sans for a character it lacks and reportlab's STSong-Light, not embedded, when a character is in neither; the Word file names no font. The file ships in the repository because the service downloads nothing when it runs. The report's HTML sets Chinese in the pages' serif list after Georgia.

**The tutorial.** The step texts are in the catalogue. The practice conversation is a recording of a real conversation, tied by tests to the live suggestion buttons, so each language gets its own recording, made the way the English one was (run once in that language on the live site under the owner's researcher account, which is offered the language before it is public; exported by the existing script; the owner approved that export for English on 2026-11-21 and is asked again for the three languages). Until a language has its recording, its tutorial plays the English one, with a line saying the practice conversation is in English.

**Translations and their readers.** I write them. Each language gets a glossary of about 60 terms first (run, scenario, attack rate, seeding, fit, compartmental model, agent-based model, contact matrix, and the names of the parts of the screen); it is a file in the repository, and a test holds the catalogue to it for the terms that can be checked mechanically. The owner finds a fluent reader for each language, an epidemiologist where possible. Building does not wait for the readers (builder check 4; my call): only switching a language on does. A reader does not read code: a script writes, for each language, one page listing every text beside its English, with the texts that take numbers shown filled in with examples; the reader marks that page, and may also try the language on a local run or as a researcher account. A glossary term a reader changes is changed everywhere by the test's help.

## Stages

Each is one pull request, and English is unchanged after each.

0. **Identifiers.** Labels stop being used as ids; display text and assistant text are split where one string served both. No visible change.
1. **Foundation.** The catalogue, the language of a request, the cookie, the button (hidden while one language is offered), `OFFERED_LANGUAGES`, `<html lang>`, fonts, the date formatter, the readers' page, the assistant's block, the privacy and profile wording. The sign-in page and the top bar are moved to the catalogue as the proof.
2. **The interface.** Every component and page except `/admin`, and the text builders of `lib/client`, moved to the catalogue. Glossaries, then Spanish, French and Chinese. After this stage a language can be offered (the owner's version A).
3. **The app's sentences.** Chat notices and failures, API messages, sign-in messages, suggestion buttons, tool failures, run notes and warnings, diagnostics and "Try next", disease and country names. Done on branch `i18n-sentences` (plan `docs/superpowers/plans/2026-12-17-multi-language-stage-3.md`), except the titles of a run's automatic checks and a run's warnings in a report, which moved to stage 4 (see "Decided in stage 3" below).
4. **The report.** Fixed parts, date, figures, the PDF, the check of run numbers, and a file name for a title with no Latin letters. Done on branch `i18n-report` (plan `docs/superpowers/plans/2026-12-18-multi-language-stage-4.md`), except the report of the tutorial's recorded conversation, which waits for stage 5 with the tutorial (see "Decided in stage 4" below).
5. **The tutorial.** Step texts and one recording per language.

### Found by stage 0's review, for the plans of the later stages

Stage 0's whole-branch review (16 December 2026) searched for every place left where behaviour depends on text a person reads. None of these changes anything while the text is English; each must be in the plan of the stage named, because most fail without an error.

Stage 1:
- `components/signIn/fields.tsx:30` builds a sentence by lower-casing a label and joining it to English.

Stage 2 (the interface), all done; the profile's list of languages moved to stage 3:
- `defaultRows` (`lib/client/parameters.ts`) returns `[label, value]` pairs and `components/panel/RunsSection.tsx` keys them by label: return the id with them. Column headings are used as React keys in `components/ByAgeTable.tsx` and `components/panel/ParametersSection.tsx`. Done in stage 2 (Tasks 7 and 9).
- `ViewRow.id` and `ParameterRow.id` are plain strings: make them a union (with `library_${string}` for the library rows) so the compiler demands every label in every language. The ids `ran_as` (report) and `run_as` (parameters) are one letter apart: rename one. Done in stage 2 (Task 7: `ViewRowId`, `ParameterRowId`; `run_as` is now `solver`).
- `plainLabel` (`lib/client/activity.ts`) assumes "emoji, space, words"; `lib/client/format.ts` strips a leading ", " (about lines 243 to 263) and makes a singular by cutting the unit's last letter (line 69); `ParametersSection.tsx:122` lower-cases a title into a sentence. Done in stage 2 (Tasks 5, 6 and 7).
- Before this stage touches a text builder that a tool also imports, a test must pin each tool result's `content` (the first of the checks below; it does not exist yet). The shared builders: `runViews` (`lib/tools/runSimulation.ts`), `countryName` and `fitText` (`configureSimulation.ts`, `fetchDemographics.ts`, `contactSettings.ts`, `lib/profile/about.ts`), `referenceValue` (`chosenReference.ts`), `sourceOfCitation` (`population.ts`), `describeField` and `formatQuantity` (`lib/sim/scriptSources.ts`, which writes the comments of the downloaded code). Done in stage 2 (Task 1: `tests/i18n/englishUnchanged.test.ts`).

Stage 3 (the app's sentences), all done or decided:
- The practice conversation matches the recording's English button texts against the live buttons (`lib/tutorial/recording.ts:43-49`, `components/tutorial/TutorialWorkspace.tsx`, `components/RunSummary.tsx:89`). Once the drafts and "Try next" labels are translated, a language still playing the English recording finds no matching button and the step never completes; no test fails. The practice conversation must show its buttons in the recording's language until stage 5 gives each language its own recording. Done in stage 3 (Task 3): the tutorial stays English inside, in English's texts, and compares its recording with English.
- `detectDisease` (`lib/disease/db.ts`) matches English keys and aliases with ASCII word boundaries, which never match beside an accented letter or inside Chinese text; `chosenReference` then refuses a reference as another disease's. It needs translated aliases and a rule that is not `\b`. Done in stage 3 (Task 2): `lib/disease/otherNames.ts` (server only) names the 16 diseases in the three languages; a name of Latin letters matches between characters that are not letters, with or without its accents, a Chinese name anywhere, longest first; a word two languages share is read in the page's language, and English text is read as before.
- Forms that take a name from a list must send the key: the disease (`diseaseKeyOrText`, `lib/profile/schema.ts`) and the country (`countryIso3For`, `lib/client/profile.ts`; `lib/profile/homeCountry.ts`). A translated disease name would be stored as typed text with no error. Done in stage 3 (Task 2): a name is matched against the page's names and the English ones, and the form sends the key or the ISO3 code; text no list has is sent as typed.
- Moved from stage 2, whose profile forms keep their English lists: if the profile's list of languages is translated, the form must send the language's code: `languageCodeFor` (`lib/languages.ts`) matches English and native names only, and an unmatched name is stored as typed text with no error. Decided in stage 3: the list stays English, and the profile says so in the page's language, so `languageCodeFor` is unchanged; translating the list waits for a later stage, with this change.
- `components/Chat.tsx` recognises the attach note by its sentence (`note === STOP_FAILED`): keep a kind beside the text. Done in stage 2 (Task 4: `BoxNote.kind`).

Stage 4 (the report), all done:
- The check of run numbers (`namedRuns`, `lib/tools/writeReport.ts`) reads the word "Run", " and ", " to " and English unit words; in another language it matches nothing and lets a wrong run number through. Done in stage 4 (Task 5): it reads a numbered run in Spanish, French and Chinese beside the English pattern, which is untouched.
- `wordCount` (`lib/report/document.ts`) counts by spaces, which is wrong for Chinese; the file name of a title with no Latin letters (`slugOf`, already in this design). Done in stage 4: `wordCount` counts in characters when more than half of what it counts is Han (Task 4); a report's file is named twice, in the title's own letters (`filename*`) and in ASCII without accents (`filename`), by `lib/report/fileName.ts` (Task 6).
- The "so far" rule is written twice (`SO_FAR` in `lib/sim/headline.ts`, `soFar` in `lib/report/compose.ts`): export one. `compose.ts` puts the Population row at a fixed position, compares a row's value with "—", and builds a sentence by lower-casing a diagnostic's title (about line 190; the other lower-cased label, about line 245, went in stage 2, Task 10). Done in stage 4: one rule, `soFarCells` (`lib/sim/headline.ts`), for the report and the Dashboard's tiles (Task 2); the Population row goes after the Country row, or the Model row when there is none, and an absent country reads "not set" (Task 3); a check's note is written from the catalogue by the check's id and evidence, and only an English report, or a check the catalogue does not know, lower-cases the service's title (Task 2).

Stage 5 (the tutorial):
- `lib/tutorial/steps.ts:75` builds a sentence by lower-casing a title.

Staying English, so safe as they are (each has a comment saying so): citations (`isStateAges`, `sourceOfCitation`, `lib/tools/sources.ts`) and the data layer's descriptions (`RunsSection.tsx`, "hospital beds").

### Found by stage 1's review, for the plans of the later stages

Stage 1's whole-branch review (16 December 2026) left these to the plans of the later stages. None of them changes anything while only English is offered; the first group must be done before any language is offered, and each of the others must be in the plan of the stage named.

Before any language is offered (gates for stage 2's plan):
- The top bar on a phone. With the language menu and Share in it, the bar is estimated to overflow below about 430 px wide, and the Dashboard button can wrap ("Tableau de bord"). Nobody has looked at it in a browser while signed in. Lay the bar out for 320 to 430 px with the menu, in every language, and look at it. Laid out in stage 2 (Task 4, with a test); the look in a browser, at 320, 360, 390 and 430 px in each language, is in Task 14's list.
- The language block tells the assistant to write a report in the interface language, but the report's fixed parts and the check of run numbers (`namedRuns`) stay English until stage 4. Stage 2's plan decides: hold that line of the block back until stage 4, or tell the assistant which parts stay English until then. Done in stage 2 (Task 13): the block tells the assistant to write a report in English unless the person asks for another language, to say so in one sentence, and to name a run "Run 3" in a report in any language.
- A page that is not in English gets its texts in a separate chunk, loaded at low priority. Try it on a slow connection, and check that an update arriving before hydration cannot blank the page. In Task 14's browser list (Chrome's "Slow 4G").
- `docs/docs.html` says the app's own labels stay in English, which stops being true when a language is offered. Done in stage 2 (Task 13): "the app's own labels are in English, or in a language its menu offers"; the wording is the owner's to approve in the pull request.

Stage 2 (the interface), all done:
- Numbers inside entries: `signIn.resendCodeIn` and `signIn.passwordRules.length` put a raw number into the sentence. That is fine for small counts, but an entry written the same way for a large count would print 12345, against the decision that numbers are written one way. Write the rule at the top of `en.ts` (an entry formats a number through the shared formatter), and add a test that calls the count entries with 12,345. Done in stage 2 (Task 2).
- The catalogue test treats any function with an argument that is not a string as a count, and calls every argument with numbers. Entries that mix a name and a count, and sentences that spell a count out ("one run"), will need a list of exemptions. Done in stage 2 (Task 2: the bare numbers are listed by entry and argument).
- Context for the reader: a short label reaches the readers' page with no note on where it appears, because the notes in `en.ts` are comments. A map of notes keyed by path, shown as a fourth column, needs no change to the entries. Done in stage 2 (Task 3: `lib/i18n/notes.ts`).
- A tab left open in the old language: after a switch in another tab, the stale tab's next chat turn reads the new cookie. Reload the tab when it gets the focus, if the cookie differs from the page's language and no reply is running. Done in stage 2 (Task 12).
- The parts that stay English inside a page in another language (the agreement, technical detail) get `lang="en"` on their own element, so that `<html lang>` does not claim them. Done in stage 2 (Task 2's `useEnglish`, used by Tasks 4 to 11).
- The human check's widget (`widgetOptions` in `web/lib/signIn/humanCheck.ts`) passes no language, so it follows the browser, not the chosen language. Done in stage 2 (Task 11).
- Keep the text typed in the composer across the menu's reload. Done in stage 2 (Task 12).
- `clientImports.test.ts` does not see `"use client"` after a block comment, nor an import that reaches the catalogue index through a helper. The second becomes real when `lib/client/*` moves. Done in stage 2 (Task 2).
- `layout.test.ts` matches the exact formatting of the dynamic imports. Done in stage 2 (Task 2).
- The language menu on the shared-conversation page and the first-steps pages, as this design has it. Done in stage 2 (Task 11).

Stage 3 (the app's sentences), all done or decided:
- Give the chat route a helper that takes the signed-in address it already has, so `requestLocale` does not look the person up a second time on each turn, and pin with a test that the language is read before the stream starts. Done in stage 3 (Task 6): `requestLocale({ email })` takes the person the gate already has, and the chat route reads the language before the stream starts.
- Decide whether sentences that only the server uses stay out of the browser's chunk. Decided in stage 3: every text stays in the one catalogue, also those only the server uses, so that the compiler's, the glossary's and the readers' checks hold for them. Measured in Task 9 (`next build` of the stage's start and of its end; the script a first visit loads, in English): the shared chunk that holds the English catalogue, which every page loads, grew by 35,636 bytes (10,501 gzip), with the texts only the server uses. The sign-in page loads 840,744 bytes (243,185 gzip) against 804,853 (232,657); the chat page 1,717,809 (484,425) against 2,041,772 (568,245), smaller because the disease database no longer reaches the browser (Task 2). Most of what the sign-in page gained is the notes area (`notes.ts`: 364 of the 582 lines stage 3 added to the English catalogue), the notes and warnings the tools write on the server; of it, the browser reads only a fit's notes (`notes.fit`, `notes.sentences`), which the fit chart words from the stored result (`components/FitChart.tsx`). The size stays as it is (ruling S23).
- The assistant's language block (`languageBlock`, `lib/chat/prompt.ts`) has three lines that hold for stage 2 only: what is still English on the screen (the welcome's suggestions, the options under a run, the tutorial, a fit's notes, the warnings and the sources); the messages the app's buttons send in English, which quotes every text of `INTRO_QUESTIONS` (`lib/client/welcome.ts`) and `DRAFTS` (`lib/client/drafts.ts`) and names the levers' labels, "Use this value" and attached counts; and the answer line, which answers such a message in the conversation's language. As each of these is translated, change all three with it: take the welcome's and the drafts' texts out of the quoted list once they are translated, and tell the assistant the forms the buttons then send in the language, which it must recognise as it does today: "Use <disease> reference N for …", the lines of attached counts, the "Try next" options (see "What the assistant is told"). Done in stage 3 (Tasks 3 and 7): the assistant is told the messages the buttons send in the page's language beside their English forms; that the app's notes and warnings show in the page's language, which it reads in English and says in its own words, never quoting the English; that still English on the screen are the tutorial, the sources, the technical detail of a failure or a repair, and the website with the terms and the privacy notice, which it quotes exactly; and, where the menu shows, where it is and what it changes.
- Text that stays English in stage 2 is written in `lib/` with the English catalogue, which a module may import for that purpose (stage 2's ruling P4): among them `referenceMessage` (`lib/client/references.ts`), `calibrationNotes` (`lib/sim/calibration.ts`) and the lines of attached counts (`lib/counts/table.ts`). A sentence written there by mistake in English is found by Task 14's test of each page. Done in stage 3: these take the page's catalogue (Tasks 3 and 5), and what the assistant, the report and the downloaded script read still passes `en`. The test of each page (`tests/i18n/pagesInLanguages.test.ts`, Task 9) makes its pages from conversations held in each language, and lists each text that stays English with why (`KEPT`), a closed list.
- A name (a disease, a country) or a quoted text (a study's title, a stored note) inside a translated sentence is not marked with `lang` in stage 2 (ruling of Task 5): marking it needs pieces instead of strings in every builder. A screen reader reads such a name with the voice of the page until this stage translates the names. Two places of the same kind: a study's metric (CFR, IFR) inside a value (Task 8), and Starsim's own state names that the diagram does not know, in its `aria-label` (Task 9). Done in stage 3 (Task 2) for the names: a disease's and a country's are the page's language. A quoted text is still not marked inside a sentence, nor are the two other places.
- A data source's stored title ("WorldPop 2020, UN-adjusted; from Starsim's place data") stays English, like every citation, because it is stored with the data and read by the assistant (ruling of Task 7). Decide here whether it stays so. Decided in stage 3: it stays English, with the citations.

Decided in stage 3 (the plan's rulings, and what Task 9's readers changed):
- Country names are a file made once by a script (`web/scripts/countryNames.mjs`) from the Unicode list and kept in the repository; Spanish names are Latin America's Spanish (the list `es-419`); the UN's groups of countries are translated by hand, one name for each region. The names the Unicode list gives otherwise than the UN (Taiwan, Palestine, Kosovo, the Falklands, the Holy See, Saint-Martin, Hong Kong, Macao, the two Congos) stay as the list gives them until the owner decides.
- English disease names are written out in the catalogue, held to the database by a test, so the database stays out of the browser's script. On a page in another language every language's disease names are matched, longest first; on an English page the English names come first.
- A note's language is kept beside it (`language` on a payload and on a notice; absent means English). A stored run keeps its warnings in English, for the report and the Researcher view; the page shows those of its payload. A notice stored with a code is worded by the page in its own language; one stored before this stage without a code shows its English, marked.
- An option under a run is translated only where the English rebuilt from its one intervention is the service's label letter for letter; any other keeps the service's English sentence, whole, marked, and the button sends it. The options take the chips' shape on every page.
- Numbers: "under 6000 characters" became "6,000" in English too, and "1 days" became "1 day" in English in a fit's notes and the calibration's delays (a literature warning, which the Python package writes, can still say "1 days"). A run's length is shown in days below a year and in years from a year up when two decimals hold it, else in days; result tiles answer to the width they are given.
- Whole warnings in the Data and Runs sections stay one paragraph, separated by a space in every language.
- The titles of a run's automatic checks and a run's warnings in a report wait for stage 4: only the report shows them.
- French has a no-break space before : ; ! ? % and inside « », Spanish before %. The fitted day the counts start on has one name in each language, the Parameters section's, with a glossary term; an intervention's start day keeps its own.

Stage 4 (the report), all done:
- Moved from stage 3: the titles of a run's automatic checks (a diagnostic's `title`, which only the report shows), and a run's warnings in a report. The stored run keeps its warnings in English (`runs.warnings`; the row has no language and no migration was allowed), so the report takes them in the person's language from the run's payload, which keeps them so, or writes them anew from the catalogue. Done in stage 4 (Task 2): the report writes them anew from the catalogue, by the check's id and evidence, only where the catalogue's English words are the service's title letter for letter; a check it does not know, or whose title has changed, keeps its whole note in English.
- `web/lib/i18n/dates.ts` repeats one options object four times: tidy it when `longDate` gets its first caller. It has callers since stage 2 (`lib/client/profile.ts`, `lib/client/share.ts`), and the object is still repeated. Done in stage 4 (Task 3): one options object, `LONG`.
- The check of run numbers must learn each language's word for a numbered run (`common.run`): "Simulación 3", "Simulation 3", "第 3 次运行". In Spanish and French the word also means a simulation in general (ruling of Task 3), so the check reads the word with its number only. Until then the language block tells the assistant to write a report in English unless the person asks for another language, and to name a run "Run 3" in a report in any language (Task 13): change those two lines of the block when the report and its check are in the language. Done in stage 4 (Task 5): the check reads the word with its number only, and the block tells the assistant to write the report in the page's language, its title and decisions too, and to name a run as the pages do, in a reply and in a report.

Decided in stage 4 (the plan's rulings, and what Task 8's readers changed):
- A report is written in the language of the page it is written from and keeps it: the report's row, its document and the tool's payload record the language (a payload names it only when it is not English, so an English one is as before), and the Dashboard, a shared conversation and the four downloads show the report in it whatever page opens it later. What the assistant reads stays English. A report stored before stage 4 has no language and is read as English.
- Inside a report in another language stay as written: EpiChat, Starsim and "web" (names); citations and the names of data sources, as in the Data section; Starsim's own statement of a rate or duration, and its names of states the catalogue has no words for; a repair's error and its field names; a check of a run whose title the catalogue does not have letter for letter, whose whole note stays English rather than half a sentence; and what the assistant wrote, as it wrote it. `web/tests/report/reportInLanguages.test.ts` lists each with why (`KEPT`, `KEPT_IN`).
- The check of run numbers reads English, Spanish, French and Chinese whatever the report's language, the union of what each reads, in the order the text names the runs.
- A download's name is the title in its own letters (`filename*`, RFC 5987), with an ASCII name without accents (`filename`) for a browser that reads only that; a title in ASCII gives the name and header it always did. The Word and PDF buttons prefer `filename*`.
- In the Word and PDF files a table of two columns takes its two headers from the document (`keyValues.columns`, which a report not in English always carries); an English one keeps Setting and Value.
- On a narrow screen (40rem and below) a table of a Spanish, French or Chinese report's HTML scrolls in its own box (Task 8: at 360 px a Spanish or French table of results is wider than the page, and in every language so are a table of data sources with long references and the appendix's with many runs). English keeps its page as recorded, its wide tables (the data sources, the appendix) running past a phone's page as before: whether it takes the same rule is the owner's to decide. A table of results with many columns (the library model's, with its measures) is wider than an A4 page in English, Spanish and French, and its last column is cut in the browser's PDF; Chinese fits.
- The corrections of the assistant's reading (Task 8) are in the catalogue, but for three kinds held back: a wording that changes how often an entry writes its number (Chinese 全部 in `report.results.allDiedOut`, whose count is written twice; three Chinese notes on delays and degrees of freedom were reworded to write theirs once), one that takes apart a text an entry is given (French "65 ans et +" for an age group), and an article before a run's name, a question below. No fluent human reader has read the report yet.
- Waits for stage 5: the tutorial, and the report of its recorded conversation.


Stage 5 (the tutorial, and the website):
- The language block names the tutorial among the parts still English on the screen: take it out when every language has its own recording.
- The website (`docs/`) stays English (a non-goal). In stage 2 its one cell on other languages (`docs/docs.html`, "A question in Spanish, French, Chinese…") became "Replies in that language; the app's own labels are in English, or in a language its menu offers", true before and after a language is offered; no other page says the app is in English only (searched in Task 13).

For the readers of each language (not defects): Spanish "Mejor envíame un código por correo" drops "sign-in" and is more casual than the sentences around it; Spanish mixes forms of Spain ("Comprueba", "caducó") with one of the Americas ("Te enviamos"), all understood everywhere; Chinese has 仪表板 where 仪表盘 is more common; French keeps a comma before "ou" in two sentences. From stage 2: a numbered run is "Simulación 3", "Simulation 3" and "第 3 次运行" (in Spanish and French the word also means a simulation in general); the diagram's French state "Sans symptômes" drops "infectieux" to fit the width of its box. From stage 3, the questions of the assistant's reading: in Spanish, "gripe" or PAHO's "influenza", and whether the country names stay Latin America's (es-419) or become Spain's (es), es-419 being the worse for two ("Bosnia-Herzegovina", "Timor Oriental"); in French, the labels of meningococcal disease, Ebola and RSV ("Infection à méningocoque", "Maladie à virus Ebola", "Virus respiratoire syncytial"), the UN's names where the list has others ("Bélarus", "Timor-Leste", "Türkiye" for "Biélorussie", "Timor oriental", "Turquie"), and the style of the group names ("Afrique de l'Est" or the UN's "Afrique orientale"); in Chinese, the disease names 新冠病毒感染, 呼吸道合胞病毒 and 埃博拉病毒病, 斯威士兰 or 埃斯瓦蒂尼, 东非 and 西非 or 东部非洲 and 西部非洲 as the UN's table has them, 超出文献范围 for a value below the range, and the space between two warnings. In all three, the names of the sensitive places (Taiwan, Palestine, Kosovo, the Falklands, the Holy See, Saint-Martin, Hong Kong, Macao, the two Congos) are the owner's to decide. From stage 4, the questions of the assistant's reading of the report: in Spanish and French, an article before a run's name in running text ("con respecto a la Simulación 1", "par rapport à la simulation 1"), which the check of run numbers must then still read; in Spanish, "Parámetro" or "Elemento" as the header of the report's tables of settings, and the colons and capitals of the Interventions row ("Simulación 2: Campaña de vacunación: …"); in French, "l'échantillonneur … ne s'était pas stabilisé" or the field's "n'avait pas convergé", and the unit of an age group in a chart's legend ("65+ ans", which needs a new entry); in Chinese, （迄今） or （截至运行结束） for a figure of a run that ended early, and 感染者的死亡比例 or the field's 感染病死率.

## Wording for the owner

- The profile's note under "Country you are based in" and "Preferred language", which loses "EpiChat's pages stay in English for now".
- The line saying the agreement part is in English only, in three languages.
- The privacy notice's new sentence on the interface language and its cookie.
- Every translation, through its reader.

## Left to the builder

- Where the catalogue lives and how it is split by area; the names of the lookup functions.
- The look and place of the language menu within the top bar's existing styles.
- The cookie's name and lifetime.
- The layout of the readers' page.
- How a client component gets the active language's module without loading the others.
- Which "Try next" options can be rebuilt from their structure.
- The Chinese font list, and the font for Chinese in figures.
- The word for a run in each language, with the glossary.
- How tests that read a component's source for a sentence are changed to read the catalogue (twelve test files do this today).

## Checks before merge

Tests first for every part.

- With the language English, the assistant's instructions, every tool result's `content` and the parity fixtures are byte-identical to before (a test pins each).
- Every language has every text with the same arguments (the compiler), and no language file repeats an English sentence outside the list of shared names.
- A test renders each page in each language and fails on any English sentence from the English catalogue that appears in another language's page, outside the parts this design leaves English.
- A language missing from `OFFERED_LANGUAGES` cannot be reached by cookie or browser language, except by a researcher account.
- The profile's "Preferred language" is never written by the button, and never read to set the interface or to tell the assistant.
- The agreement part of the first-steps page renders the same in every language, apart from the one line above it.
- Each stage is tried in a browser in the three languages on a local run, including a run with warnings, a report with its PDF in Chinese (no empty boxes), and a switch in the middle of a conversation.
- A reviewer agent reads each stage's diff before its pull request.
- After a merge nothing changes on production until the owner sets `OFFERED_LANGUAGES`; the live check confirms English is unchanged.
