import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("the root layout", () => {
  const layout = readFileSync("app/layout.tsx", "utf8");
  const texts = readFileSync("components/i18n/Texts.tsx", "utf8");

  it("sets the page's language from the request, not a fixed English", () => {
    expect(layout).toContain("HTML_LANG[");
    expect(layout).not.toContain('lang="en"');
  });

  it("loads another language's texts only on a page in that language", () => {
    // A static import of a provider from the layout would put every language in every page's script.
    expect(layout).not.toMatch(/EsTexts|FrTexts|ZhTexts/);
    for (const name of ["EsTexts", "FrTexts", "ZhTexts"]) {
      expect(texts).toContain(`dynamic(() => import("./${name}")`);
      expect(texts).not.toContain(`from "./${name}"`);
    }
  });
});
