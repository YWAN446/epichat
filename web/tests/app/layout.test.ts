import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("the root layout", () => {
  const layout = readFileSync("app/layout.tsx", "utf8");

  it("sets the page's language from the request, not a fixed English", () => {
    expect(layout).toContain("HTML_LANG[");
    expect(layout).not.toContain('lang="en"');
  });
});
