import { createElement } from "react";
import { prerender } from "react-dom/static";
import { describe, expect, it, vi } from "vitest";
import type { Locale } from "@/lib/i18n/locales";

// Next's build gives a client component the app router's next/dynamic; vitest would otherwise load the pages one.
vi.mock("next/dynamic", async () => {
  const loaded = (await import("next/dist/shared/lib/app-dynamic")) as { default?: unknown };
  return { default: loaded.default ?? loaded };
});

const { Texts } = await import("@/components/i18n/Texts");
const { useLocale, useTexts } = await import("@/components/i18n/TextsContext");

async function render(locale: Locale): Promise<{ html: string; seen: string[] }> {
  const seen: string[] = [];
  function Probe() {
    const shown = `${useLocale()}:${useTexts().languageMenu.label}`;
    seen.push(shown);
    return shown;
  }
  const { prelude } = await prerender(createElement(Texts, { locale } as Parameters<typeof Texts>[0], createElement(Probe)));
  // The streaming renderer marks where a text ends with <!-- -->; only the text matters here.
  return { html: (await new Response(prelude).text()).replaceAll("<!-- -->", ""), seen };
}

describe("the layout's choice of texts", () => {
  it.each<[Locale, string]>([
    ["en", "Language"],
    ["es", "Idioma"],
    ["fr", "Langue"],
    ["zh", "语言"],
  ])("renders %s's provider on the server, its children seeing only that language", async (locale, label) => {
    const { html, seen } = await render(locale);
    expect(html).toBe(`${locale}:${label}`);
    expect(seen.length).toBeGreaterThan(0);
    expect(new Set(seen)).toEqual(new Set([`${locale}:${label}`]));
  });
});
