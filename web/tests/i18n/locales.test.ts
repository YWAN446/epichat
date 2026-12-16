import { describe, expect, it } from "vitest";
import { isLocale, matchAccepted, offeredLocales, resolveLocale, type Locale } from "@/lib/i18n/locales";

describe("the language of a request", () => {
  const all: Locale[] = ["en", "es", "fr", "zh"];
  it("takes the cookie when that language is offered", () => {
    expect(resolveLocale({ cookie: "fr", acceptLanguage: "es", offered: all })).toBe("fr");
  });
  it.each([["de"], ["zh"], [""], ["x".repeat(500)], [undefined]])("ignores the cookie %j when it is not an offered language", (cookie) => {
    expect(resolveLocale({ cookie, acceptLanguage: "es-MX,en;q=0.5", offered: ["en", "es"] })).toBe("es");
    expect(resolveLocale({ cookie, acceptLanguage: null, offered: ["en", "es"] })).toBe("en");
  });
  it.each([
    ["es-MX", "es"], ["fr-CA,fr;q=0.9", "fr"], ["zh-CN", "zh"], ["zh-Hans-SG", "zh"], ["zh", "zh"],
    ["zh-TW", null], ["zh-HK", null], ["zh-Hant-TW", null], ["pt-BR;q=0.9,es;q=0.8", "es"], ["en;q=0.1,fr;q=0.9", "fr"], ["de", null], ["", null], [null, null],
  ])("matches the browser's %j to %j", (header, want) => {
    expect(matchAccepted(header, all)).toBe(want);
  });
  it("drops q=0 and falls through a Traditional Chinese tag to the next language", () => {
    expect(matchAccepted("fr;q=0,es;q=0.5", all)).toBe("es");
    expect(matchAccepted("zh-TW,fr;q=0.8", all)).toBe("fr");
  });
  it("offers English alone by default, the setting's languages to the public, and all of them to a researcher", () => {
    expect(offeredLocales(["en"], false)).toEqual(["en"]);
    expect(offeredLocales(["es", "xx", "en"], false)).toEqual(["en", "es"]);
    expect(offeredLocales([], false)).toEqual(["en"]);
    expect(offeredLocales(["en"], true)).toEqual(["en", "es", "fr", "zh"]);
  });
  it("knows the catalogue languages", () => {
    expect(isLocale("zh")).toBe(true);
    expect(isLocale("de")).toBe(false);
    expect(isLocale(undefined)).toBe(false);
  });
});
