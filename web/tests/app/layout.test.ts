import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** `dynamic(() => import("./EsTexts")`, whatever the spacing, the quotes and the path to the file. */
const loadedLater = (name: string) => new RegExp(`\\bdynamic\\(\\s*(?:async\\s*)?\\(\\s*\\)\\s*=>\\s*import\\(\\s*(["'\`])(?:[^"'\`]*/)?${name}(?:\\.tsx)?\\1\\s*\\)`);
/** A static import of the file by any path: `from "./EsTexts"`, `from "@/components/i18n/EsTexts"`, `import "./EsTexts"`. */
const importedNow = (name: string) => new RegExp(`(?:\\bfrom|^\\s*import)\\s*(["'])(?:[^"']*/)?${name}(?:\\.tsx)?\\1`, "m");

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
      expect(texts).toMatch(loadedLater(name));
      expect(texts).not.toMatch(importedNow(name));
    }
  });

  it("finds a dynamic or a static import however it is written", () => {
    for (const written of ['dynamic(() => import("./EsTexts")', "dynamic( ()=>import( './EsTexts' )", "dynamic(async () =>\n  import(`./EsTexts.tsx`)\n)"]) expect(written).toMatch(loadedLater("EsTexts"));
    expect('dynamic(() => import("./EsTextsOld"))').not.toMatch(loadedLater("EsTexts"));
    for (const written of ['import { EsTexts } from "./EsTexts";', "import {\n  EsTexts,\n} from './EsTexts'", "import './EsTexts';", 'import { EsTexts } from "@/components/i18n/EsTexts";'])
      expect(written).toMatch(importedNow("EsTexts"));
    expect('import { EsTextsOld } from "./EsTextsOld";').not.toMatch(importedNow("EsTexts"));
    expect('const EsTexts = dynamic(() => import("./EsTexts"));').not.toMatch(importedNow("EsTexts"));
  });
});
