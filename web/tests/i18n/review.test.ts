import { describe, expect, it } from "vitest";
import { en } from "@/lib/i18n/catalogue/en";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { MARK_CLOSE, MARK_OPEN } from "@/lib/i18n/marks";
import { reviewRows } from "@/lib/i18n/review";
import { LOCALES } from "@/lib/i18n/locales";
import { leaves } from "../helpers/i18n";

describe("the readers' rows", () => {
  it("lists every text beside its English, functions filled in with their examples", () => {
    const rows = reviewRows("es");
    expect(rows.find((r) => r.key === "languageMenu.label")).toEqual({ key: "languageMenu.label", english: "Language", text: "Idioma" });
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
