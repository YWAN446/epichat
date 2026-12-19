import type { Locale } from "@/lib/i18n/locales";

/**
 * The languages whose practice conversation is recorded in that language: the languages of RECORDINGS
 * (lib/tutorial/recordings.ts), held equal by tests/tutorial/recording.test.ts. Kept apart so that what the assistant is told
 * can know them without reading a recording.
 */
export const RECORDED: readonly Locale[] = ["en", "es", "fr", "zh"];
