import { describe, expect, it } from "vitest";
import { en } from "@/lib/i18n/catalogue/en";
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
    for (const r of rows) expect(r.text + r.english).not.toMatch(/[]/);
  });

  it("numbers a function's rows in the order of its examples and reaches every plural form", () => {
    const rows = reviewRows("fr").filter((r) => r.key.startsWith("signIn.passwordRules.length#"));
    expect(rows.map((r) => r.key)).toEqual(["signIn.passwordRules.length#1", "signIn.passwordRules.length#2", "signIn.passwordRules.length#3", "signIn.passwordRules.length#4", "signIn.passwordRules.length#5"]);
    expect(rows[0].english).toBe("At least 0 characters");
    expect(rows[1].english).toBe("At least 1 character");
  });
});
