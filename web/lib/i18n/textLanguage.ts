import type { Locale } from "./locales";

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
