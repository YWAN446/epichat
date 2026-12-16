import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Every file under a folder, by its path from web/. */
function files(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name).replaceAll("\\", "/");
    if (entry.isDirectory()) return entry.name === "node_modules" || entry.name === ".next" ? [] : files(path);
    return [path];
  });
}

// Unicode's private-use area: no editor shows these characters, so source writes them as \uE000 escapes.
const PRIVATE_USE = /[\uE000-\uF8FF]/u;

describe("the source files", () => {
  it("hold no invisible private-use character", () => {
    const found = ["app", "components", "lib", "tests"]
      .flatMap(files)
      .flatMap((file) => readFileSync(file, "utf8").split("\n").flatMap((line, index) => (PRIVATE_USE.test(line) ? [`${file}:${index + 1}`] : [])));
    expect(found).toEqual([]);
  });
});
