import { describe, expect, it } from "vitest";

import { attachment, fileName, slugOf } from "@/lib/report/fileName";

/** The rule before this stage, as app/api/reports/[id]/route.ts had it: a title in ASCII keeps its result. */
const today = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "report";

/** Titles in ASCII, the same every run: printable characters, tabs and line breaks, long enough to be cut. */
function asciiTitles(count: number): string[] {
  const alphabet = [...Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)), "\t", "\n", "\r"];
  // xorshift32, in 32-bit integers
  let seed = 20261218;
  const next = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return seed >>> 0;
  };
  return Array.from({ length: count }, () => Array.from({ length: next() % 121 }, () => alphabet[next() % alphabet.length]).join(""));
}

describe("a report's file name", () => {
  it("keeps today's name and header for a title in ASCII, with no filename*", () => {
    expect(attachment(fileName("Measles in Kenya, SIR model", 1), "pdf")).toBe('attachment; filename="measles-in-kenya-sir-model-v1.pdf"');
    // the cut at 60 characters can leave a dash at the end, and keeps it
    const cut = "Measles in Kenya: closing schools and a vaccination campaign from day 20 to day 60";
    expect(slugOf(cut)).toBe("measles-in-kenya-closing-schools-and-a-vaccination-campaign-");
    expect(attachment(fileName(cut, 1), "md")).toBe('attachment; filename="measles-in-kenya-closing-schools-and-a-vaccination-campaign--v1.md"');
    const titles = asciiTitles(2000);
    expect(titles.some((title) => today(title).endsWith("-"))).toBe(true);
    for (const title of titles) {
      expect(slugOf(title)).toBe(today(title));
      expect(fileName(title, 7)).toEqual({ ascii: `${today(title)}-v7`, full: `${today(title)}-v7` });
      expect(attachment(fileName(title, 7), "docx")).toBe(`attachment; filename="${today(title)}-v7.docx"`);
    }
  });

  it("names a Spanish or French title in its own letters, and in ASCII without its accents", () => {
    expect(fileName("Sarampión en Kenia", 2)).toEqual({ ascii: "sarampion-en-kenia-v2", full: "sarampión-en-kenia-v2" });
    expect(attachment(fileName("Sarampión en Kenia", 2), "pdf")).toBe(`attachment; filename="sarampion-en-kenia-v2.pdf"; filename*=UTF-8''sarampi%C3%B3n-en-kenia-v2.pdf`);
    // French puts a no-break space before the colon; it is a mark between words like any other
    const french = "Rougeole au Kenya\u00a0: fermeture des écoles";
    expect(fileName(french, 3)).toEqual({ ascii: "rougeole-au-kenya-fermeture-des-ecoles-v3", full: "rougeole-au-kenya-fermeture-des-écoles-v3" });
    expect(attachment(fileName(french, 3), "md")).toBe(`attachment; filename="rougeole-au-kenya-fermeture-des-ecoles-v3.md"; filename*=UTF-8''rougeole-au-kenya-fermeture-des-%C3%A9coles-v3.md`);
    // an accent typed as a separate mark is the same letter
    expect(fileName("Sarampio\u0301n en Kenia", 2)).toEqual(fileName("Sarampión en Kenia", 2));
    expect(fileName("ÉPIDÉMIE", 1)).toEqual({ ascii: "epidemie-v1", full: "épidémie-v1" });
  });

  it("names a Chinese title in Chinese, and 'report' in ASCII", () => {
    expect(fileName("肯尼亚麻疹疫情", 1)).toEqual({ ascii: "report-v1", full: "肯尼亚麻疹疫情-v1" });
    expect(attachment(fileName("肯尼亚麻疹疫情", 1), "pdf")).toBe(`attachment; filename="report-v1.pdf"; filename*=UTF-8''%E8%82%AF%E5%B0%BC%E4%BA%9A%E9%BA%BB%E7%96%B9%E7%96%AB%E6%83%85-v1.pdf`);
    expect(slugOf("肯尼亚麻疹疫情")).toBe("report");
  });

  it("drops from the ASCII name a word with no letter or digit left, with its dash", () => {
    expect(fileName("COVID-19 在 Lombardy", 1)).toEqual({ ascii: "covid-19-lombardy-v1", full: "covid-19-在-lombardy-v1" });
    expect(fileName("肯尼亚 2026", 1)).toEqual({ ascii: "2026-v1", full: "肯尼亚-2026-v1" });
    expect(fileName("肯尼亚 麻疹", 1)).toEqual({ ascii: "report-v1", full: "肯尼亚-麻疹-v1" });
    // a letter with no accent to remove drops out of the ASCII name alone
    expect(fileName("Masern in Straßburg", 1)).toEqual({ ascii: "masern-in-straburg-v1", full: "masern-in-straßburg-v1" });
  });

  it("cuts a long title at 60 characters, never inside a character or a surrogate pair", () => {
    const chinese = "麻疹疫情".repeat(50);
    const name = fileName(chinese, 1);
    expect(Array.from(name.full.slice(0, -"-v1".length))).toHaveLength(60);
    expect(name.full).toBe(`${chinese.slice(0, 60)}-v1`);
    expect(name.ascii).toBe("report-v1");
    // U+20000 and on: each is two UTF-16 units
    const astral = Array.from({ length: 200 }, (_, i) => String.fromCodePoint(0x20000 + i)).join("");
    const far = fileName(astral, 1).full.slice(0, -"-v1".length);
    expect(far.isWellFormed()).toBe(true);
    expect(Array.from(far)).toEqual(Array.from(astral).slice(0, 60));
    expect(attachment(fileName(astral, 1), "pdf")).toContain(`filename*=UTF-8''${encodeURIComponent(far)}-v1.pdf`);
    // a lone half of a pair is not a letter
    expect(fileName("a\ud800b", 1)).toEqual({ ascii: "a-b-v1", full: "a-b-v1" });
  });

  it("names a title of marks only 'report', in both forms", () => {
    for (const title of ["!!! ???", "", "   ", "«\u00a0—\u00a0»", "？！、。"]) {
      expect(fileName(title, 4)).toEqual({ ascii: "report-v4", full: "report-v4" });
      expect(attachment(fileName(title, 4), "html")).toBe('attachment; filename="report-v4.html"');
    }
  });

  it("lets no quote, backslash, slash, colon, line break or other mark reach either form", () => {
    const title = `Sarampión "alto" \\ a/b: c\r\nd; 'e' (f) *g* 50% x=y`;
    const name = fileName(title, 1);
    expect(name).toEqual({ ascii: "sarampion-alto-a-b-c-d-e-f-g-50-x-y-v1", full: "sarampión-alto-a-b-c-d-e-f-g-50-x-y-v1" });
    const header = attachment(name, "pdf");
    expect(header).toBe(`attachment; filename="sarampion-alto-a-b-c-d-e-f-g-50-x-y-v1.pdf"; filename*=UTF-8''sarampi%C3%B3n-alto-a-b-c-d-e-f-g-50-x-y-v1.pdf`);
    // the full form is RFC 5987's attr-chars and percent escapes only
    const value = header.split("filename*=UTF-8''")[1];
    expect(value).toMatch(/^(?:[A-Za-z0-9!#$&+\-.^_`|~]|%[0-9A-F]{2})+$/);
  });
});
