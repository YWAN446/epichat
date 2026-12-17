/** The sidebar's day groups and the row for a conversation the page just opened. */
import { titleFrom, type ConversationSummary } from "@/lib/db/conversations";
import type { Catalogue } from "@/lib/i18n/catalogue/en";
import { shortDate } from "@/lib/i18n/dates";

export type DayGroup = { label: string; items: ConversationSummary[] };
/** A day group, or the single unlabeled group shown before the browser's clock is known. */
export type SidebarGroup = { label: string | null; items: ConversationSummary[] };

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

/** "Today", "Yesterday", "Sep 30", or "Dec 25, 2025" in the browser's local time, in the page's language. */
export function dayLabel(t: Catalogue, iso: string, now: Date): string {
  const date = new Date(iso);
  if (dayKey(date) === dayKey(now)) return t.sidebar.today;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (dayKey(date) === dayKey(yesterday)) return t.sidebar.yesterday;
  return shortDate(t.locale, date, date.getFullYear() !== now.getFullYear());
}

/** Consecutive conversations with the same day label, in the order given (newest first). */
export function groupByDay(t: Catalogue, items: ConversationSummary[], now: Date): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const item of items) {
    const label = dayLabel(t, item.updatedAt, now);
    const last = groups.at(-1);
    if (last && last.label === label) last.items.push(item);
    else groups.push({ label, items: [item] });
  }
  return groups;
}

/**
 * The groups the sidebar renders. The server and the browser may sit in
 * different time zones, so the day labels are computed only once the browser's
 * clock is known (`now` set from an effect); until then, one unlabeled group
 * keeps the server-rendered and client-rendered trees identical.
 */
export function groupsFor(t: Catalogue, items: ConversationSummary[], now: Date | null): SidebarGroup[] {
  if (now) return groupByDay(t, items, now);
  return items.length === 0 ? [] : [{ label: null, items }];
}

/** The sidebar row for a conversation whose first turn just finished; the server's title rule, applied here. */
export function summaryFor(id: string, text: string, now: Date): ConversationSummary {
  return { id, title: titleFrom(text), updatedAt: now.toISOString() };
}
