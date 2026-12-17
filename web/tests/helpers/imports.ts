import { posix } from "node:path";
import { LOCALES, type Locale } from "@/lib/i18n/locales";

/** The modules a file takes values from: every import, export-from and import() except `import type` and `export type`. */
export function valueImports(source: string): string[] {
  const found: string[] = [];
  for (const match of source.matchAll(/^\s*(?:import|export)\s+(type\s+)?(?:[^"';]*?\s+from\s+)?["']([^"']+)["']/gm)) if (!match[1]) found.push(match[2]);
  for (const match of source.matchAll(/\bimport\(\s*(?:["']([^"']+)["']|`([^`$]+)`)\s*\)/g)) found.push(match[1] ?? match[2]);
  return found;
}

/** Each import() whose module is not written out, which no test can follow: its first words. */
export function computedImports(source: string): string[] {
  return [...source.matchAll(/\bimport\(\s*(?!["'][^"']+["']\s*\)|`[^`$]+`\s*\))/g)].map((match) => source.slice(match.index, match.index + 40).split("\n")[0]);
}

/** A file whose first statement is "use client", after any comments. */
export const isClient = (source: string) => /^(?:\s|\/\/[^\n]*|\/\*[\s\S]*?\*\/)*["']use client["']/.test(source);

/** A file's text by its path from web/, or undefined when there is no such file. */
export type Read = (path: string) => string | undefined;

/**
 * The TypeScript file of web/ an import names, as the bundler finds it (a file before a folder, a folder by its index);
 * null for a package or a file of another kind; "missing" for a path of web/ that names no file.
 */
export function resolveImport(from: string, spec: string, read: Read): string | null | "missing" {
  const base = spec.startsWith("@/") ? spec.slice(2) : spec.startsWith(".") ? posix.join(posix.dirname(from), spec) : null;
  if (base === null) return null;
  const found = [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`].find((path) => read(path) !== undefined);
  if (/\.tsx?$/.test(base) && read(base) !== undefined) return base;
  if (found !== undefined) return found;
  return read(base) !== undefined ? null : "missing";
}

const LANGUAGE = new RegExp(`^lib/i18n/catalogue/(${LOCALES.join("|")})(?:/[^/]+)?\\.ts$`);

/** What a file of web/ is in the catalogue: its index, a language's file or one of its areas, or nothing. */
export function catalogueFile(path: string): Locale | "index" | null {
  if (path === "lib/i18n/catalogue/index.ts") return "index";
  return (LANGUAGE.exec(path)?.[1] as Locale | undefined) ?? null;
}
