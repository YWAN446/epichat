import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { LanguageMenu, chooseLanguage, languageCookie } from "@/components/LanguageMenu";
import type { Locale } from "@/lib/i18n/locales";
import { renderIn } from "../helpers/i18n";

const menu = (offered: Locale[], disabled?: boolean) => renderToStaticMarkup(createElement(LanguageMenu, { offered, disabled }));

describe("the language menu", () => {
  it("is not shown when one language is offered", () => {
    expect(menu(["en"])).toBe("");
  });
  it("lists each offered language by its own name", () => {
    const html = menu(["en", "es", "zh"]);
    expect(html).toContain(">English<");
    expect(html).toContain(">Español<");
    expect(html).toContain(">简体中文<");
    expect(html).not.toContain("Français");
    expect(html).toContain('lang="zh-Hans"');
    expect(html).toContain('aria-label="Language"');
  });
  it("shows the language the page is in, even when that one is not offered (a researcher's)", () => {
    const html = renderIn("zh", createElement(LanguageMenu, { offered: ["en", "es"] }));
    expect(html).toContain('<option value="zh" lang="zh-Hans" selected="">简体中文</option>');
    expect(html.match(/<option /g)).toHaveLength(3);
    expect(renderIn("es", createElement(LanguageMenu, { offered: ["en", "es"] })).match(/<option /g)).toHaveLength(2);
  });
  it("cannot grow wider than the longest name needs, so it cannot squeeze the top bar", () => {
    expect(menu(["en", "es", "fr", "zh"])).toMatch(/<select[^>]*class="[^"]*\bmax-w-32\b/);
  });
  it("is disabled while a reply is in progress", () => {
    expect(menu(["en", "es"], true)).toContain(`disabled=""`);
    expect(menu(["en", "es"])).not.toContain(`disabled=""`);
  });
  it("writes a cookie for the whole site that lasts a year", () => {
    expect(languageCookie("fr")).toBe("epichat_lang=fr; path=/; max-age=31536000; samesite=lax");
  });
  it("lets the page keep what it would lose, then sets the cookie and reloads", () => {
    const order: string[] = [];
    const page = { set cookie(value: string) { order.push(`cookie ${value}`); } };
    vi.stubGlobal("document", page);
    vi.stubGlobal("window", { location: { reload: () => void order.push("reload") } });
    try {
      chooseLanguage("es", () => void order.push("keep"));
      chooseLanguage("fr");
    } finally {
      vi.unstubAllGlobals();
    }
    expect(order).toEqual(["keep", `cookie ${languageCookie("es")}`, "reload", `cookie ${languageCookie("fr")}`, "reload"]);
  });
  it("asks first where the page says so: on a no it keeps nothing, writes no cookie and does not reload; on a yes it goes on", () => {
    const order: string[] = [];
    const page = { set cookie(value: string) { order.push(`cookie ${value}`); } };
    vi.stubGlobal("document", page);
    vi.stubGlobal("window", { location: { reload: () => void order.push("reload") } });
    const asked = (answer: boolean) => () => {
      order.push(`asked: ${answer ? "yes" : "no"}`);
      return answer;
    };
    try {
      chooseLanguage("es", () => void order.push("keep"), asked(false));
      chooseLanguage("fr", () => void order.push("keep"), asked(true));
    } finally {
      vi.unstubAllGlobals();
    }
    expect(order).toEqual(["asked: no", "asked: yes", "keep", `cookie ${languageCookie("fr")}`, "reload"]);
  });
  it("is in the privacy notice: the cookie, and the language Anthropic is told when the pages are not in English", () => {
    const notice = readFileSync("../docs/privacy.html", "utf8").replace(/\s+/g, " ");
    expect(notice).toContain(
      "EpiChat uses only two kinds of cookie: the ones that keep you signed in and, if you choose a language for its pages, one that keeps that choice. It remembers how you arranged the panels in your own browser. It has no advertising or tracking cookies from other companies.",
    );
    expect(notice).toContain(
      "and what the assistant remembers about you. When your pages are not in English, it is also told which language they are in. If you attach a picture",
    );
  });
  it("keeps the interface language apart from the profile's survey answer", () => {
    expect(readFileSync("components/LanguageMenu.tsx", "utf8")).not.toMatch(/api\/profile|preferredLanguage/);
    expect(readFileSync("lib/i18n/server.ts", "utf8")).not.toMatch(/profiles|preferred_language|preferredLanguage/);
  });
  it("sits in the chat header and on the pages before it, fed by the pages, and leaves the sign-in page alone when one language is offered", () => {
    expect(readFileSync("components/ChatHeader.tsx", "utf8")).toContain("<LanguageMenu offered={languages} disabled={busy} compact onBeforeReload={onBeforeReload} mayReload={mayReload} />");
    // a switch reloads the page, which would throw away a reply in progress or an attached picture being read (a paid call);
    // once it has started, the page starts nothing new and keeps the message being written (tests/client/staleTab.test.ts)
    const chat = readFileSync("components/Chat.tsx", "utf8");
    expect(chat).toContain("const busy = live !== null || attaching;");
    expect(chat).toContain("busy={busy || leaving}");
    expect(chat).toContain("onBeforeReload={startLeaving}");
    for (const page of ["app/chat/page.tsx", "app/chat/[id]/page.tsx", "app/consent/page.tsx", "app/profile/page.tsx"]) expect(readFileSync(page, "utf8")).toContain("offeredLocales(participant.settings.offeredLanguages, isResearcher(");
    // no menu on the tutorial: its dimming covers the top bar for the whole tutorial (tests/app/pages.test.ts renders it);
    // a language changed elsewhere takes effect there on reload, its progress kept (tests/tutorial/boot.test.ts)
    expect(readFileSync("app/tutorial/page.tsx", "utf8")).toContain("languages={[]}");
    // a shared conversation's reader has no account: the public's languages only
    expect(readFileSync("app/s/[token]/page.tsx", "utf8")).toContain("offeredLocales(loadSettings().offeredLanguages, false)");
    const signIn = readFileSync("app/sign-in/page.tsx", "utf8");
    expect(signIn).toContain("offeredLocales(settings.offeredLanguages, false)");
    expect(signIn).toContain("{languages.length > 1 && (");
  });
});
