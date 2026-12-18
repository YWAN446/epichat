/** The draft messages offered when the model made no suggestion (workspace spec, section 6), in the page's language (the catalogue's suggestions.drafts). The stage strip's words are the catalogue's (chat.stages). */
import type { Stage } from "@/lib/enums";
import type { Catalogue } from "@/lib/i18n/catalogue/en";

/** Each stage's drafts in the catalogue's language, three everywhere but while running. A button reads what it sends. */
export function draftsOf(t: Catalogue): Record<Stage, string[]> {
  const d = t.suggestions.drafts;
  return {
    understand: [d.understand.measles, d.understand.influenza, d.understand.dengue],
    configure: [d.configure.fetch, d.configure.population, d.configure.campaign],
    ground: [d.ground.run, d.ground.sources, d.ground.contacts],
    run: [],
    interpret: [d.interpret.hospitals, d.interpret.compare, d.interpret.report],
    report: [d.report.shorten, d.report.another, d.report.restart],
  };
}

/** model: the assistant suggested it; draft: a stage draft; intro: one of the welcome's introduction questions; option: a Try next button under a run; reference: a "Use this value" button. */
export type ChipSource = "model" | "draft" | "intro" | "option" | "reference";

/** The chips above the composer: the model's suggestions when it made any, otherwise the stage's drafts in the page's language. */
export function chipsFor(t: Catalogue, stage: Stage, suggestions: string[]): { items: string[]; source: ChipSource } {
  if (suggestions.length > 0) return { items: suggestions, source: "model" };
  return { items: draftsOf(t)[stage], source: "draft" };
}
