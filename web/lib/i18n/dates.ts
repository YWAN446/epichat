import type { Locale } from "./locales";

// English keeps the British order the pages use today (14 December 2026). UTC, so a date reads the same wherever it is shown.
const FORMATS: Record<Locale, Intl.DateTimeFormat> = {
  en: new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }),
  es: new Intl.DateTimeFormat("es", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }),
  fr: new Intl.DateTimeFormat("fr", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }),
  zh: new Intl.DateTimeFormat("zh-Hans", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }),
};

export function longDate(locale: Locale, date: Date): string {
  return FORMATS[locale].format(date);
}
