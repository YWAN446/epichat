"use client";

import { useTexts } from "@/components/i18n/TextsContext";
import { useStoredIn, useWritten } from "@/components/i18n/useEnglish";
import { formatDuration } from "@/lib/client/activity";
import type { ActivityItem } from "@/lib/client/artifacts";
import { toolName } from "@/lib/client/toolLine";

/**
 * Every tool and web step of the conversation, in order: a tool's detail is its payload's fields, in English (a held run's
 * message, in the language it was written in); a search's or a page's, the assistant's or the page's words.
 */
export function ActivitySection({ items }: { items: ActivityItem[] }) {
  const texts = useTexts();
  const stored = useStoredIn();
  const written = useWritten();
  if (items.length === 0) return <p className="text-ink-faint">{texts.dashboard.activityEmpty}</p>;
  return (
    <ol className="space-y-1.5">
      {items.map((item, index) => {
        const tool = toolName(texts, item.name);
        return (
          <li key={index} className={item.ok ? "" : "text-warn-ink"}>
            <span className="font-medium">
              {item.ok ? "" : "⚠ "}
              {`${tool.icon} ${tool.name}`}
            </span>
            {item.durationMs !== null && <span className="ml-1 text-xs text-ink-faint">{formatDuration(texts, item.durationMs)}</span>}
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
