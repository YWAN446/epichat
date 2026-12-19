# The tutorial's recordings

The first-use tutorial plays a recorded practice conversation. Each language can have its own: `recording.json` is English's, `recording.<code>.json` another language's (`recording.es.json`, `recording.fr.json`, `recording.zh.json`). Each is a real conversation, exported, not written by hand.

A page plays its own language's recording when there is one and it still matches the page's buttons, and English's otherwise (`lib/tutorial/recordings.ts`, `recordingFor`). The cards, the top bar, the list column and the Dashboard are always in the page's language; only the conversation column follows the recording. When the conversation is English on a page in another language, a line above the top bar says so.

## English: `recording.json`

- **Recorded:** 2026-11-21 on the live site (Starsim 4.0.0rc5), under the owner's account.
- **Conversation:** "Model a measles outbreak in Kenya", five turns: the example; "Yes, fetch the data"; "Run as agents (recommended)"; the Try next option "Vaccinate 70% in a campaign from day 30 to day 60 and rerun"; "Create a report". No question before the run.
- **Hand edits:** none. Every number, source, parameter, chart value and sentence is as the app produced it.

## Spanish: `recording.es.json`

Not exported yet. The conversation exists on the live site (2026-12-18, under the owner's account); until it is exported, a page in Spanish plays the English recording.

## French: `recording.fr.json`

Not exported yet. The conversation exists on the live site (2026-12-18, under the owner's account); until it is exported, a page in French plays the English recording.

## Simplified Chinese: `recording.zh.json`

Not exported yet. The conversation exists on the live site (2026-12-18, under the owner's account); until it is exported, a page in Chinese plays the English recording.

## Making a language's recording

1. On the live site, set the page's language with the menu, start a new conversation, and press, in order:
   - the welcome's first example, the measles outbreak in Kenya, as that language writes it;
   - the suggested reply that fetches the data;
   - if the assistant asks a question before it runs (how many people are immune, say), the suggested reply that answers it: one more turn per question;
   - the suggested reply that runs the simulation;
   - under that run, after "Try next", the option that is a vaccination campaign;
   - the suggested reply that asks for a report.

   Nothing else: no message typed, no confirmation after the run. A conversation that asks something anywhere else is left, and a new one started.
2. In `web/`, with the owner's yes (the export reads the database with the secret key):

   `node scripts/export-recording.mjs <conversation id> <owner email> [language] [folder holding .env.local]`

   `language` is the page's language the conversation was made in (`en`, `es`, `fr` or `zh`; `en` when none is given). `en` writes `data/tutorial/recording.json`, another code `data/tutorial/recording.<code>.json`. The script prints counts only.
3. Before committing the exported file, read the assistant's own text in every turn and every tool result in it for anything about a person: a name, a role, a place of work, goals, decisions, what the assistant was told about the account. The file is public, and it is shown to every newcomer in that language. No check can see this: the export refuses only the owner's email address and a use of the remember tool. If anything about a person is there, do not edit the file: make the conversation again.
4. A new language: in `lib/tutorial/recordings.ts`, import its file and add it to `RECORDINGS` (`import spanish from "@/data/tutorial/recording.es.json";` and `es: spanish`); in `lib/tutorial/recorded.ts`, add its code to `RECORDED`. Nothing else, and no test is changed: the tests read `RECORDINGS` and `RECORDED`, and hold the new file as they hold English's (no database id, no email address, no use of the remember tool, no run that would be fetched; played turn by turn; read against its own language's catalogue), and the tutorial page, its report and the assistant's instructions then give that language its own conversation.
5. Run the whole web suite, from `web/`: `npx vitest run` (the recordings are read by tests in `tests/tutorial`, `tests/app` and `tests/chat`), then `npx tsc --noEmit`. A recording test names any text that does not match its language's catalogue. The export reads the chip texts from the turns by position (`scripts/recordingLib.mjs`, `pressOf`), and the steps give each question before the run a card of its own (`lib/tutorial/steps.ts`, `stepsFor`): nothing is changed by hand.
6. Fill in the language's section above: the date, the Starsim version, and the messages in order.

What the export changes: turn ids become `practice-N`; each run carries its chart series and no run id, so nothing is fetched; every other database id becomes `practice`; the report document is attached. The export refuses to write a file that still contains the owner's email address, a conversation whose report has no document or is not written in the language given, and a conversation in which the assistant used the remember tool (what it remembers is about the account). The messages of these refusals name no text of the conversation.

## When a wording change breaks a recording

A recording presses the buttons as its language's catalogue wrote them on the day it was made: the welcome's example, the option under the first run, and any suggested reply that was one of the catalogue's own draft chips (shown at a stage where the assistant suggested none; the assistant's own suggestions are its words, which no reader changes). When a reader changes one of those texts, the recording no longer matches, and pages in that language play the English recording until it is made again; the tutorial never stops working. `tests/tutorial/recording.test.ts` fails and names the recording and the text that no longer matches.

A recording also needs its report written in its own language: the report document's `language` must be the recording's language code, or the file is not played and the test names both codes. The export refuses to write a conversation whose report is written in another language than the one it was given (a document that names none counts as English), so a language left out of the command cannot put another language's conversation in `recording.json`.

Record it again as above. Never edit a recording by hand, in any language: no text, number, source, parameter or chart value.
