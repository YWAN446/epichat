import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { useEnglish, useWritten } from "@/components/i18n/useEnglish";
import { englishIn, writtenIn } from "@/lib/i18n/textLanguage";
import { renderIn } from "../helpers/i18n";

describe("the language of a part that is not the page's", () => {
  it("is said only outside English, so English markup does not change", () => {
    expect(englishIn("en")).toEqual({});
    expect(writtenIn("en")).toEqual({});
    for (const locale of ["es", "fr", "zh"] as const) {
      expect(englishIn(locale)).toEqual({ lang: "en" });
      expect(writtenIn(locale)).toEqual({ lang: "" });
    }
  });

  it("is rendered as an attribute, lang=\"\" too (language unknown)", () => {
    expect(renderToStaticMarkup(createElement("p", englishIn("fr"), "Run 3"))).toBe('<p lang="en">Run 3</p>');
    expect(renderToStaticMarkup(createElement("p", writtenIn("fr"), "Hola"))).toBe('<p lang="">Hola</p>');
    expect(renderToStaticMarkup(createElement("p", writtenIn("en"), "Hola"))).toBe("<p>Hola</p>");
  });

  it("comes from the page's language in a client component", () => {
    function Parts() {
      return createElement("div", null, createElement("p", useEnglish(), "Run 3"), createElement("p", useWritten(), "Hola"));
    }
    expect(renderIn("en", createElement(Parts))).toBe("<div><p>Run 3</p><p>Hola</p></div>");
    expect(renderIn("zh", createElement(Parts))).toBe('<div><p lang="en">Run 3</p><p lang="">Hola</p></div>');
    expect(renderToStaticMarkup(createElement(Parts))).toBe("<div><p>Run 3</p><p>Hola</p></div>");
  });
});
