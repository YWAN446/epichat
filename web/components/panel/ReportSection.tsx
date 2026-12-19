"use client";

import { useEffect, useRef, useState } from "react";
import { useTexts } from "@/components/i18n/TextsContext";
import { useStoredIn } from "@/components/i18n/useEnglish";
import { fetchReport, orderFormats, saveFile } from "@/lib/client/download";
import type { Problem } from "@/lib/client/problem";
import type { ExportFormat } from "@/lib/enums";
import type { Locale } from "@/lib/i18n/locales";
import type { ReportPayload } from "@/lib/report/document";

const LINK = "rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-accent hover:border-accent hover:bg-accent-wash disabled:opacity-50";

/** The four downloads, in the order the panel and the conversation offer them; their names are the same in every language. */
export const FORMATS: { format: ExportFormat; label: string }[] = [
  { format: "md", label: "Markdown" },
  { format: "html", label: "HTML" },
  { format: "docx", label: "Word" },
  { format: "pdf", label: "PDF" },
];

const labelOf = (format: ExportFormat) => FORMATS.find((entry) => entry.format === format)?.label ?? format;

/** How long the route's message stays under the buttons. */
const MESSAGE_MS = 60_000;

/** Why a download failed, under its button: EpiChat's own sentence or the route's message, each in the page's language. */
export function DownloadProblem({ problem }: { problem: Problem }) {
  return (
    <p role="status" className="mt-2 text-xs text-warn-ink">
      {problem.text}
    </p>
  );
}

/** `preferredFormat` (the profile's) goes first; without one the list keeps its order. */
type DownloadsProps = { reportId: string; onExport: (format: ExportFormat) => void; preferredFormat?: ExportFormat };

/**
 * The download links for one report, plus Open for the HTML in a new tab.
 * Markdown and HTML are plain links (the app renders them). Word and PDF are
 * fetched, so a sim-service failure shows the route's message here for a
 * minute instead of handing the browser a JSON file (report spec, section 11).
 */
export function ReportDownloads({ reportId, onExport, preferredFormat }: DownloadsProps) {
  const texts = useTexts();
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState<ExportFormat | null>(null);
  const timer = useRef<number | null>(null);
  const base = `/api/reports/${reportId}`;
  const hrefOf = (format: ExportFormat) => `${base}?format=${format}${format === "html" ? "&download=1" : ""}`;

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  async function download(format: ExportFormat) {
    onExport(format);
    setBusy(format);
    const result = await fetchReport(texts, hrefOf(format));
    setBusy(null);
    if (!result.ok) {
      setProblem(result.problem);
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setProblem(null), MESSAGE_MS);
      return;
    }
    saveFile(result);
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {orderFormats(preferredFormat ?? "md").map((format) => {
          const label = labelOf(format);
          return format === "md" || format === "html" ? (
            <a key={format} href={hrefOf(format)} download onClick={() => onExport(format)} className={LINK}>
              {label}
            </a>
          ) : (
            <button key={format} type="button" disabled={busy !== null} onClick={() => void download(format)} className={LINK}>
              {busy === format ? `${label}…` : label}
            </button>
          );
        })}
        <a href={`${base}?format=html`} target="_blank" rel="noreferrer" onClick={() => onExport("html")} className={LINK}>
          {texts.dashboard.downloads.open}
        </a>
      </div>
      {problem && <DownloadProblem problem={problem} />}
    </div>
  );
}

type Props = { report: ReportPayload | null; onExport: (format: ExportFormat) => void; preferredFormat?: ExportFormat };

/**
 * The latest report: its title and version, its sections, and the four downloads (report spec, section 10), the preferred one
 * first. Its title and headings are in the language it was written in, marked as such on a page in another.
 */
export function ReportSection({ report, onExport, preferredFormat }: Props) {
  const t = useTexts().dashboard.report;
  const storedIn = useStoredIn();
  if (!report || !report.report_id) return <p className="text-ink-faint">{t.empty}</p>;
  const own = storedIn(report.language);
  return (
    <div className="space-y-3">
      <div>
        <p {...own} className="font-medium">
          {report.title}
        </p>
        <p className="text-xs text-ink-faint">
          {report.unit === "characters" ? t.factsInCharacters(report.version, report.sections.length, report.words) : t.facts(report.version, report.sections.length, report.words)}
        </p>
      </div>
      <ol {...own} className="list-decimal pl-5 text-xs text-ink-soft">
        {report.sections.map((section) => (
          <li key={section.id}>{section.heading}</li>
        ))}
      </ol>
      <ReportDownloads reportId={report.report_id} onExport={onExport} preferredFormat={preferredFormat} />
    </div>
  );
}

/**
 * The tutorial's report block: the recorded report's title and the four formats. Markdown and HTML open the recorded
 * report from the practice route; Word and PDF need the simulation service, which a practice run never calls. The title
 * and its line are in `language`, the recording's, marked as such on a page in another; the rest is the page's.
 */
export function PracticeReport({ title, subtitle, language }: { title: string; subtitle: string; language: Locale }) {
  const t = useTexts().tutorial;
  const storedIn = useStoredIn();
  return (
    <div data-tutorial="practice-report" className="space-y-3">
      <div {...storedIn(language)}>
        <p className="font-medium">{title}</p>
        <p className="text-xs text-ink-faint">{subtitle}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <a href="/tutorial/report?format=md" target="_blank" rel="noreferrer" className={LINK}>
          Markdown
        </a>
        <a href="/tutorial/report?format=html" target="_blank" rel="noreferrer" className={LINK}>
          HTML
        </a>
        <button type="button" disabled className={LINK}>
          Word
        </button>
        <button type="button" disabled className={LINK}>
          PDF
        </button>
      </div>
      <p className="text-xs text-ink-faint">{t.practiceReport}</p>
    </div>
  );
}
