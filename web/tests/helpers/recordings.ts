import { deriveArtifacts } from "@/lib/client/artifacts";
import { draftsOf } from "@/lib/client/drafts";
import { tryNextLabels } from "@/lib/client/tryNext";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";
import type { Locale } from "@/lib/i18n/locales";
import type { Recording } from "@/lib/tutorial/recording";

/**
 * A recording in `locale` for the tests, made from the English one as a conversation on a page in that language would give
 * it: the two buttons the catalogue writes (the welcome's example and the option under the first run) in that language's
 * words, the report written in it. The replies are the assistant's suggestions, which no page translates, so they stay. No
 * file of the repository holds it.
 */
export function recordedIn(locale: Locale, english: Recording): Recording {
  const t = catalogueFor(locale);
  const example = draftsOf(t).understand[draftsOf(en).understand.indexOf(english.press.example)];
  const runTurn = 2 + (english.press.questions?.length ?? 0);
  const firstRun = deriveArtifacts(english.turns.slice(0, runTurn + 1)).runs.at(-1)!.payload;
  const option = tryNextLabels(t, firstRun)[tryNextLabels(en, firstRun).findIndex((shown) => shown.label === english.press.option)].label;
  const turns = english.turns.map((turn, index) => (index === 0 ? { ...turn, userText: example } : index === runTurn + 1 ? { ...turn, userText: option } : turn));
  return { ...english, press: { ...english.press, example, option }, turns, report: { ...english.report, language: locale } };
}

/** The recording with the option under its first run in other words than the run offers, as after a reader changes that label. */
export function withOption(recording: Recording, option: string): Recording {
  const runTurn = 2 + (recording.press.questions?.length ?? 0);
  return { ...recording, press: { ...recording.press, option }, turns: recording.turns.map((turn, index) => (index === runTurn + 1 ? { ...turn, userText: option } : turn)) };
}
