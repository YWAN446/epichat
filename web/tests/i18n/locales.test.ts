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
  it("drops an entry whose quality is not a number from 0 to 1, and a q=0", () => {
    for (const fr of ["fr;q=abc", "fr;q=", "fr;q=-1", "fr;q=2", "fr;q=0", "fr;q"]) {
      expect(matchAccepted(`${fr},es;q=0.1`, all), fr).toBe("es");
      expect(matchAccepted(fr, all), fr).toBeNull();
    }
    expect(matchAccepted("fr; Q = 0.5 ,es;q=0.1", all)).toBe("fr");
  });
  it("matches no language for *, and the named languages beside it", () => {
    expect(matchAccepted("*", all)).toBeNull();
    expect(matchAccepted("*;q=0.5", all)).toBeNull();
    expect(matchAccepted("*, fr;q=0.5", all)).toBe("fr");
  });
  it("counts a language named twice at its highest quality; of two equal qualities, the first in the header wins", () => {
    expect(matchAccepted("fr;q=0.2, es;q=0.9, fr;q=1", all)).toBe("fr");
    expect(matchAccepted("es;q=0.5, fr;q=0.5", all)).toBe("es");
    expect(matchAccepted("fr;q=0.5, es;q=0.5", all)).toBe("fr");
  });
  it("reads a very long header in one pass, without throwing", () => {
    expect(matchAccepted("x-;=q,*".repeat(2858).slice(0, 20_000), all)).toBeNull();
    expect(matchAccepted("a".repeat(20_000), all)).toBeNull();
    expect(matchAccepted(`${"de;q=0.5,".repeat(2000)}fr;q=0.6`, all)).toBe("fr");
    expect(matchAccepted(`${"es-MX;q=0.4, de, ".repeat(2000)}fr;q=0.3`, all)).toBe("es");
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

describe("a browser set to Traditional Chinese", () => {
  const all: Locale[] = ["en", "es", "fr", "zh"];
  // As Chrome and Firefox in Taiwan and a browser in Hong Kong send them: a bare zh follows the regional tag.
  const headers = ["zh-TW,zh;q=0.9,en-US;q=0.8,en;q=0.7", "zh-TW,zh;q=0.8,en-US;q=0.5,en;q=0.3", "zh-HK,zh;q=0.9,en;q=0.8"];
  it.each(headers)("gets English from %j through its own English entries, not Simplified Chinese", (header) => {
    expect(matchAccepted(header, all)).toBe("en");
    expect(matchAccepted(header, ["zh", "fr"])).toBeNull();
  });
  it("takes the next offered language after the Chinese ones", () => {
    expect(matchAccepted("zh-TW,zh;q=0.9,fr;q=0.8", all)).toBe("fr");
    expect(matchAccepted("ZH-tw,ZH;q=0.9", all)).not.toBe("zh");
  });
  it("still gives Simplified Chinese to a Simplified tag anywhere in the header, and to a bare zh with no Traditional tag", () => {
    expect(matchAccepted("zh-CN,zh;q=0.9,zh-TW;q=0.8", all)).toBe("zh");
    expect(matchAccepted("zh-TW,zh-SG;q=0.5,en;q=0.4", all)).toBe("zh");
    expect(matchAccepted("zh-Hans-HK,zh;q=0.9", all)).toBe("zh");
    expect(matchAccepted("zh,en;q=0.8", all)).toBe("zh");
  });
  it("does not count a Traditional tag the browser refuses (q=0)", () => {
    expect(matchAccepted("zh,zh-TW;q=0", all)).toBe("zh");
  });
});
