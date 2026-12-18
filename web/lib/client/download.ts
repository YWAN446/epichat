/** A report file fetched for a download: the panel shows the route's message when the sim service cannot render (report spec, section 11). */
import { EXPORT_FORMATS, type ExportFormat } from "@/lib/enums";
import type { Catalogue } from "@/lib/i18n/catalogue/en";
import { ownProblem, type Problem } from "./problem";

/** The download links' order: the participant's preferred format first (profile spec, section 10). */
export function orderFormats(preferred: ExportFormat): ExportFormat[] {
  return [preferred, ...EXPORT_FORMATS.filter((format) => format !== preferred)];
}

/** A failure is the route's message, in the person's language, or EpiChat's own sentence when the route gave none. */
export type FetchedReport = { ok: true; blob: Blob; filename: string } | { ok: false; problem: Problem };

/**
 * The name in the title's own letters, from `filename*=UTF-8''…` (RFC 5987), percent-decoded; null when there is none,
 * when it is not UTF-8, or when it is not a bare file name (a path separator, a control or format character, dots only).
 */
function extendedName(disposition: string): string | null {
  const match = /filename\*\s*=\s*UTF-8'[^']*'([^;\s]+)/i.exec(disposition);
  if (!match) return null;
  let name: string;
  try {
    name = decodeURIComponent(match[1]);
  } catch {
    return null;
  }
  return /[/\\\p{Cc}\p{Cf}]/u.test(name) || /^\.+$/.test(name) ? null : name;
}

/** The file name the route chose, from Content-Disposition (filename*, then filename=); the format from the URL otherwise. */
function filenameOf(response: Response, url: string): string {
  const disposition = response.headers.get("content-disposition") ?? "";
  const extended = extendedName(disposition);
  if (extended) return extended;
  const match = /filename="([^"]+)"/.exec(disposition);
  if (match) return match[1];
  const format = /[?&]format=([a-z]+)/.exec(url)?.[1] ?? "bin";
  return `report.${format}`;
}

/** Hand a fetched file to the browser as a download. */
export function saveFile(file: { blob: Blob; filename: string }): void {
  const url = URL.createObjectURL(file.blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = file.filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** A report, or a run's Starsim script: any download route that names its file and answers a failure as { message }. */
export async function fetchReport(t: Catalogue, url: string, send: typeof fetch = fetch): Promise<FetchedReport> {
  const failed: FetchedReport = { ok: false, problem: ownProblem(t.dashboard.downloads.failed) };
  let response: Response;
  try {
    response = await send(url);
  } catch {
    return failed;
  }
  if (!response.ok) {
    try {
      const body = (await response.json()) as { message?: unknown };
      // the route answers in the person's language, which is the page's
      if (typeof body.message === "string" && body.message) return { ok: false, problem: ownProblem(body.message) };
    } catch {
      // Not JSON: EpiChat's own sentence below.
    }
    return failed;
  }
  return { ok: true, blob: await response.blob(), filename: filenameOf(response, url) };
}
