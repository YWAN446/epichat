import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

import { menuChoices } from "@/components/LanguageMenu";
import { LOCALES, type Locale } from "@/lib/i18n/locales";
import { cookieLanguage, pageOpenedIn, reloadIfStale, staleLanguage } from "@/lib/client/staleTab";

/** A tab's sessionStorage. */
class TabStorage implements Storage {
  private items = new Map<string, string>();
  get length() {
    return this.items.size;
  }
  clear() {
    this.items.clear();
  }
  getItem(key: string) {
    return this.items.get(key) ?? null;
  }
  key(index: number) {
    return [...this.items.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.items.delete(key);
  }
  setItem(key: string, value: string) {
    this.items.set(key, value);
  }
}

const blocked = new Proxy({} as Storage, {
  get() {
    throw new DOMException("The operation is insecure.", "SecurityError");
  },
});

/** Every set of offered languages. */
const SUBSETS: Locale[][] = Array.from({ length: 2 ** LOCALES.length }, (_, mask) => LOCALES.filter((_, index) => mask & (1 << index)));

describe("a tab left in another language", () => {
  it("is stale when the cookie names another offered language and nothing is in progress", () => {
    expect(staleLanguage({ cookie: "fr", page: "en", offered: ["en", "fr"], busy: false })).toBe(true);
    expect(staleLanguage({ cookie: "fr", page: "en", offered: ["en", "fr"], busy: true })).toBe(false); // a reply is running
    expect(staleLanguage({ cookie: "fr", page: "en", offered: ["en"], busy: false })).toBe(false); // not offered: a reload would change nothing, every time
    expect(staleLanguage({ cookie: undefined, page: "es", offered: ["en", "es"], busy: false })).toBe(false);
    expect(staleLanguage({ cookie: "xx", page: "en", offered: ["en", "fr"], busy: false })).toBe(false);
    expect(staleLanguage({ cookie: "fr", page: "fr", offered: ["en", "fr"], busy: false })).toBe(false);
  });

  it("is never stale where the page has no language menu: the tutorial's workspace, or one language offered", () => {
    expect(staleLanguage({ cookie: "fr", page: "en", offered: [], busy: false })).toBe(false);
    for (const page of LOCALES) {
      for (const offered of SUBSETS) {
        if (menuChoices(offered, page) !== null) continue;
        for (const cookie of [...LOCALES, undefined]) expect(staleLanguage({ cookie, page, offered, busy: false })).toBe(false);
      }
    }
  });

  it("is looked for by the chat only (not the tutorial's workspace), and only where its menu shows", () => {
    const watching = ["components", "app"].flatMap((folder) =>
      readdirSync(folder, { recursive: true, encoding: "utf8" })
        .filter((name) => /\.tsx?$/.test(name) && readFileSync(`${folder}/${name}`, "utf8").includes("reloadIfStale("))
        .map((name) => `${folder}/${name.replaceAll("\\", "/")}`),
    );
    expect(watching).toEqual(["components/Chat.tsx"]);
    expect(readFileSync("components/Chat.tsx", "utf8")).toContain("if (menuChoices(languages, page) === null) return;");
  });

  it("reads the language from the page's cookies", () => {
    expect(cookieLanguage("epichat_lang=fr")).toBe("fr");
    expect(cookieLanguage("sb-auth=abc=def; epichat_lang=zh; other=1")).toBe("zh");
    expect(cookieLanguage("not_epichat_lang=fr; epichat_language=es")).toBeUndefined();
    expect(cookieLanguage("")).toBeUndefined();
  });
});

describe("reloading a stale tab", () => {
  const french = { cookies: "epichat_lang=fr", page: "en" as Locale, offered: ["en", "fr"] as Locale[], busy: false };
  const actions = () => {
    const order: string[] = [];
    return { order, beforeReload: vi.fn(() => void order.push("keep")), reload: vi.fn(() => void order.push("reload")) };
  };

  it("keeps the message being written, then reloads", () => {
    const tab = new TabStorage();
    const act = actions();
    expect(reloadIfStale(french, act, tab)).toBe(true);
    expect(act.order).toEqual(["keep", "reload"]);
  });

  it("does not reload while a reply or an attachment is in progress, and does once it is over", () => {
    const tab = new TabStorage();
    const act = actions();
    expect(reloadIfStale({ ...french, busy: true }, act, tab)).toBe(false);
    expect(act.order).toEqual([]);
    expect(reloadIfStale(french, act, tab)).toBe(true);
  });

  it("does not repeat on every focus when the reload did not change the page's language", () => {
    const tab = new TabStorage();
    const act = actions();
    expect(reloadIfStale(french, act, tab)).toBe(true);
    // the focus and the tab's becoming visible come together
    expect(reloadIfStale(french, act, tab)).toBe(false);
    // the page opened again in English
    pageOpenedIn("en", tab);
    expect(reloadIfStale(french, act, tab)).toBe(false);
    expect(reloadIfStale(french, act, tab)).toBe(false);
    expect(act.reload).toHaveBeenCalledTimes(1);
    // another language is still followed, once
    expect(reloadIfStale({ ...french, cookies: "epichat_lang=es", offered: ["en", "es", "fr"] }, act, tab)).toBe(true);
    expect(act.reload).toHaveBeenCalledTimes(2);
  });

  it("follows each later change once the page has opened in the language it reloaded for", () => {
    const tab = new TabStorage();
    const act = actions();
    expect(reloadIfStale(french, act, tab)).toBe(true);
    pageOpenedIn("fr", tab);
    expect(reloadIfStale({ ...french, cookies: "epichat_lang=en", page: "fr" }, act, tab)).toBe(true);
    pageOpenedIn("en", tab);
    expect(reloadIfStale(french, act, tab)).toBe(true);
    expect(act.reload).toHaveBeenCalledTimes(3);
  });

  it("does not reload when the tab cannot remember that it did (a private window): it would reload on every focus", () => {
    const act = actions();
    expect(reloadIfStale(french, act, blocked)).toBe(false);
    expect(reloadIfStale(french, act, null)).toBe(false);
    expect(act.order).toEqual([]);
    expect(() => pageOpenedIn("fr", blocked)).not.toThrow();
  });

  it("does nothing for a page that is not stale", () => {
    const tab = new TabStorage();
    const act = actions();
    expect(reloadIfStale({ ...french, page: "fr" }, act, tab)).toBe(false);
    expect(reloadIfStale({ ...french, cookies: "" }, act, tab)).toBe(false);
    expect(act.order).toEqual([]);
    expect(tab.length).toBe(0);
  });
});
