# EpiChat in other languages: the interface, the assistant and the app's own sentences

Date: 2026-12-16. Size: a project in six stages, one pull request each, about 1,000 texts in three new languages. No database migration. One point awaits the owner: how numbers are written (marked below).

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
- **The assistant.** It answers in the language the person writes in, as it does today, and its own suggestion buttons and its recap of decisions are in that same language, being part of the reply (builder check 6; my call). It is also told the interface language, and uses it when a message does not show a language (a pressed button, a pasted table) and when it names a part of the screen ("la pestaña Perfil", not "the Profile tab").
- **Suggestion buttons** are in the interface language, and pressing one sends that text as the person's message, as today.
- **A switch in the middle of a conversation.** Labels the page builds from stored values follow the new language at once (panel sections, parameter rows, chart labels, the line of tools used). Sentences that were written and stored earlier stay as they were written: the assistant's replies, the warnings and notes of earlier runs, earlier reports. A new run or report is in the new language.
- **The report** is in one language: the interface language at the moment it is written. The assistant is told to write every section of it in that language, the decisions included, even when the conversation is in another; the fixed parts are in it too. It stays in that language.
- **What stays English, and says so.** The whole agreement part of the first-steps page stays in English: the consent form, the links to the terms and the privacy notice, and the controls under them ("I am 18 or older", "I agree to the terms of use…", "Join the study", "Use EpiChat without joining"), so that a person agrees under exactly the wording that was approved (builder check 3; my call, until the review board answers item 5 of the to-discuss list). A line in the person's language above it says this part is in English. The same line appears wherever the terms or the privacy notice are linked. Technical detail of a failure is shown in English under a translated heading: the simulation service's message, Starsim's error in "Repairs", and a refused setting (`CONFIG ERROR…`, which names internal fields and is written for the assistant; the assistant explains it in the person's language) (builder check 5; my call).
- **Dates** follow the language. **Numbers:** see "Numbers" below.

## Numbers (awaiting the owner)

Spanish does not have one way to write a number: Spain and most of South America write 12.345,6, while Mexico, Central America and Peru write 12,345.6. French writes 12 345,6. A person who meets "1.234" or "1,234" cannot always tell one and a bit from twelve hundred, and the counts a person attaches are read the English way today ("1.234" is one and a bit). Two ways:

- **Proposed: one way of writing numbers in every language, the one used today (12,345.6).** It is what the data files, the charts, the Starsim code and the attached counts already use, and it cannot differ between what the person reads, what the assistant writes and what the app reads in. The assistant is told to write numbers this way in every language. It looks foreign in French and in the Spanish of Spain.
- *Each language's own way.* Reads naturally in French, splits Spanish readers, and needs the reading of attached counts and of numbers in button messages to follow the language too, with a warning when a file is ambiguous.

The rest of this design assumes the proposed way. With the other, stage 1 gains a formatter per language, and stage 3 a change to how counts are read (`lib/counts/table.ts`) with its tests.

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
- the names of the parts of the screen it refers to, in that language (the Dashboard, the two tabs, the six stages, the chart views, "Download Starsim code");
- the forms that buttons send in that language, which it must recognise as today: "Use <disease> reference N for …", the header of attached counts, the "Try next" options;
- the word for a run and its number ("Run 3"), which it must use so that the report's check of run numbers (`writeReport.ts`) works; that check learns each language's word;
- how numbers are written (see "Numbers");
- that a report is written in the interface language.

The fenced blocks the code parses (`next`, `recap`) and `stage:` lines keep their English keywords. In English the instructions are unchanged.

**Privacy and the profile.** The survey answer "Preferred language" stays what the privacy notice says it is: collected, not given to the assistant, not used to set anything. What is new is the interface language: a cookie on the person's browser, and one line told to the assistant. The privacy notice gains a sentence on that, and the profile's note loses "EpiChat's pages stay in English for now" (see "Wording for the owner"). The notice's date and `TERMS_VERSION` stay as they are unless the owner says otherwise, as with the sentences added on 16 December; moving them sends every person through the agreement again (builder check 7).

**Numbers and dates.** Under the proposed way, numbers keep today's helpers and format in every language, and the reading of attached counts does not change. Dates use the language's long form in place of the fixed en-GB one. Plural forms follow the language (`Intl.PluralRules`).

**Text from the simulation service.** Diagnostic titles are translated in the web app by the diagnostic's id and its evidence (15 ids). "Try next" options are rebuilt in the person's language from the lever's structure where the web app can; an option it cannot rebuild is shown in English whole, never in a mixed sentence. The diagram's flow names are translated by id. Error text and Starsim's exception text are technical detail.

**Diseases and countries.** The 16 disease names get a translation each, and each language adds its own names and common spellings to the matching of a disease in the person's text (`detectDisease`); the matching must work for Chinese, which has no spaces between words. Country names shown to the person come from the platform's names for the language (`Intl.DisplayNames`) where a country has one, with the catalogue for the regions; the assistant keeps the English names. These names differ from the United Nations' names in English (item 4 of the owner's to-discuss list), so the English list is left as it is.

**Fonts.** Spanish and French use the fonts of today (the builder checks every accented letter and ¿ ¡ « » are present, adding the extended subset if not). Chinese uses the reader's own system fonts through a font list, with no web font to download. The report's PDF and its figures must show Chinese: the PDF already switches font for Chinese text, the figures do not yet.

**The tutorial.** The step texts are in the catalogue. The practice conversation is a recording of a real conversation, tied by tests to the live suggestion buttons, so each language gets its own recording, made the way the English one was (run once in that language on the live site under the owner's researcher account, which is offered the language before it is public; exported by the existing script; the owner approved that export for English on 2026-11-21 and is asked again for the three languages). Until a language has its recording, its tutorial plays the English one, with a line saying the practice conversation is in English.

**Translations and their readers.** I write them. Each language gets a glossary of about 60 terms first (run, scenario, attack rate, seeding, fit, compartmental model, agent-based model, contact matrix, and the names of the parts of the screen); it is a file in the repository, and a test holds the catalogue to it for the terms that can be checked mechanically. The owner finds a fluent reader for each language, an epidemiologist where possible. Building does not wait for the readers (builder check 4; my call): only switching a language on does. A reader does not read code: a script writes, for each language, one page listing every text beside its English, with the texts that take numbers shown filled in with examples; the reader marks that page, and may also try the language on a local run or as a researcher account. A glossary term a reader changes is changed everywhere by the test's help.

## Stages

Each is one pull request, and English is unchanged after each.

0. **Identifiers.** Labels stop being used as ids; display text and assistant text are split where one string served both. No visible change.
1. **Foundation.** The catalogue, the language of a request, the cookie, the button (hidden while one language is offered), `OFFERED_LANGUAGES`, `<html lang>`, fonts, the date formatter, the readers' page, the assistant's block, the privacy and profile wording. The sign-in page and the top bar are moved to the catalogue as the proof.
2. **The interface.** Every component and page except `/admin`, and the text builders of `lib/client`, moved to the catalogue. Glossaries, then Spanish, French and Chinese. After this stage a language can be offered (the owner's version A).
3. **The app's sentences.** Chat notices and failures, API messages, sign-in messages, suggestion buttons, tool failures, run notes and warnings, diagnostics and "Try next", disease and country names.
4. **The report.** Fixed parts, date, figures, the PDF, the check of run numbers, and a file name for a title with no Latin letters.
5. **The tutorial.** Step texts and one recording per language.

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
