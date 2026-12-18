import { HTML_LANG, isLocale, type Locale } from "./locales";

// <html lang> claims the whole page for its language. A part in another language says so with its own lang, spread on
// its element; on an English page nothing is added, so English markup does not change. Client components use the hooks
// of components/i18n/useEnglish.ts; the pages rendered on the server call these with their language.

/** For an element whose text stays English (the agreement, technical detail, names): lang="en" outside English. */
export function englishIn(locale: Locale): { lang?: "en" } {
  return locale === "en" ? {} : { lang: "en" };
}

/** For text a person or the assistant wrote, whose language is not known: lang="", HTML's "unknown", outside English. */
export function writtenIn(locale: Locale): { lang?: "" } {
  return locale === "en" ? {} : { lang: "" };
}

/**
 * For text stored in the language `written` names, such as a tool's notes in its payload: nothing on a page of that language,
 * else its lang. Text stored without a language was written in English, as everything stored before the stored texts were
 * written in the person's language (stage 3 of the languages). A stored payload's language is not checked when it is read: one
 * that is not a code of LOCALES counts as English too, as languageOf (lib/report/document.ts) reads a document's.
 */
export function storedIn(page: Locale, written: Locale | undefined): { lang?: string } {
  const language = isLocale(written) ? written : "en";
  return language === page ? {} : { lang: HTML_LANG[language] };
}
