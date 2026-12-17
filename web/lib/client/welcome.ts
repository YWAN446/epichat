/** The empty conversation's introduction questions, in the page's language (the catalogue's suggestions.introQuestions). The heading is the catalogue's (chat.welcome). */
import type { Catalogue } from "@/lib/i18n/catalogue/en";

/** Four questions a newcomer can press before describing an outbreak; the prompt's About section answers them. A button reads what it sends. */
export function introQuestions(t: Catalogue): string[] {
  const q = t.suggestions.introQuestions;
  return [q.what, q.can, q.how, q.data];
}
