import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { en } from "@/lib/i18n/catalogue/en";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { GLOSSARIES } from "@/lib/i18n/glossary";
import { MARK_CLOSE, MARK_OPEN } from "@/lib/i18n/marks";
import { NOTES } from "@/lib/i18n/notes";
import { reviewRows } from "@/lib/i18n/review";
import { LOCALES } from "@/lib/i18n/locales";
import { leaves } from "../helpers/i18n";

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirected to ${to}`);
  },
  notFound: () => {
    throw new Error("not found");
  },
}));
// A researcher, signed in and through the first steps.
vi.mock("@/lib/participant.server", async () => {
  const { loadSettings } = await import("@/lib/config");
  const { redirectFor } = await import("@/lib/participant");
  const email = "researcher@example.org";
  return { redirectFor, loadParticipant: async () => ({ status: "ok", user: { id: "u-1", email }, profile: null, settings: loadSettings({ RESEARCHER_EMAILS: email }), consent: null }) };
});

describe("the readers' rows", () => {
  it("lists every text beside its English, functions filled in with their examples", () => {
    const rows = reviewRows("es");
    expect(rows.find((r) => r.key === "languageMenu.label")).toEqual({ key: "languageMenu.label", english: "Language", text: "Idioma", note: NOTES["languageMenu.label"] });
    const filled = rows.filter((r) => r.key.startsWith("signIn.codeSentTo#"));
    expect(filled.length).toBeGreaterThan(0);
    for (const r of rows) {
      expect(r.text).not.toMatch(/undefined|\[object/);
      expect(r.english).not.toMatch(/undefined|\[object/);
    }
  });

  it.each(LOCALES.filter((l) => l !== "en"))("has a row for every entry in %s, in the catalogue's order, with no raw marks", (locale) => {
    const rows = reviewRows(locale);
    const keys = rows.map((r) => r.key.replace(/#\d+$/, ""));
    expect([...new Set(keys)]).toEqual(leaves(en).map(([k]) => k));
    for (const r of rows) expect(r.text + r.english).not.toMatch(new RegExp(`[${MARK_OPEN}${MARK_CLOSE}]`));
  });

  it("numbers a function's rows in the order of its examples and reaches every plural form", () => {
    const rows = reviewRows("fr").filter((r) => r.key.startsWith("signIn.passwordRules.length#"));
    expect(rows.map((r) => r.key)).toEqual([1, 2, 3, 4, 5, 6].map((n) => `signIn.passwordRules.length#${n}`));
    expect(rows[0].english).toBe("At least 0 characters");
    expect(rows[1].english).toBe("At least 1 character");
    // French: one for 0 and 1, many for a million
    expect(rows.map((r) => r.text)).toEqual(["Au moins 0 caractère", "Au moins 1 caractère", "Au moins 2 caractères", "Au moins 5 caractères", "Au moins 21 caractères", "Au moins 1,000,000 de caractères"]);
  });

  it("leave out the catalogue's language, which is no text", () => {
    expect(reviewRows("fr").map((r) => r.key)).not.toContain("locale");
  });

  it("say where each text appears: the entry's own note, else its group's, else its area's", () => {
    const rows = reviewRows("fr");
    const noteOf = (key: string) => rows.find((r) => r.key === key)?.note;
    expect(noteOf("common.run#1")).toBe(NOTES["common.run"]);
    expect(noteOf("signIn.passwordRules.length#1")).toBe(NOTES["signIn.passwordRules"]);
    expect(noteOf("signIn.tagline")).toBe(NOTES.signIn);
    expect(NOTES["signIn.passwordRules.length"]).toBeUndefined();
    expect(NOTES["signIn.tagline"]).toBeUndefined();
    for (const r of rows) expect(r.note, r.key).toBeTruthy();
  });
});

/** Text as renderToStaticMarkup writes it inside an element. */
const escaped = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#x27;");
/** A table cell holding exactly this text, with the language's `lang` or with none, as `cellsOf` writes each. */
const cell = (text: string, lang?: string) => `${lang ? ` lang="${lang}"` : ""}>${escaped(text)}`;
/**
 * The page's cells, each written as `cell` writes it, with where the first such cell starts; read once: the page holds
 * thousands, and a search of the whole page for each of some 3,300 texts took 14 s.
 */
function cellsOf(html: string): Map<string, number> {
  const cells = new Map<string, number>();
  for (const match of html.matchAll(/<td([^>]*)>([\s\S]*?)<\/td>/g)) {
    const key = `${/ lang="[^"]*"/.exec(match[1])?.[0] ?? ""}>${match[2]}`;
    if (!cells.has(key)) cells.set(key, match.index);
  }
  return cells;
}

describe("the readers' page", () => {
  it("shows the glossary, then each text with where it appears; the page is English, and each cell of the language says so", async () => {
    const { default: TextsPage } = await import("@/app/admin/texts/page");
    const html = renderToStaticMarkup(await TextsPage({ searchParams: Promise.resolve({ lang: "zh" }) }));
    expect(html).toMatch(/<main lang="en" /);
    const cells = cellsOf(html);
    const shows = (text: string, lang?: string) => cells.has(cell(text, lang));
    const terms = GLOSSARIES.zh;
    for (const term of terms) {
      expect(shows(term.en), term.en).toBe(true);
      expect(shows(term.text, "zh-Hans"), term.en).toBe(true);
      if (term.avoid) expect(shows(term.avoid.join(", "), "zh-Hans"), term.en).toBe(true);
      if (term.note) expect(shows(term.note), term.en).toBe(true);
    }
    expect(html).toContain(">Where it appears</th>");
    const rows = reviewRows("zh");
    for (const row of rows) {
      expect(shows(row.text, "zh-Hans"), row.key).toBe(true);
      expect(shows(row.note!), row.key).toBe(true);
    }
    expect(cells.get(cell(terms.at(-1)!.text, "zh-Hans"))).toBeLessThan(html.indexOf(`>${rows[0].key}</td>`));
  });

  it("is English inside a page of any language, and so is the Researcher view", () => {
    expect(readFileSync("app/admin/page.tsx", "utf8")).toMatch(/<main lang="en" /);
  });

  it("writes a cell of Chinese in the Chinese faces: the element that carries the language takes the serif list that the rule sets", () => {
    const css = readFileSync("app/globals.css", "utf8").replaceAll("\r\n", "\n");
    // the base layer that holds the Chinese font list, to its closing brace
    const start = css.lastIndexOf("@layer base {", css.indexOf('"Songti SC"'));
    let depth = 0;
    let end = start;
    for (let i = css.indexOf("{", start); i < css.length; i++) {
      depth += css[i] === "{" ? 1 : css[i] === "}" ? -1 : 0;
      if (depth === 0) {
        end = i;
        break;
      }
    }
    expect(css.slice(start, end)).toMatch(/\n\s*\[lang="zh-Hans"\]\s*\{\s*font-family:\s*var\(--font-serif\);\s*\}/);
  });
});

describe.each(LOCALES.filter((l) => l !== "en"))("the %s rows with values", (locale) => {
  it("carry the language's own texts as arguments, never an English link label or sentence", () => {
    const english = catalogueFor("en").signIn;
    const own = catalogueFor(locale).signIn;
    const rows = reviewRows(locale);
    const englishTexts = [english.privacyNotice, english.termsOfUse, english.openToAnyone, english.openToInstitutions, english.unconfirmedAccount, english.ineligibleAccount, english.codeSentTo("[name@example.org]"), english.codeSentIfAccount("[name@example.org]")];
    for (const r of rows.filter((x) => /#\d+$/.test(x.key))) for (const words of englishTexts) expect(r.text, `${r.key} holds "${words}"`).not.toContain(words);
    for (const r of rows.filter((x) => x.key.startsWith("signIn.about#"))) {
      expect(r.text).toContain(`[${own.privacyNotice}]`);
      expect(r.text).toContain(`[${own.termsOfUse}]`);
    }
    expect(rows.find((r) => r.key === "signIn.codeArrives#1")?.text).toContain(own.codeSentTo("[name@example.org]"));
  });
});
