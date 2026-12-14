"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { fetchReport, saveFile } from "@/lib/client/download";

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
  const own = useContext(OwnRuns);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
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
    const result = await fetchReport(`/api/runs/${runId}/script`);
    setBusy(false);
    if (!result.ok) {
      setMessage(result.message);
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setMessage(null), MESSAGE_MS);
      return;
    }
    setMessage(null);
    saveFile(result);
  }

  return (
    <div className="mt-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <button type="button" disabled={busy} onClick={() => void download()} className={LINK}>
          {busy ? "Starsim code…" : "Download Starsim code"}
        </button>
        <span className="text-xs text-ink-faint">A Python script that runs this simulation again in Starsim.</span>
      </div>
      {message && (
        <p role="status" className="mt-2 text-xs text-warn-ink">
          {message}
        </p>
      )}
    </div>
  );
}
