"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useTexts } from "@/components/i18n/TextsContext";
import { fetchReport, saveFile } from "@/lib/client/download";
import type { Problem } from "@/lib/client/problem";
import { DownloadProblem } from "./panel/ReportSection";

const LINK = "rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-accent hover:border-accent hover:bg-accent-wash disabled:opacity-50";
/** How long the route's message stays under the button. */
const MESSAGE_MS = 60_000;

/**
 * Whether the runs on screen are the reader's own, whose Starsim code they can download: on in a conversation, off
 * (the default) on a shared page, whose reader did not make the runs, and in the tutorial, whose runs are recorded.
 */
const OwnRuns = createContext(false);
export const OwnRunsProvider = OwnRuns.Provider;

/**
 * The download of a run as a Python script that builds and runs the same Starsim model (the owner, 2026-12-14). The
 * script is fetched, so a failure shows the route's message here instead of handing the browser a JSON file.
 */
export function RunCode({ runId }: { runId: string | null | undefined }) {
  const texts = useTexts();
  const own = useContext(OwnRuns);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  if (!own || !runId) return null;

  async function download() {
    setBusy(true);
    const result = await fetchReport(texts, `/api/runs/${runId}/script`);
    setBusy(false);
    if (!result.ok) {
      setProblem(result.problem);
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setProblem(null), MESSAGE_MS);
      return;
    }
    setProblem(null);
    saveFile(result);
  }

  return <RunCodeView busy={busy} problem={problem} onDownload={() => void download()} />;
}

/** The button, what it gives, and why a download failed. */
export function RunCodeView({ busy, problem, onDownload }: { busy: boolean; problem: Problem | null; onDownload: () => void }) {
  const t = useTexts().dashboard.downloads;
  return (
    <div className="mt-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <button type="button" disabled={busy} onClick={onDownload} className={LINK}>
          {busy ? t.starsimCodeBusy : t.starsimCode}
        </button>
        <span className="text-xs text-ink-faint">{t.starsimCodeAbout}</span>
      </div>
      {problem && <DownloadProblem problem={problem} />}
    </div>
  );
}
