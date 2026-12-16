import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Every .ts and .tsx file under a folder, by its path from web/. */
function sources(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name).replaceAll("\\", "/");
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

/** The modules a file takes values from: every import, export-from and import() except `import type` and `export type`. */
function valueImports(source: string): string[] {
  const found: string[] = [];
  for (const match of source.matchAll(/^\s*(?:import|export)\s+(type\s+)?(?:[^"';]*?\s+from\s+)?["']([^"']+)["']/gm)) if (!match[1]) found.push(match[2]);
  for (const match of source.matchAll(/\bimport\(\s*["']([^"']+)["']\s*\)/g)) found.push(match[1]);
  return found;
}

const isClient = (source: string) => /^\s*(?:\/\/[^\n]*\n\s*)*["']use client["']/.test(source);
const INDEX = /(^|\/)i18n\/catalogue(\/index)?$/;
const LANGUAGE = /(^|\/)i18n\/catalogue\/(en|es|fr|zh)$/;
// Each language's provider is the one place its texts enter the browser, and English is the context's default.
const PROVIDERS: Record<string, string> = {
  "components/i18n/TextsContext.tsx": "en",
  "components/i18n/EnTexts.tsx": "en",
  "components/i18n/EsTexts.tsx": "es",
  "components/i18n/FrTexts.tsx": "fr",
  "components/i18n/ZhTexts.tsx": "zh",
};

describe("the catalogue in the browser", () => {
  it("is reached by a client component only through useTexts(): no client file takes the index or a language file as a value", () => {
    const clients = [...sources("components"), ...sources("app")].filter((file) => isClient(readFileSync(file, "utf8")));
    expect(clients).toContain("components/SignInForm.tsx");
    for (const file of clients) {
      for (const from of valueImports(readFileSync(file, "utf8"))) {
        expect(INDEX.test(from), `${file} imports ${from}`).toBe(false);
        if (LANGUAGE.test(from)) expect(from.endsWith(`/${PROVIDERS[file]}`), `${file} imports ${from}`).toBe(true);
      }
    }
  });

  it("tells a value import from a type import", () => {
    const source = [
      '"use client";',
      'import { en } from "@/lib/i18n/catalogue/en";',
      'import type { Catalogue } from "@/lib/i18n/catalogue";',
      'import {\n  catalogueFor,\n} from "../lib/i18n/catalogue";',
      'const es = await import("@/lib/i18n/catalogue/es");',
    ].join("\n");
    expect(isClient(source)).toBe(true);
    expect(valueImports(source)).toEqual(["@/lib/i18n/catalogue/en", "../lib/i18n/catalogue", "@/lib/i18n/catalogue/es"]);
  });
});
