"use client";

import { useState } from "react";
import { useTexts } from "@/components/i18n/TextsContext";
import { useWritten } from "@/components/i18n/useEnglish";
import type { Block } from "@/lib/chat/events";
import { summarizeActivity } from "@/lib/client/activity";
import { toolName } from "@/lib/client/toolLine";
import { ToolLine } from "./ToolLine";

/** `status` is the line's words while the reply is live (statusText). */
type Props = { blocks: Block[]; status: string | null; onExpand?: () => void };

const LINE = "text-sm text-ink-soft";

type Step = Extract<Block, { kind: "tool_result" | "web_search" | "web_fetch" }>;

/** One line for the reply's tool and web steps; the status text while the reply is live; a press shows each step. */
export function ActivityLine({ blocks, status, onExpand }: Props) {
  const texts = useTexts();
  const [open, setOpen] = useState(false);
  const steps = blocks.filter((block): block is Step => block.kind === "tool_result" || block.kind === "web_search" || block.kind === "web_fetch");
  const summary = summarizeActivity(texts, blocks);
  if (!status && steps.length === 0) return null;

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next) onExpand?.();
  }

  return (
    <div className="my-2">
      <button type="button" aria-expanded={open} disabled={steps.length === 0} onClick={toggle} className={`${LINE} rounded px-1 text-left hover:bg-paper-2 disabled:hover:bg-transparent`}>
        {status ?? summary}
        {steps.length > 0 && (
          <span aria-hidden="true" className="ml-1 text-ink-faint">
            {open ? "▾" : "▸"}
          </span>
        )}
      </button>
      {open && <ActivitySteps steps={steps} />}
    </div>
  );
}

/** The reply's steps, one line each, as a press on the summary shows them; a search's words and a page's title are the assistant's or the page's. */
export function ActivitySteps({ steps }: { steps: Step[] }) {
  const texts = useTexts();
  const written = useWritten();
  const label = (name: string) => {
    const tool = toolName(texts, name);
    return `${tool.icon} ${tool.name}`;
  };
  return (
    <ul className="mt-1 border-l-2 border-line pl-3">
      {steps.map((block, index) => (
        <li key={index}>
          {block.kind === "tool_result" ? (
            <ToolLine name={block.name} payload={block.payload} ok={block.ok} />
          ) : block.kind === "web_search" ? (
            <p className={`my-2 ${LINE}`}>
              <strong className="font-semibold">{label("web_search")}</strong> — {written.lang === undefined ? block.query : <span {...written}>{block.query}</span>}
            </p>
          ) : (
            <p className={`my-2 ${LINE}`}>
              <strong className="font-semibold">{label("web_fetch")}</strong> —{" "}
              <a {...written} href={block.url} target="_blank" rel="noreferrer" className="underline underline-offset-2">
                {block.title}
              </a>
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
