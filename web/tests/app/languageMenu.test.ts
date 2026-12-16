import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LanguageMenu, languageCookie } from "@/components/LanguageMenu";
import type { Locale } from "@/lib/i18n/locales";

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
  it("is disabled while a reply is in progress", () => {
    expect(menu(["en", "es"], true)).toContain(`disabled=""`);
    expect(menu(["en", "es"])).not.toContain(`disabled=""`);
  });
  it("writes a cookie for the whole site that lasts a year", () => {
    expect(languageCookie("fr")).toBe("epichat_lang=fr; path=/; max-age=31536000; samesite=lax");
  });
  it("keeps the interface language apart from the profile's survey answer", () => {
    expect(readFileSync("components/LanguageMenu.tsx", "utf8")).not.toMatch(/api\/profile|preferredLanguage/);
    expect(readFileSync("lib/i18n/server.ts", "utf8")).not.toMatch(/profiles|preferred_language|preferredLanguage/);
  });
  it("sits in the chat header, fed by the pages, and leaves the sign-in page alone when one language is offered", () => {
    expect(readFileSync("components/ChatHeader.tsx", "utf8")).toContain("<LanguageMenu offered={languages} disabled={busy} />");
    for (const page of ["app/chat/page.tsx", "app/chat/[id]/page.tsx", "app/tutorial/page.tsx"]) expect(readFileSync(page, "utf8")).toContain("offeredLocales(participant.settings.offeredLanguages, isResearcher(");
    const signIn = readFileSync("app/sign-in/page.tsx", "utf8");
    expect(signIn).toContain("offeredLocales(settings.offeredLanguages, false)");
    expect(signIn).toContain("{languages.length > 1 && (");
  });
});
