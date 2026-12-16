"use client";

import { useLocale, useTexts } from "@/components/i18n/TextsContext";
import { HTML_LANG, LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE, LOCALE_NAMES, isLocale, type Locale } from "@/lib/i18n/locales";

// The header's quiet links, as a select.
const LOOK = "rounded-full bg-transparent px-3 py-1.5 text-sm font-medium text-ink-soft hover:bg-paper-2 hover:text-ink disabled:opacity-50";

export function languageCookie(locale: Locale): string {
  return `${LOCALE_COOKIE}=${locale}; path=/; max-age=${LOCALE_COOKIE_MAX_AGE}; samesite=lax`;
}

// A full reload, not router.refresh(): the provider differs per language, and only a fresh render sends just that language's texts.
function choose(locale: Locale) {
  document.cookie = languageCookie(locale);
  window.location.reload();
}

/** The interface language. Nothing while only one is offered; disabled while a reply is in progress, so a reload cannot cut it. */
export function LanguageMenu({ offered, disabled }: { offered: Locale[]; disabled?: boolean }) {
  const texts = useTexts();
  const current = useLocale();
  if (offered.length < 2) return null;
  return (
    <select
      aria-label={texts.languageMenu.label}
      value={current}
      disabled={disabled}
      onChange={(event) => isLocale(event.target.value) && choose(event.target.value)}
      className={LOOK}
    >
      {offered.map((code) => (
        <option key={code} value={code} lang={HTML_LANG[code]}>{LOCALE_NAMES[code]}</option>
      ))}
    </select>
  );
}
