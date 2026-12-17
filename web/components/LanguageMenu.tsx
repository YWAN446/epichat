"use client";

import { useLocale, useTexts } from "@/components/i18n/TextsContext";
import { HTML_LANG, LOCALES, LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE, LOCALE_NAMES, isLocale, type Locale } from "@/lib/i18n/locales";

// The header's quiet links, as a select. At most as wide as the longest name needs ("Français"), so a narrow window's top bar keeps its buttons.
const LOOK = "max-w-32 rounded-full bg-transparent px-3 py-1.5 text-sm font-medium text-ink-soft hover:bg-paper-2 hover:text-ink disabled:opacity-50";
// In the chat's top bar below 640 px: a globe the size of the bar's other icons, with the select laid over it, unseen but still
// the thing pressed and focused (its name and options unchanged); the focus ring is drawn on the globe.
const GLOBE =
  "relative flex shrink-0 items-center rounded-full whitespace-nowrap text-ink-soft max-sm:px-2.5 max-sm:py-2 max-sm:hover:bg-paper-2 max-sm:hover:text-ink " +
  "max-sm:has-focus-visible:outline-2 max-sm:has-focus-visible:outline-offset-2 max-sm:has-focus-visible:outline-accent max-sm:has-disabled:opacity-50";
// 16 px text: iOS Safari zooms the page when a smaller select is focused.
const OVER_GLOBE = "max-sm:absolute max-sm:inset-0 max-sm:size-full max-sm:cursor-pointer max-sm:text-base max-sm:opacity-0 max-sm:disabled:opacity-0";

export function languageCookie(locale: Locale): string {
  return `${LOCALE_COOKIE}=${locale}; path=/; max-age=${LOCALE_COOKIE_MAX_AGE}; samesite=lax`;
}

// A full reload, not router.refresh(): the provider differs per language, and only a fresh render sends just that language's texts.
// `mayReload` asks first where the reload would lose something: on a no nothing happens, and the controlled select shows the
// page's language again (React puts a controlled select back to its value after the change event).
export function chooseLanguage(locale: Locale, beforeReload?: () => void, mayReload?: () => boolean) {
  if (mayReload && !mayReload()) return;
  beforeReload?.();
  document.cookie = languageCookie(locale);
  window.location.reload();
}

/** The languages the menu offers (those offered, and the page's own), or null when it does not show: one language only. */
export function menuChoices(offered: Locale[], current: Locale): Locale[] | null {
  const options = LOCALES.filter((code) => offered.includes(code) || code === current);
  return options.length < 2 ? null : options;
}

/**
 * The interface language. Nothing while the page's language is the only one; disabled while a reply is in progress, so a
 * reload cannot cut it. The page's own language is always among the options (a researcher's may not be offered), so the
 * menu shows what the page is in. `compact`: the chat's top bar, where it is a globe below 640 px. `onBeforeReload`: keep what
 * the page would lose (the chat's message being written, the questionnaire's answers). `mayReload`: ask first about what it
 * cannot keep (the chat's unsaved profile edits); false leaves the page as it is.
 */
export function LanguageMenu({ offered, disabled, compact, onBeforeReload, mayReload }: { offered: Locale[]; disabled?: boolean; compact?: boolean; onBeforeReload?: () => void; mayReload?: () => boolean }) {
  const texts = useTexts();
  const current = useLocale();
  const options = menuChoices(offered, current);
  if (!options) return null;
  const menu = (
    <select
      aria-label={texts.languageMenu.label}
      value={current}
      disabled={disabled}
      onChange={(event) => isLocale(event.target.value) && chooseLanguage(event.target.value, onBeforeReload, mayReload)}
      className={compact ? `${LOOK} ${OVER_GLOBE}` : LOOK}
    >
      {options.map((code) => (
        <option key={code} value={code} lang={HTML_LANG[code]}>{LOCALE_NAMES[code]}</option>
      ))}
    </select>
  );
  if (!compact) return menu;
  return (
    <span className={GLOBE}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-4 sm:hidden">
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
      </svg>
      {menu}
    </span>
  );
}
