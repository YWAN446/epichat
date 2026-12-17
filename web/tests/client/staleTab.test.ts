import { readFileSync, readdirSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

import { menuChoices } from "@/components/LanguageMenu";
import { draftOf, unsavedForm } from "@/components/panel/ProfilePanel";
import { en } from "@/lib/i18n/catalogue/en";
import { LOCALES, type Locale } from "@/lib/i18n/locales";
import { EMPTY_PROFILE, type ProfileFields } from "@/lib/profile/schema";
import { LEAVING_MS, SETTLE_MS, cookieLanguage, pageOpenedIn, reloadHolds, reloadIfStale, reloadLeaving, staleLanguage, watchReturns } from "@/lib/client/staleTab";
import { TabStorage, UnreadableStorage, blockedStorage } from "../helpers/storage";

/** Every set of offered languages. */
const SUBSETS: Locale[][] = Array.from({ length: 2 ** LOCALES.length }, (_, mask) => LOCALES.filter((_, index) => mask & (1 << index)));

const french = { cookies: "epichat_lang=fr", page: "en" as Locale, offered: ["en", "fr"] as Locale[], busy: false };
const actions = () => {
  const order: string[] = [];
  return { order, beforeReload: vi.fn(() => void order.push("leave")), reload: vi.fn(() => void order.push("reload")) };
};

/** A window and its document, as the page's listeners see them. */
function browserTab() {
  const win = new EventTarget();
  const doc = Object.assign(new EventTarget(), { visibilityState: "visible" as DocumentVisibilityState });
  return { win, doc };
}

afterEach(() => {
  vi.useRealTimers();
});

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
  it("starts the leaving, then reloads", () => {
    const tab = new TabStorage();
    const act = actions();
    expect(reloadIfStale(french, act, tab)).toBe(true);
    expect(act.order).toEqual(["leave", "reload"]);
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

  it("does not reload when the tab cannot remember that it did: it would reload on every focus", () => {
    const act = actions();
    expect(reloadIfStale(french, act, blockedStorage)).toBe(false);
    expect(reloadIfStale(french, act, null)).toBe(false);
    // it can write but not read back: as good as nothing remembered
    expect(reloadIfStale(french, act, new UnreadableStorage())).toBe(false);
    expect(act.order).toEqual([]);
    expect(() => pageOpenedIn("fr", blockedStorage)).not.toThrow();
    expect(() => pageOpenedIn("fr", new UnreadableStorage())).not.toThrow();
  });

  it("takes what it cannot make sense of in its own key as nothing tried", () => {
    const tab = new TabStorage();
    tab.setItem("epichat.languageReload", "not json");
    const act = actions();
    expect(reloadIfStale(french, act, tab)).toBe(true);
    expect(reloadIfStale(french, act, tab)).toBe(false);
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

describe("the tab coming back", () => {
  it("is looked at once the events that came with it have run, once for a focus and a showing together", () => {
    vi.useFakeTimers();
    const { win, doc } = browserTab();
    const check = vi.fn();
    watchReturns(win, doc, check);
    win.dispatchEvent(new Event("focus"));
    doc.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(SETTLE_MS - 1);
    expect(check).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(check).toHaveBeenCalledTimes(1);
  });

  it("is not looked at when the tab is hidden, nor after the page stops watching", () => {
    vi.useFakeTimers();
    const { win, doc } = browserTab();
    const check = vi.fn();
    const stop = watchReturns(win, doc, check);
    doc.visibilityState = "hidden";
    doc.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(SETTLE_MS);
    expect(check).not.toHaveBeenCalled();
    doc.visibilityState = "visible";
    win.dispatchEvent(new Event("focus"));
    stop();
    vi.advanceTimersByTime(SETTLE_MS);
    win.dispatchEvent(new Event("focus"));
    vi.advanceTimersByTime(SETTLE_MS);
    expect(check).not.toHaveBeenCalled();
  });

  // Two windows side by side, the language changed in one: a click on Send in the other gives it the focus on mousedown and
  // sends on mouseup. A file dialog closing gives the focus before the chosen file arrives.
  it.each([["a Send clicked"], ["a file chosen in a dialog"]])("lets %s as the window gets the focus go first: the reload waits for the next focus", () => {
    vi.useFakeTimers();
    const tab = new TabStorage();
    const { win, doc } = browserTab();
    const page = { busy: false };
    const act = actions();
    watchReturns(win, doc, () => reloadIfStale({ ...french, busy: page.busy }, act, tab));
    win.dispatchEvent(new Event("focus"));
    page.busy = true;
    vi.advanceTimersByTime(SETTLE_MS);
    expect(act.order).toEqual([]);
    page.busy = false;
    win.dispatchEvent(new Event("focus"));
    vi.advanceTimersByTime(SETTLE_MS);
    expect(act.order).toEqual(["leave", "reload"]);
  });

  it("lets the window go again within the wait (a file dialog, the menu's list, another window): the next return waits anew", () => {
    vi.useFakeTimers();
    const { win, doc } = browserTab();
    const check = vi.fn();
    watchReturns(win, doc, check);
    win.dispatchEvent(new Event("focus"));
    vi.advanceTimersByTime(SETTLE_MS - 100);
    win.dispatchEvent(new Event("blur"));
    vi.advanceTimersByTime(SETTLE_MS);
    expect(check).not.toHaveBeenCalled();
    win.dispatchEvent(new Event("focus"));
    vi.advanceTimersByTime(SETTLE_MS - 1);
    expect(check).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(check).toHaveBeenCalledTimes(1);
  });

  it("lets the tab be hidden again within the wait (a phone's file picker): the next showing waits anew", () => {
    vi.useFakeTimers();
    const { win, doc } = browserTab();
    const check = vi.fn();
    watchReturns(win, doc, check);
    doc.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(SETTLE_MS - 100);
    doc.visibilityState = "hidden";
    doc.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(SETTLE_MS);
    expect(check).not.toHaveBeenCalled();
    doc.visibilityState = "visible";
    doc.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(SETTLE_MS);
    expect(check).toHaveBeenCalledTimes(1);
  });

  // The click that brings the window back is on the paperclip: its dialog may take longer than the wait to open.
  it("holds the reload from a press on the paperclip until the next return, whose wait gives the chosen file the time to arrive", () => {
    vi.useFakeTimers();
    const tab = new TabStorage();
    const { win, doc } = browserTab();
    const page = { attaching: false, picking: false };
    const act = actions();
    watchReturns(win, doc, () => reloadIfStale({ ...french, busy: page.attaching || page.picking }, act, tab), { back: () => void (page.picking = false) });
    win.dispatchEvent(new Event("focus"));
    page.picking = true; // the press
    vi.advanceTimersByTime(SETTLE_MS); // the dialog is still opening
    expect(act.order).toEqual([]);
    // the dialog opens and closes; the window comes back, and the file arrives within the wait
    win.dispatchEvent(new Event("blur"));
    win.dispatchEvent(new Event("focus"));
    expect(page.picking).toBe(false);
    page.attaching = true;
    vi.advanceTimersByTime(SETTLE_MS);
    expect(act.order).toEqual([]);
  });

  it("does not hold the reload for good when the dialog closes without a word (a browser without cancel)", () => {
    vi.useFakeTimers();
    const tab = new TabStorage();
    const { win, doc } = browserTab();
    const page = { picking: false };
    const act = actions();
    watchReturns(win, doc, () => reloadIfStale({ ...french, busy: page.picking }, act, tab), { back: () => void (page.picking = false) });
    win.dispatchEvent(new Event("focus"));
    page.picking = true;
    vi.advanceTimersByTime(SETTLE_MS);
    expect(act.order).toEqual([]);
    // no change, no cancel: then a return
    win.dispatchEvent(new Event("focus"));
    vi.advanceTimersByTime(SETTLE_MS);
    expect(act.order).toEqual(["leave", "reload"]);
  });
});

describe("a page leaving for a reload", () => {
  /** The page's side, with what it was asked to do, in order. */
  function leavingPage(box = { text: "Half" }) {
    const win = new EventTarget();
    const done: string[] = [];
    const leaving = reloadLeaving(win, { keep: () => void done.push(`keep ${box.text}`), drop: () => void done.push("drop"), stay: () => void done.push("stay") });
    return { win, done, leaving, box };
  }
  const restored = () => Object.assign(new Event("pageshow"), { persisted: true });
  it("keeps the message when it goes, as the box holds it then; nothing while no reload was started", () => {
    vi.useFakeTimers();
    const { win, done, leaving, box } = leavingPage();
    win.dispatchEvent(new Event("pagehide"));
    expect(done).toEqual([]);
    leaving.start();
    box.text = "Half-written";
    win.dispatchEvent(new Event("pagehide"));
    expect(done).toEqual(["keep Half-written"]);
  });

  it("works again when the reload is slow or was stopped, and still keeps the box if the page does go", () => {
    vi.useFakeTimers();
    const { win, done, leaving } = leavingPage();
    leaving.start();
    vi.advanceTimersByTime(LEAVING_MS - 1);
    expect(done).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(done).toEqual(["stay"]);
    win.dispatchEvent(new Event("pagehide"));
    expect(done).toEqual(["stay", "keep Half"]);
  });

  it("drops the kept copy and works again at once when the page comes back from the back/forward cache", () => {
    vi.useFakeTimers();
    const { win, done, leaving } = leavingPage();
    leaving.start();
    win.dispatchEvent(new Event("pagehide"));
    win.dispatchEvent(new Event("pageshow"));
    expect(done).toEqual(["keep Half"]);
    win.dispatchEvent(restored());
    expect(done).toEqual(["keep Half", "drop", "stay"]);
    vi.advanceTimersByTime(LEAVING_MS);
    // restored, it is a page that started no reload
    win.dispatchEvent(new Event("pagehide"));
    win.dispatchEvent(restored());
    expect(done).toEqual(["keep Half", "drop", "stay"]);
  });

  it("starts once while leaving, and does nothing once the page has let go of it", () => {
    vi.useFakeTimers();
    const { win, done, leaving } = leavingPage();
    leaving.start();
    vi.advanceTimersByTime(LEAVING_MS - 1);
    leaving.start();
    vi.advanceTimersByTime(1);
    expect(done).toEqual(["stay"]);
    leaving.start();
    leaving.stop();
    win.dispatchEvent(new Event("pagehide"));
    win.dispatchEvent(restored());
    vi.advanceTimersByTime(LEAVING_MS);
    expect(done).toEqual(["stay"]);
  });

  it("is the chat's: a started reload holds back what would post, and the check is given the chat's own busy", () => {
    const chat = readFileSync("components/Chat.tsx", "utf8");
    expect(chat).toContain("busy: busy || picking.current || reloadStarted.current || holds.held()");
    expect(chat).toContain("return watchReturns(window, document, () => onReturn(), { back: () => void (picking.current = false) });");
    expect(chat.match(/onPicking=\{onPicking\}/g)).toHaveLength(2);
    expect(chat).toContain("reloadLeaving(window, {");
    // the paperclip's press, the file it brings, and its dialog closed without one
    const composer = readFileSync("components/Composer.tsx", "utf8");
    for (const piece of ["onPicking?.(true);", "onPicking?.(false);", 'input.addEventListener("cancel", cancelled);']) expect(composer).toContain(piece);
    expect(chat).toContain("if (!userText || live || attaching || reloadStarted.current) return;");
    expect(chat).toContain("if (attaching || live || reloadStarted.current) return;");
    expect(chat).toContain("onBeforeReload={startLeaving}");
    expect(chat).toContain("beforeReload: startLeaving");
    // nothing is kept before the reload: the box's last text is, when the page goes
    expect(chat).not.toMatch(/keepDraft\(conversationId, input\)/);
    expect(chat.match(/disabled=\{locked\}/g)).toHaveLength(4); // the welcome, the suggestions, the two composers
    expect(chat.match(/busy=\{locked\}/g)).toHaveLength(2); // the conversation list, the Dashboard's details
    expect(chat).toContain("busy={busy || leaving}");
    expect(chat).toContain("tryNextKey(turns, locked)");
  });
});

describe("what holds the automatic reload", () => {
  it("is held while any part holds it, and a part lets go once", () => {
    const holds = reloadHolds();
    expect(holds.held()).toBe(false);
    const form = holds.hold();
    const memory = holds.hold();
    form();
    form();
    expect(holds.held()).toBe(true);
    memory();
    expect(holds.held()).toBe(false);
  });

  it("is held by the Profile tab's form while a field differs from the saved profile, or a save is on its way", () => {
    const saved: ProfileFields = { ...EMPTY_PROFILE, role: "student", goals: ["learning"], countryInterest: "FRA", decisions: "School closures" };
    const draft = draftOf(en, saved);
    expect(unsavedForm(en, draft, saved, false)).toBe(false);
    expect(unsavedForm(en, draft, saved, true)).toBe(true);
    expect(unsavedForm(en, { ...draft, decisions: "School closures and masks" }, saved, false)).toBe(true);
    expect(unsavedForm(en, { ...draft, goals: [] }, saved, false)).toBe(true);
    // spaces around a word, or a country in other capitals, are what a save would keep anyway
    expect(unsavedForm(en, { ...draft, decisions: " School closures " }, saved, false)).toBe(false);
    expect(unsavedForm(en, { ...draft, country: "france" }, saved, false)).toBe(false);
    // a name the form does not know yet: the save would ask for another, so it is not saved
    expect(unsavedForm(en, { ...draft, country: "Frnce" }, saved, false)).toBe(true);
    const none = draftOf(en, EMPTY_PROFILE);
    expect(unsavedForm(en, { ...none, country: "Frnce" }, EMPTY_PROFILE, false)).toBe(true);
    expect(unsavedForm(en, { ...none, homeCountry: "Narnia" }, EMPTY_PROFILE, false)).toBe(true);
  });

  it("is held by each part of the Profile tab that holds what a reload would lose; the menu, used by the person, asks first", () => {
    const panel = readFileSync("components/panel/ProfilePanel.tsx", "utf8");
    expect(panel).toContain("useHoldReload(unsavedForm(texts, draft, profile, busy));");
    expect(panel.match(/useHoldReload\(busy\);/g)).toHaveLength(2); // the preferences, the memory list
    expect(panel).toContain("useHoldReload(editing);");
    expect(panel).toContain('useHoldReload(text.trim() !== "");');
    const chat = readFileSync("components/Chat.tsx", "utf8");
    expect(chat).toContain("<HoldReloadContext value={holds.hold}>");
    // the same holds, in the page's language; on Cancel nothing happens (chooseLanguage, tests/app/languageMenu.test.ts)
    expect(chat).toContain("const mayReload = () => !holds.held() || window.confirm(texts.languageMenu.unsavedProfile);");
    expect(chat).toContain("mayReload={mayReload}");
    expect(readFileSync("components/ChatHeader.tsx", "utf8")).toContain("onBeforeReload={onBeforeReload} mayReload={mayReload} />");
    expect(readFileSync("components/LanguageMenu.tsx", "utf8")).toContain("chooseLanguage(event.target.value, onBeforeReload, mayReload)");
  });
});
