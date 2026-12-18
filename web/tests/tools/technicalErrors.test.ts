import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TECHNICAL_ERRORS, isTechnicalError } from "@/lib/tools/types";

/** Every .ts file under a folder, by its path from web/. */
function sources(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name).replaceAll("\\", "/");
    if (entry.isDirectory()) return sources(path);
    return entry.name.endsWith(".ts") ? [path] : [];
  });
}

describe("the technical failures' words", () => {
  it("are the very words the tools write before a technical failure, and no other", () => {
    const written = new Set(sources("lib/tools").flatMap((file) => [...readFileSync(file, "utf8").matchAll(/\b([A-Z_]+(?: [A-Z_]+)* ERROR):/g)].map((m) => m[1])));
    expect([...written].sort()).toEqual([...TECHNICAL_ERRORS].sort());
  });

  it("tell a technical failure from plain words", () => {
    expect(isTechnicalError("CONFIG ERROR: an area needs its name.")).toBe(true);
    expect(isTechnicalError("FETCH ERROR: no health-system data returned for KEN")).toBe(true);
    expect(isTechnicalError("SIMULATION ERROR: the run failed.")).toBe(true);
    expect(isTechnicalError("This run was held back: the seed is larger than the first week's cases.")).toBe(false);
    expect(isTechnicalError("The CONFIG ERROR: words inside a sentence")).toBe(false);
    expect(isTechnicalError("CONFIG ERROR without its colon")).toBe(false);
  });
});
