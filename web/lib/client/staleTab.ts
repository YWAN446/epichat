/**
 * A tab left open in one language while the language was changed in another: its next message would be answered in the new
 * language (the request reads the cookie) under a page in the old one. When the tab comes back it reloads, once per language.
 */
import { tabStorage } from "@/lib/client/draftText";
import { LOCALE_COOKIE, isLocale, type Locale } from "@/lib/i18n/locales";

/** The languages this tab has reloaded for and not yet opened in, so a reload that changed nothing is not made again. */
const KEY = "epichat.languageReload";
/** How long after the tab comes back it is looked at: the click or the chosen file that brought it back acts first. */
export const SETTLE_MS = 500;
/** How long a page that started a reload waits for it to happen before it works again (a reload stopped with Esc). */
export const LEAVING_MS = 10_000;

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

/** The languages tried; null when the store cannot be read, which is as good as nothing remembered. */
function triedLanguages(store: Storage): Locale[] | null {
  let raw: string | null;
  try {
    raw = store.getItem(KEY);
  } catch {
    return null;
  }
  try {
    const kept: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(kept) ? kept.filter(isLocale) : [];
  } catch {
    return [];
  }
}

/**
 * The tab came back (focus, or shown again): when the page is stale and this tab has not yet reloaded for the cookie's language,
 * remember that it does, then `beforeReload` (the page starts leaving) and `reload`. Where the tab cannot remember, it does not
 * reload: a reload that changed nothing would come again at every focus.
 */
export function reloadIfStale(
  state: { cookies: string; page: Locale; offered: Locale[]; busy: boolean },
  actions: { beforeReload: () => void; reload: () => void },
  store: Storage | null = tabStorage(),
): boolean {
  const cookie = cookieLanguage(state.cookies);
  if (!staleLanguage({ cookie, page: state.page, offered: state.offered, busy: state.busy }) || !isLocale(cookie) || !store) return false;
  const tried = triedLanguages(store);
  if (tried === null || tried.includes(cookie)) return false;
  try {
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
    if (!tried?.includes(page)) return;
    const left = tried.filter((code) => code !== page);
    if (left.length === 0) store.removeItem(KEY);
    else store.setItem(KEY, JSON.stringify(left));
  } catch {
    // Nothing was remembered.
  }
}

/**
 * Calls `check` when the tab comes back (focus, or shown again), once the events that came with it have run: a click on Send
 * that gave the window the focus has sent, a file chosen in a dialog has started to be read. A focus and a showing together
 * call it once; the window or the tab going again within the wait (a file dialog, a phone's picker) cancels it, and the next
 * return waits anew. `back` runs at each return, at once. Returns the cleanup.
 */
export function watchReturns(
  win: EventTarget,
  doc: EventTarget & { readonly visibilityState: DocumentVisibilityState },
  check: () => void,
  { back, settleMs = SETTLE_MS }: { back?: () => void; settleMs?: number } = {},
): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const away = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const returned = () => {
    away();
    if (doc.visibilityState !== "visible") return;
    back?.();
    timer = setTimeout(() => {
      timer = null;
      check();
    }, settleMs);
  };
  win.addEventListener("focus", returned);
  win.addEventListener("blur", away);
  doc.addEventListener("visibilitychange", returned);
  return () => {
    win.removeEventListener("focus", returned);
    win.removeEventListener("blur", away);
    doc.removeEventListener("visibilitychange", returned);
    away();
  };
}

/**
 * The page's side of a reload it starts (the menu, or a stale tab), made once for the page: the old page lives on until the
 * new one arrives. `start()` when a reload starts. When the page goes, `keep` keeps the message being written, as the box holds
 * it then, also after a slow reload has outlasted `ms`; after `ms` without going, `stay` lets the page work again. A page
 * brought back from the back/forward cache is one that started no reload: `drop` removes the kept copy, and `stay` at once.
 * `stop()`: the page lets go of it.
 */
export function reloadLeaving(win: EventTarget, { keep, drop, stay }: { keep: () => void; drop: () => void; stay: () => void }, ms = LEAVING_MS): { start: () => void; stop: () => void } {
  let started = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const release = () => {
    if (timer === null) return;
    clearTimeout(timer);
    timer = null;
    stay();
  };
  const gone = () => {
    if (started) keep();
  };
  const restored = (event: Event) => {
    if (!started || !(event as PageTransitionEvent).persisted) return;
    started = false;
    drop();
    release();
  };
  win.addEventListener("pagehide", gone);
  win.addEventListener("pageshow", restored);
  return {
    start() {
      if (timer !== null) return;
      started = true;
      timer = setTimeout(() => {
        timer = null;
        stay();
      }, ms);
    },
    stop() {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      win.removeEventListener("pagehide", gone);
      win.removeEventListener("pageshow", restored);
    },
  };
}

/** What holds the automatic reload: each part of the page with unsaved input holds it until it lets go, once. */
export function reloadHolds(): { hold: () => () => void; held: () => boolean } {
  let count = 0;
  return {
    hold() {
      count += 1;
      let holding = true;
      return () => {
        if (holding) count -= 1;
        holding = false;
      };
    },
    held: () => count > 0,
  };
}
