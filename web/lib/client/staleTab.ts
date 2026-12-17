/**
 * A tab left open in one language while the language was changed in another: its next message would be answered in the new
 * language (the request reads the cookie) under a page in the old one. When the tab comes back it reloads, once per language.
 */
import { tabStorage } from "@/lib/client/draftText";
import { LOCALE_COOKIE, isLocale, type Locale } from "@/lib/i18n/locales";

/** The languages this tab has reloaded for and not yet opened in, so a reload that changed nothing is not made again. */
const KEY = "epichat.languageReload";

/**
 * The page is in another language than the cookie's, and a reload would bring the cookie's: the server takes a cookie only for
 * a language this account is offered. Never while a reply or an attachment is in progress, which a reload would cut.
 */
export function staleLanguage({ cookie, page, offered, busy }: { cookie: string | undefined; page: Locale; offered: Locale[]; busy: boolean }): boolean {
  return !busy && isLocale(cookie) && cookie !== page && offered.includes(cookie);
}

/** The language cookie's value in `document.cookie`'s text. */
export function cookieLanguage(cookies: string): string | undefined {
  for (const pair of cookies.split(";")) {
    const at = pair.indexOf("=");
    if (at > 0 && pair.slice(0, at).trim() === LOCALE_COOKIE) return pair.slice(at + 1).trim();
  }
  return undefined;
}

function triedLanguages(store: Storage): Locale[] {
  try {
    const kept: unknown = JSON.parse(store.getItem(KEY) ?? "[]");
    return Array.isArray(kept) ? kept.filter(isLocale) : [];
  } catch {
    return [];
  }
}

/**
 * The tab came back (focus, or shown again): when the page is stale and this tab has not yet reloaded for the cookie's language,
 * remember that it does, then `beforeReload` (keep the message being written) and `reload`. Where the tab cannot remember, it
 * does not reload: a reload that changed nothing would come again at every focus.
 */
export function reloadIfStale(
  state: { cookies: string; page: Locale; offered: Locale[]; busy: boolean },
  actions: { beforeReload: () => void; reload: () => void },
  store: Storage | null = tabStorage(),
): boolean {
  const cookie = cookieLanguage(state.cookies);
  if (!staleLanguage({ cookie, page: state.page, offered: state.offered, busy: state.busy }) || !isLocale(cookie) || !store) return false;
  try {
    const tried = triedLanguages(store);
    if (tried.includes(cookie)) return false;
    store.setItem(KEY, JSON.stringify([...tried, cookie]));
  } catch {
    return false;
  }
  actions.beforeReload();
  actions.reload();
  return true;
}

/** The page opened in `page`: a reload made for that language did its work, and a later change to it is followed again. */
export function pageOpenedIn(page: Locale, store: Storage | null = tabStorage()): void {
  try {
    if (!store) return;
    const tried = triedLanguages(store);
    if (!tried.includes(page)) return;
    const left = tried.filter((code) => code !== page);
    if (left.length === 0) store.removeItem(KEY);
    else store.setItem(KEY, JSON.stringify(left));
  } catch {
    // Nothing was remembered.
  }
}
