"use client";

import { Brand } from "@/components/Brand";
import { useLocale, useTexts } from "@/components/i18n/TextsContext";
import { LanguageMenu, menuChoices } from "@/components/LanguageMenu";
import type { Locale } from "@/lib/i18n/locales";

// No button wraps or gives way: on a 320 px phone the bar holds ☰, the logo, the language globe, Share and the short Dashboard in every language.
// With the globe, EpiChat's name gives way below 399 px (Share and the Dashboard in Spanish or French need its room); without it, below 349 px as on every page.
const NAME_GIVES_WAY = "max-[399px]:[&_h1]:sr-only";
const QUIET = "shrink-0 rounded-full px-3 py-1.5 text-sm font-medium whitespace-nowrap text-ink-soft hover:bg-paper-2 hover:text-ink";
const ICON = "relative shrink-0 rounded-full px-2.5 py-1.5 text-sm whitespace-nowrap text-ink-soft hover:bg-paper-2 hover:text-ink";

type Props = {
  busy: boolean;
  onShare: () => void;
  /** The conversation exists and has a finished turn. */
  canShare: boolean;
  onMenu: () => void;
  onDashboard: () => void;
  menuOpen: boolean;
  dashboardOpen: boolean;
  /** Something new arrived in the dashboard while it was closed. */
  unseen: boolean;
  /** The languages this account is offered; the menu shows when there are two or more. */
  languages: Locale[];
  /** The language menu is about to reload the page. */
  onBeforeReload?: () => void;
  /** Asked before the language menu reloads the page: false leaves it as it is. */
  mayReload?: () => boolean;
};

/**
 * The full-width bar: the conversations toggle, the brand, the language menu, Share, and the Dashboard toggle. The toggles open
 * overlays on narrow screens and collapse columns on wide ones. A researcher's link to the researcher view is in the account menu.
 */
export function ChatHeader({ busy, onShare, canShare, onMenu, onDashboard, menuOpen, dashboardOpen, unseen, languages, onBeforeReload, mayReload }: Props) {
  const t = useTexts().header;
  const globe = menuChoices(languages, useLocale()) !== null;
  return (
    <header className="z-30 border-b border-line bg-paper/90 backdrop-blur-sm">
      <div className={globe ? `flex items-center gap-2 px-3 py-2 ${NAME_GIVES_WAY}` : "flex items-center gap-2 px-3 py-2"}>
        <button type="button" data-tutorial="menu-button" onClick={onMenu} aria-expanded={menuOpen} aria-label={t.conversations} className={ICON}>
          ☰
        </button>
        <Brand />
        <nav aria-label={t.chat} className="ml-auto flex items-center gap-1">
          <LanguageMenu offered={languages} disabled={busy} compact onBeforeReload={onBeforeReload} mayReload={mayReload} />
          {canShare && <button type="button" onClick={onShare} disabled={busy} className={QUIET}>{t.share}</button>}
          <button type="button" data-tutorial="dashboard-button" onClick={onDashboard} aria-expanded={dashboardOpen} aria-label={t.dashboard} className={ICON}>
            <span className="sm:hidden">{t.dashboardShort}</span><span className="max-sm:hidden">{t.dashboard}</span>
            {unseen && <span aria-hidden="true" className="absolute top-1 right-1 h-2 w-2 rounded-full bg-accent" />}
          </button>
        </nav>
      </div>
    </header>
  );
}
