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

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// In the browser's own zone: the sidebar's day labels say when the person wrote, where they are.
const SHORT: Record<Exclude<Locale, "en">, { day: Intl.DateTimeFormat; year: Intl.DateTimeFormat }> = {
  es: { day: new Intl.DateTimeFormat("es", { day: "numeric", month: "short" }), year: new Intl.DateTimeFormat("es", { day: "numeric", month: "short", year: "numeric" }) },
  fr: { day: new Intl.DateTimeFormat("fr", { day: "numeric", month: "short" }), year: new Intl.DateTimeFormat("fr", { day: "numeric", month: "short", year: "numeric" }) },
  zh: { day: new Intl.DateTimeFormat("zh-Hans", { day: "numeric", month: "short" }), year: new Intl.DateTimeFormat("zh-Hans", { day: "numeric", month: "short", year: "numeric" }) },
};

/** "Sep 30", or "Dec 25, 2025" with the year: English as the sidebar always wrote it, the other languages as the platform does. */
export function shortDate(locale: Locale, date: Date, withYear: boolean): string {
  if (locale === "en") return `${MONTHS[date.getMonth()]} ${date.getDate()}${withYear ? `, ${date.getFullYear()}` : ""}`;
  return SHORT[locale][withYear ? "year" : "day"].format(date);
}
