import { describe, expect, it, vi } from "vitest";
import type { Recording } from "@/lib/tutorial/recording";

// The person, and the language of their request; the recordings with one injected for a language, as Task 7 will add them.
const request = vi.hoisted(() => ({ locale: "en" as "en" | "es" | "fr" | "zh", files: {} as Record<string, unknown> }));
vi.mock("@/lib/participant.server", () => ({ requireParticipant: async () => ({ ok: true, user: { id: "u-1", email: "student@example.org" }, settings: {} }) }));
vi.mock("@/lib/i18n/server", () => ({ requestLocale: async () => request.locale }));
vi.mock("@/lib/tutorial/recordings", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/tutorial/recordings")>();
  request.files = { ...real.RECORDINGS };
  return { ...real, RECORDINGS: request.files, recordingFor: (locale: Parameters<typeof real.recordingFor>[0]) => real.recordingFor(locale, request.files) };
});

const { GET } = await import("@/app/tutorial/report/route");
const { catalogueFor } = await import("@/lib/i18n/catalogue");
const { renderHtml } = await import("@/lib/report/html");
const { renderMarkdown } = await import("@/lib/report/markdown");
const { loadRecording } = await import("@/lib/tutorial/recording");
const { RECORDED } = await import("@/lib/tutorial/recorded");
const { RECORDINGS } = await import("@/lib/tutorial/recordings");
const { recordedIn } = await import("../helpers/recordings");

async function answer(locale: typeof request.locale, format: string): Promise<{ status: number; type: string | null; body: string }> {
  request.locale = locale;
  const response = await GET(new Request(`http://localhost/tutorial/report?format=${format}`));
  return { status: response.status, type: response.headers.get("Content-Type"), body: await response.text() };
}

describe("the practice report's route", () => {
  it("gives the report of the recording the page plays: the language's own where the repository has one, English's elsewhere", async () => {
    const english = loadRecording()!;
    for (const locale of ["en", "es", "fr", "zh"] as const) {
      const { report } = RECORDED.includes(locale) ? (RECORDINGS[locale] as Recording) : english;
      expect(await answer(locale, "md"), locale).toEqual({ status: 200, type: "text/markdown; charset=utf-8", body: renderMarkdown(report) });
      expect(await answer(locale, "html"), locale).toEqual({ status: 200, type: "text/html; charset=utf-8", body: renderHtml(report) });
    }
  });

  it("gives English's report in a language with no recording of its own", async () => {
    const english = loadRecording()!;
    // English's recording alone, whatever the repository holds
    const kept = request.files;
    request.files = { en: kept.en };
    try {
      for (const locale of ["es", "fr", "zh"] as const) {
        expect(await answer(locale, "md"), locale).toEqual({ status: 200, type: "text/markdown; charset=utf-8", body: renderMarkdown(english.report) });
        expect(await answer(locale, "html"), locale).toEqual({ status: 200, type: "text/html; charset=utf-8", body: renderHtml(english.report) });
      }
    } finally {
      request.files = kept;
    }
  });

  it("gives a language's own recording's report where there is one, and English's elsewhere", async () => {
    const english = loadRecording()!;
    const made = recordedIn("es", english);
    const spanish = { ...made, report: { ...made.report, title: "Sarampión en Kenia" } };
    expect(renderMarkdown(spanish.report)).not.toBe(renderMarkdown(english.report));
    // English's and this Spanish one alone, whatever the repository holds: French has none
    const kept = request.files;
    request.files = { en: kept.en, es: spanish };
    try {
      expect((await answer("es", "md")).body).toBe(renderMarkdown(spanish.report));
      expect((await answer("es", "html")).body).toBe(renderHtml(spanish.report));
      expect((await answer("fr", "md")).body).toBe(renderMarkdown(english.report));
    } finally {
      request.files = kept;
    }
  });

  it("answers a format it does not have in the page's language; English's message is the one recorded (tutorial-cards.txt)", async () => {
    for (const locale of ["en", "es", "fr", "zh"] as const) {
      const { status, body } = await answer(locale, "docx");
      expect(status).toBe(404);
      expect(JSON.parse(body)).toEqual({ code: "not_found", message: catalogueFor(locale).tutorial.reportNotFound });
    }
    expect(JSON.parse((await answer("en", "")).body).message).toBe("The practice report is available as HTML or Markdown.");
  });
});
