import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { placed } from "@/components/i18n/placed";
import { en } from "@/lib/i18n/catalogue/en";

const html = (node: ReturnType<typeof placed>) => renderToStaticMarkup(createElement("p", null, node));
const link = createElement("a", { href: "mailto:team@example.org" }, "team@example.org");

describe("an entry with elements in it", () => {
  it("puts each part in its mark's place, in the language's own word order", () => {
    expect(html(placed(en.signIn.questions, link))).toBe('<p>Questions: <a href="mailto:team@example.org">team@example.org</a></p>');
    const afterward = (who: string, where: string) => `À ${where}, ${who} a écrit.`;
    expect(html(placed(afterward, createElement("b", null, "Ana"), "l'équipe"))).toBe("<p>À l&#x27;équipe, <b>Ana</b> a écrit.</p>");
  });

  it("takes as many parts as the entry has values: a call with one too few or one too many does not compile", () => {
    // @ts-expect-error one part too few: the sentence would print "undefined" in the third value's place
    expect(html(placed(en.signIn.about, en.signIn.openToAnyone, link))).toContain("undefined");
    // @ts-expect-error one part too many
    expect(html(placed(en.signIn.questions, link, link))).toBe('<p>Questions: <a href="mailto:team@example.org">team@example.org</a></p>');
  });
});
