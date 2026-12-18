"use client";

import { placed } from "@/components/i18n/placed";
import { useTexts } from "@/components/i18n/TextsContext";
import { useStoredIn } from "@/components/i18n/useEnglish";
import type { ExportFormat } from "@/lib/enums";
import type { ReportPayload } from "@/lib/report/document";
import { ReportDownloads } from "./panel/ReportSection";

type Props = { payload: ReportPayload; onExport?: (format: ExportFormat) => void; /** The tutorial: the line alone; the practice report has its own block in the Dashboard. */ practice?: boolean };

/**
 * Under a successful write_report call: the report is ready, with the same downloads as the panel (report spec, section 10).
 * Its title is in the report's language, marked as such on a page in another.
 */
export function ReportLine({ payload, onExport, practice }: Props) {
  const t = useTexts().dashboard.report;
  const own = useStoredIn()(payload.language);
  if (!payload.report_id) return null;
  return (
    <section aria-label={t.lineLabel} className="my-3 rounded-xl border border-line bg-surface p-3">
      <p className="text-sm">
        {placed(
          (ready, title) => t.ready(ready, title, payload.version),
          <span className="font-medium">{t.readyLabel}</span>,
          own.lang === undefined ? payload.title : <span {...own}>{payload.title}</span>,
        )}
      </p>
      {!practice && (
        <div className="mt-2">
          <ReportDownloads reportId={payload.report_id} onExport={onExport ?? (() => {})} />
        </div>
      )}
    </section>
  );
}
