"use client";

import { useTexts } from "@/components/i18n/TextsContext";
import { useStoredIn } from "@/components/i18n/useEnglish";
import { toolLine } from "@/lib/client/toolLine";
import type { CardPayload } from "@/lib/tools/types";

/**
 * The persistent one-line record of a tool call, as the Python chat showed it; the detail is the payload's fields, in English,
 * but for a held run's message, in the language it was written in.
 */
export function ToolLine({ name, payload, ok }: { name: string; payload: CardPayload | undefined; ok: boolean }) {
  const line = toolLine(useTexts(), name, payload, ok);
  const english = useStoredIn()(payload?.kind === "tool_error" ? payload.language : undefined);
  return (
    <p className={`my-2 text-sm ${line.warn ? "text-warn-ink" : "text-ink-soft"}`}>
      {line.warn ? "⚠ " : ""}
      <strong className="font-semibold">{`${line.icon} ${line.name}`}</strong>
      {line.detail ? (
        english.lang === undefined ? (
          ` — ${line.detail}`
        ) : (
          <>
            {" — "}
            <span {...english}>{line.detail}</span>
          </>
        )
      ) : (
        ""
      )}
    </p>
  );
}
