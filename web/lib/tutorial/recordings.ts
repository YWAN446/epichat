/**
 * The tutorial's practice conversation in each language that has one, and which of them a page plays. Each is an export of
 * a real conversation made on a page in that language (data/tutorial/NOTES.md): `recording.json` for English, the language's
 * own `recording.<code>.json` for another. A language listed here is listed in RECORDED too (lib/tutorial/recorded.ts).
 * Server only: it reads every catalogue.
 */
import spanish from "@/data/tutorial/recording.es.json";
import french from "@/data/tutorial/recording.fr.json";
import english from "@/data/tutorial/recording.json";
import chinese from "@/data/tutorial/recording.zh.json";
import { catalogueFor } from "@/lib/i18n/catalogue";
import type { Locale } from "@/lib/i18n/locales";
import { readRecording, type Recording } from "./recording";

/** Each language's recording as its file holds it, not yet checked. English's is the one every other language falls back to. */
export const RECORDINGS: Partial<Record<Locale, unknown>> = { en: english, es: spanish, fr: french, zh: chinese };

/**
 * The recording a page in `locale` plays, and the language it is recorded in: the language's own when it reads against the
 * language's catalogue, else English's, else null (the tutorial cannot be played). A recording that no longer matches its
 * language's buttons, after a reader changes a label, falls back to English until it is recorded again. `files` is for tests.
 */
export function recordingFor(locale: Locale, files: Partial<Record<Locale, unknown>> = RECORDINGS): { recording: Recording; language: Locale } | null {
  const languages: Locale[] = locale === "en" ? ["en"] : [locale, "en"];
  for (const language of languages) {
    const recording = readRecording(files[language], catalogueFor(language));
    if (recording) return { recording, language };
  }
  return null;
}
