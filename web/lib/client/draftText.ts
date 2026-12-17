/**
 * What is being written, kept across a reload that changes the page's language: in the tab's own storage, never sent anywhere,
 * and with the opaque id of the account that wrote it (never its email), so another account signed in meanwhile does not get
 * it. It lives for one page load: the next page to open takes it, for its own place or to throw it away.
 */

const KEY = "epichat.draft";

/** Where a message belongs: its conversation (null: one with no id yet) and the account writing it. */
export type DraftPlace = { conversation: string | null; account: string };

/** The tab's sessionStorage, or null where the browser blocks it. */
export function tabStorage(): Storage | null {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
}

/** Keeps `entry` under `key` for the next page, for `account` only. */
export function keepForNextPage(key: string, account: string, entry: Record<string, unknown>, store: Storage | null = tabStorage()): void {
  try {
    store?.setItem(key, JSON.stringify({ ...entry, account }));
  } catch {
    // A private window or a full storage: it is lost, and the language still changes.
  }
}

/** What the last page kept under `key` for `account`, removed whatever it was: null when nothing was, or it is another account's. */
export function takeFromLastPage(key: string, account: string, store: Storage | null = tabStorage()): Record<string, unknown> | null {
  try {
    const raw = store?.getItem(key);
    if (raw == null) return null;
    store?.removeItem(key);
    const kept: unknown = JSON.parse(raw);
    if (typeof kept !== "object" || kept === null || Array.isArray(kept)) return null;
    return (kept as { account?: unknown }).account === account ? (kept as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Keep what is in the box for the conversation on screen. An empty box keeps nothing. */
export function keepDraft(place: DraftPlace, text: string, store: Storage | null = tabStorage()): void {
  if (text.trim() === "") dropDraft(store);
  else keepForNextPage(KEY, place.account, { conversation: place.conversation, text }, store);
}

/** The text kept for this conversation and account, or "". Whatever was kept is removed: it is never given elsewhere. */
export function takeDraft(place: DraftPlace, store: Storage | null = tabStorage()): string {
  const kept = takeFromLastPage(KEY, place.account, store);
  return kept?.conversation === place.conversation && typeof kept.text === "string" ? kept.text : "";
}

/**
 * What the box holds once the page has come to life: the kept text, then on a new line what was typed while the page loaded.
 * A box that holds the kept text already (a browser putting the form back), or the kept text and more typed after it, gives it
 * once. Nothing is cut: a text over the message's longest shows whole, and Send says it is too long, as for any text in the box.
 */
export function restoredText(kept: string, typed: string): string {
  if (kept === "" || typed.startsWith(kept)) return typed;
  if (typed.trim() === "") return kept;
  return `${kept}\n${typed}`;
}

/**
 * The page has come to life (after mounting, so the server's markup matches): the message kept for this place goes into the
 * state with what the box holds (restoredText). What the state holds by then came from the box: a key handled before this ran.
 * React runs a mount effect twice in development; the second run finds nothing kept and leaves the first's text as it is.
 */
export function restoreDraft(
  place: DraftPlace,
  box: { readonly value: string } | null,
  setText: (update: (current: string) => string) => void,
  store: Storage | null = tabStorage(),
): void {
  const kept = takeDraft(place, store);
  const typed = box?.value ?? "";
  if (kept === "" && typed === "") return;
  setText((current) => restoredText(kept, current === "" ? typed : current));
}

/** Signing out: nothing written in this tab is left for whoever signs in next. */
export function dropDraft(store: Storage | null = tabStorage()): void {
  try {
    store?.removeItem(KEY);
  } catch {
    // Nothing could be kept, so nothing is left.
  }
}
