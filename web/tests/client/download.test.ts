import { describe, expect, it, vi } from "vitest";

import { fetchReport, orderFormats } from "@/lib/client/download";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";
import { LOCALES } from "@/lib/i18n/locales";
import { attachment, fileName } from "@/lib/report/fileName";

function answering(status: number, body: BodyInit, headers: Record<string, string>) {
  return vi.fn(async () => new Response(body, { status, headers })) as unknown as typeof fetch;
}

describe("fetchReport", () => {
  it("returns the file and the name the server chose", async () => {
    const send = answering(200, new Uint8Array([37, 80, 68, 70]), { "content-type": "application/pdf", "content-disposition": 'attachment; filename="measles-v2.pdf"' });
    const result = await fetchReport(en, "/api/reports/r1?format=pdf", send);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("ok");
    expect(result.filename).toBe("measles-v2.pdf");
    expect(result.blob.type).toBe("application/pdf");
    expect(await result.blob.arrayBuffer()).toEqual(new Uint8Array([37, 80, 68, 70]).buffer);
    expect(send).toHaveBeenCalledWith("/api/reports/r1?format=pdf");
  });

  it("takes the name in the title's own letters from filename*, and today's name when there is none", async () => {
    const nameIn = async (disposition: string) => {
      const result = await fetchReport(en, "/api/reports/r1?format=pdf", answering(200, "x", { "content-type": "application/pdf", "content-disposition": disposition }));
      if (!result.ok) throw new Error("ok");
      return result.filename;
    };
    // the three headers of a title in ASCII, in Spanish and in Chinese
    expect(await nameIn('attachment; filename="measles-in-kenya-sir-model-v1.pdf"')).toBe("measles-in-kenya-sir-model-v1.pdf");
    expect(await nameIn(`attachment; filename="sarampion-en-kenia-v2.pdf"; filename*=UTF-8''sarampi%C3%B3n-en-kenia-v2.pdf`)).toBe("sarampión-en-kenia-v2.pdf");
    expect(await nameIn(`attachment; filename="report-v1.pdf"; filename*=UTF-8''%E8%82%AF%E5%B0%BC%E4%BA%9A%E9%BA%BB%E7%96%B9%E7%96%AB%E6%83%85-v1.pdf`)).toBe("肯尼亚麻疹疫情-v1.pdf");
    // in another letter case, before filename=, or with a language tag
    expect(await nameIn(`attachment; FILENAME*=utf-8''sarampi%C3%B3n-v2.pdf; filename="sarampion-v2.pdf"`)).toBe("sarampión-v2.pdf");
    expect(await nameIn(`attachment; filename*=UTF-8'es'sarampi%C3%B3n-v2.pdf`)).toBe("sarampión-v2.pdf");
    // the route's own headers come back as the full name, astral characters included
    for (const title of ["Sarampión en Kenia", "Rougeole au Kenya\u00a0: fermeture des écoles", "肯尼亚麻疹疫情", "𠀀𠀁𠀂 2026", "Measles in Kenya, SIR model"]) {
      const name = fileName(title, 3);
      expect(await nameIn(attachment(name, "pdf"))).toBe(`${name.full}.pdf`);
    }
  });

  it("falls back to filename=, then to the URL's format, when filename* is malformed, empty or not a bare file name", async () => {
    const nameIn = async (headers: Record<string, string>) => {
      const result = await fetchReport(en, "/api/reports/r1?format=pdf", answering(200, "x", { "content-type": "application/pdf", ...headers }));
      if (!result.ok) throw new Error("ok");
      return result.filename;
    };
    const withAscii = (extended: string) => nameIn({ "content-disposition": `attachment; filename="report-v1.pdf"; filename*=UTF-8''${extended}` });
    // a sequence cut short is not UTF-8
    expect(await withAscii("%E8%82-v1.pdf")).toBe("report-v1.pdf");
    expect(await nameIn({ "content-disposition": `attachment; filename*=UTF-8''%E8%82-v1.pdf` })).toBe("report.pdf");
    // a path, a control character, or dots only
    for (const extended of ["..%2F..%2Fevil.pdf", "a%2Fb.pdf", "a%5Cb.pdf", "a%0Ab.pdf", "a%00b.pdf", "a%7Fb.pdf", "a%E2%80%AEfdp.exe", "..", ".", "%2E%2E"]) expect(await withAscii(extended)).toBe("report-v1.pdf");
    // nothing after the quotes
    expect(await nameIn({ "content-disposition": `attachment; filename="report-v1.pdf"; filename*=UTF-8''` })).toBe("report-v1.pdf");
    expect(await nameIn({})).toBe("report.pdf");
  });

  it("falls back to a name from the URL when the server names none", async () => {
    const send = answering(200, "x", { "content-type": "application/octet-stream" });
    const result = await fetchReport(en, "/api/reports/r1?format=docx", send);
    expect(result).toMatchObject({ ok: true, filename: "report.docx" });
  });

  it("surfaces the server's message on a failure, and EpiChat's own when there is none", async () => {
    const down = answering(503, JSON.stringify({ code: "export_unavailable", message: "Word and PDF exports are temporarily unavailable. Markdown and HTML still work." }), { "content-type": "application/json" });
    expect(await fetchReport(en, "/api/reports/r1?format=pdf", down)).toEqual({ ok: false, problem: { text: "Word and PDF exports are temporarily unavailable. Markdown and HTML still work." } });
    const html = answering(500, "<html>oops</html>", { "content-type": "text/html" });
    expect(await fetchReport(en, "/api/reports/r1?format=pdf", html)).toEqual({ ok: false, problem: { text: "The download failed. Please try again." } });
    const offline = vi.fn(async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    expect(await fetchReport(en, "/api/reports/r1?format=pdf", offline)).toEqual({ ok: false, problem: { text: "The download failed. Please try again." } });
  });

  it.each(LOCALES)("in %s, says a download failed in the page's language, and passes on the server's message, which the server words in the person's language", async (locale) => {
    const t = catalogueFor(locale);
    const html = answering(500, "<html>oops</html>", { "content-type": "text/html" });
    expect(await fetchReport(t, "/api/runs/r1/script", html)).toEqual({ ok: false, problem: { text: t.dashboard.downloads.failed } });
    if (locale !== "en") expect(t.dashboard.downloads.failed).not.toBe(en.dashboard.downloads.failed);
    const refused = answering(404, JSON.stringify({ message: t.problems.routes.runGone }), { "content-type": "application/json" });
    expect(await fetchReport(t, "/api/runs/r1/script", refused)).toEqual({ ok: false, problem: { text: t.problems.routes.runGone } });
  });
});

describe("orderFormats", () => {
  it("puts the preferred format first and keeps the rest in order", () => {
    expect(orderFormats("docx")).toEqual(["docx", "md", "html", "pdf"]);
    expect(orderFormats("md")).toEqual(["md", "html", "docx", "pdf"]);
    expect(orderFormats("pdf")).toEqual(["pdf", "md", "html", "docx"]);
  });
});
