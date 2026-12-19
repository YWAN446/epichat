import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { catalogueFile, computedImports, isClient, resolveImport, valueImports, type Read } from "../helpers/imports";

/** Every .ts and .tsx file under a folder, by its path from web/. */
function sources(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name).replaceAll("\\", "/");
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

// Each language's provider is the one component that takes its texts, and English is the context's default. A module in
// lib/ may take English as a value too, for text that stays English: English is in every page's bundle already. A
// language's own files take its areas.
const PROVIDERS: Record<string, string> = {
  "components/i18n/TextsContext.tsx": "en",
  "components/i18n/EnTexts.tsx": "en",
  "components/i18n/EsTexts.tsx": "es",
  "components/i18n/FrTexts.tsx": "fr",
  "components/i18n/ZhTexts.tsx": "zh",
};

/**
 * Every module a client file reaches through value imports inside web/, and each import that would put the catalogue's
 * index or another language into the browser, or that no test can follow, with the path that reached it.
 */
function follow(client: string, read: Read): { reached: string[]; problems: string[] } {
  const paths = new Map<string, string[]>([[client, [client]]]);
  const problems: string[] = [];
  for (const [file, path] of paths) {
    const source = read(file) ?? "";
    for (const call of computedImports(source)) problems.push(`${path.join(" → ")} has ${call}, which no test can follow`);
    for (const spec of valueImports(source)) {
      const target = resolveImport(file, spec, read);
      if (target === null) continue;
      if (target === "missing") {
        problems.push(`${path.join(" → ")} imports ${spec}, which is no file`);
        continue;
      }
      const part = catalogueFile(target);
      const allowed = part === null || (part !== "index" && (PROVIDERS[file] === part || catalogueFile(file) === part || (part === "en" && file.startsWith("lib/"))));
      if (!allowed) problems.push([...path, target].join(" → "));
      else if (!paths.has(target)) paths.set(target, [...path, target]);
    }
  }
  return { reached: [...paths.keys()], problems };
}

const cache = new Map<string, string | undefined>();
const readWeb: Read = (path) => {
  if (!cache.has(path)) cache.set(path, statSync(path, { throwIfNoEntry: false })?.isFile() ? readFileSync(path, "utf8") : undefined);
  return cache.get(path);
};

describe("the catalogue in the browser", () => {
  it("is reached by a client component only through useTexts(): no client file reaches the index or another language by any path", () => {
    const clients = [...sources("components"), ...sources("app")].filter((file) => isClient(readWeb(file) ?? ""));
    expect(clients).toContain("components/SignInForm.tsx");
    expect(follow("components/SignInForm.tsx", readWeb).reached).toContain("lib/signIn/flows.ts");
    expect(follow("components/i18n/Texts.tsx", readWeb).reached).toEqual(expect.arrayContaining(["lib/i18n/catalogue/es.ts", "lib/i18n/catalogue/es/common.ts", "lib/i18n/catalogue/en/common.ts"]));
    expect(clients.flatMap((file) => follow(file, readWeb).problems)).toEqual([]);
  });

  it("keeps the disease database and the diseases' names for matching, which only the server reads, out of the browser", () => {
    const clients = [...sources("components"), ...sources("app")].filter((file) => isClient(readWeb(file) ?? ""));
    const reached = new Set(clients.flatMap((file) => follow(file, readWeb).reached));
    // the forms' lists of names are the catalogue's
    expect(reached).toContain("lib/profile/options.ts");
    expect(reached).not.toContain("lib/disease/otherNames.ts");
    expect(reached).not.toContain("lib/disease/db.ts");
  });

  it("keeps the tutorial's recordings on the server: the page hands the workspace the one it plays", () => {
    const clients = [...sources("components"), ...sources("app")].filter((file) => isClient(readWeb(file) ?? ""));
    expect(clients).toContain("components/tutorial/TutorialWorkspace.tsx");
    const reached = new Set(clients.flatMap((file) => follow(file, readWeb).reached));
    // the workspace takes the recording's type only; recording.ts imports English's file and catalogue alone, which the
    // first test would not notice in the browser
    expect(reached).toContain("lib/tutorial/steps.ts");
    expect(reached).not.toContain("lib/tutorial/recording.ts");
    expect(reached).not.toContain("lib/tutorial/recordings.ts");
  });

  it("tells a value import from a type import, and a client file after a comment", () => {
    const source = [
      "/**",
      ' * A form. "use client" below.',
      " */",
      "// one more line",
      '"use client";',
      'import { en } from "@/lib/i18n/catalogue/en";',
      'import type { Catalogue } from "@/lib/i18n/catalogue";',
      'import {\n  catalogueFor,\n} from "../lib/i18n/catalogue";',
      'const es = await import("@/lib/i18n/catalogue/es");',
      "const fr = await import(`@/lib/i18n/catalogue/fr`);",
    ].join("\n");
    expect(isClient(source)).toBe(true);
    expect(isClient('import { x } from "y";\n"use client";')).toBe(false);
    expect(valueImports(source)).toEqual(["@/lib/i18n/catalogue/en", "../lib/i18n/catalogue", "@/lib/i18n/catalogue/es", "@/lib/i18n/catalogue/fr"]);
    expect(computedImports(source)).toEqual([]);
    expect(computedImports('const t = await import(`./catalogue/${code}`);\nconst u = await import(name);')).toEqual(["import(`./catalogue/${code}`);", "import(name);"]);
  });

  it("follows a client file through the modules it takes values from, to the catalogue's index or a language's area", () => {
    const files: Record<string, string> = {
      "components/Form.tsx": '"use client";\nimport { words } from "@/lib/client/words";\nimport { en } from "@/lib/i18n/catalogue/en";',
      "lib/client/words.ts": 'import { helper } from "./helper";\nimport { common } from "../i18n/catalogue/en/common";\nexport { words } from "./helper";',
      "lib/client/helper.ts":
        'import type { Catalogue } from "@/lib/i18n/catalogue";\nimport { common } from "@/lib/i18n/catalogue/es/common";\nimport { catalogueFor } from "../i18n/catalogue";\nimport { gone } from "./gone";\nconst late = import(`./${name}`);',
      "components/i18n/EsTexts.tsx": '"use client";\nimport { es } from "@/lib/i18n/catalogue/es";',
      "lib/i18n/catalogue/index.ts": "",
      "lib/i18n/catalogue/en.ts": "",
      "lib/i18n/catalogue/en/common.ts": "",
      "lib/i18n/catalogue/es.ts": 'import { common } from "./es/common";\nimport { fr } from "./fr";',
      "lib/i18n/catalogue/es/common.ts": 'import { catalogueFor } from "..";',
      "lib/i18n/catalogue/fr.ts": "",
    };
    const read: Read = (path) => files[path];
    expect(follow("components/Form.tsx", read)).toEqual({
      reached: ["components/Form.tsx", "lib/client/words.ts", "lib/client/helper.ts", "lib/i18n/catalogue/en/common.ts"],
      problems: [
        "components/Form.tsx → lib/i18n/catalogue/en.ts",
        "components/Form.tsx → lib/client/words.ts → lib/client/helper.ts has import(`./${name}`);, which no test can follow",
        "components/Form.tsx → lib/client/words.ts → lib/client/helper.ts → lib/i18n/catalogue/es/common.ts",
        "components/Form.tsx → lib/client/words.ts → lib/client/helper.ts → lib/i18n/catalogue/index.ts",
        "components/Form.tsx → lib/client/words.ts → lib/client/helper.ts imports ./gone, which is no file",
      ],
    });
    // A provider's language is followed into its files, which may take its own areas and nothing else.
    expect(follow("components/i18n/EsTexts.tsx", read).problems).toEqual([
      "components/i18n/EsTexts.tsx → lib/i18n/catalogue/es.ts → lib/i18n/catalogue/fr.ts",
      "components/i18n/EsTexts.tsx → lib/i18n/catalogue/es.ts → lib/i18n/catalogue/es/common.ts → lib/i18n/catalogue/index.ts",
    ]);
  });
});
