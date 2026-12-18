import type { Locale } from "@/lib/i18n/locales";
import { englishIn, storedIn, writtenIn } from "@/lib/i18n/textLanguage";
import { useLocale } from "./TextsContext";

/** Spread on an element whose text stays English: {} on an English page, { lang: "en" } on any other. */
export function useEnglish(): { lang?: "en" } {
  return englishIn(useLocale());
}

/** Spread on text a person or the assistant wrote: {} on an English page, { lang: "" } (language unknown) on any other. */
export function useWritten(): { lang?: "" } {
  return writtenIn(useLocale());
}

/** For text stored in a language of its own (a tool's notes): the mark of each on this page, by the language it was stored in. */
export function useStoredIn(): (written: Locale | undefined) => { lang?: string } {
  const page = useLocale();
  return (written) => storedIn(page, written);
}
