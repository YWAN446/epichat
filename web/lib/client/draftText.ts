/**
 * The message being written, kept across a reload that changes the page's language: in the tab's own storage, never sent
 * anywhere. It lives for one page load: the next page to open takes it, for its own conversation or to throw it away.
 */

const KEY = "epichat.draft";

/** The tab's sessionStorage, or null where the browser blocks it. */
export function tabStorage(): Storage | null {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
}

/** Keep what is in the box for the conversation on screen (null: one with no id yet). An empty box keeps nothing. */
export function keepDraft(conversationId: string | null, text: string, store: Storage | null = tabStorage()): void {
  try {
    if (text.trim() === "") store?.removeItem(KEY);
    else store?.setItem(KEY, JSON.stringify({ conversation: conversationId, text }));
  } catch {
    // A private window or a full storage: the draft is lost, and the language still changes.
  }
}

/** The text kept for this conversation, or "". Whatever was kept is removed: a draft for another conversation is not given. */
export function takeDraft(conversationId: string | null, store: Storage | null = tabStorage()): string {
  try {
    const raw = store?.getItem(KEY);
    if (raw == null) return "";
    store?.removeItem(KEY);
    const kept = JSON.parse(raw) as { conversation?: unknown; text?: unknown } | null;
    return kept?.conversation === conversationId && typeof kept.text === "string" ? kept.text : "";
  } catch {
    return "";
  }
}

/** Signing out: nothing written in this tab is left for whoever signs in next. */
export function dropDraft(store: Storage | null = tabStorage()): void {
  try {
    store?.removeItem(KEY);
  } catch {
    // Nothing could be kept, so nothing is left.
  }
}
