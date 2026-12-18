import { describe, expect, it } from "vitest";

import { introQuestions } from "@/lib/client/welcome";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";

describe("the welcome line", () => {
  it("has one fixed English heading", () => {
    expect(en.chat.welcome.heading).toBe("Which infectious disease scenario would you like to explore today?");
  });

  it("offers four introduction questions, in the page's language", () => {
    expect(introQuestions(en)).toEqual(["What is EpiChat?", "What can EpiChat do?", "How does a simulation work?", "What data does it use?"]);
    for (const locale of ["es", "fr", "zh"] as const) {
      const questions = introQuestions(catalogueFor(locale));
      expect(questions).toHaveLength(4);
      questions.forEach((question, index) => {
        expect(question).not.toBe(introQuestions(en)[index]);
        expect(question).toMatch(/[?？]$/);
      });
    }
  });
});
