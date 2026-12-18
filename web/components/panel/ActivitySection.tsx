"use client";

import { useLocale, useTexts } from "@/components/i18n/TextsContext";
import { useStoredIn, useWritten } from "@/components/i18n/useEnglish";
import { formatDuration } from "@/lib/client/activity";
import type { ActivityItem } from "@/lib/client/artifacts";
import { toolName } from "@/lib/client/toolLine";

/**
 * Every tool and web step of the conversation, in order: a tool's detail is its payload's fields, in English (a held run's
 * message, in the language it was written in); a search's or a page's, the assistant's or the page's words. On a page in
 * another language, a failed step's English detail (its CONFIG ERROR, FETCH ERROR or SIMULATION ERROR) is headed as technical.
 */
export function ActivitySection({ items }: { items: ActivityItem[] }) {
  const texts = useTexts();
  const page = useLocale();
  const stored = useStoredIn();
  const written = useWritten();
  if (items.length === 0) return <p className="text-ink-faint">{texts.dashboard.activityEmpty}</p>;
  return (
    <ol className="space-y-1.5">
      {items.map((item, index) => {
        const tool = toolName(texts, item.name);
        const technical = page !== "en" && item.kind === "tool" && !item.ok && (item.language ?? "en") === "en";
        return (
          <li key={index} className={item.ok ? "" : "text-warn-ink"}>
            <span className="font-medium">
              {item.ok ? "" : "⚠ "}
              {`${tool.icon} ${tool.name}`}
            </span>
            {item.durationMs !== null && <span className="ml-1 text-xs text-ink-faint">{formatDuration(texts, item.durationMs)}</span>}
            {item.detail && technical && <p className="text-xs text-ink-faint">{texts.problems.technicalDetail}</p>}
            {item.detail && (
              <p {...(item.kind === "tool" ? stored(item.language) : written)} className="text-xs break-words text-ink-soft">
                {item.detail}
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
