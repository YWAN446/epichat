/** The draft messages offered when the model made no suggestion (workspace spec, section 6); they stay English for now. The stage strip's words are the catalogue's (chat.stages). */
import type { Stage } from "@/lib/enums";

export const DRAFTS: Record<Stage, string[]> = {
  understand: ["Model a measles outbreak in Kenya", "Simulate influenza in Brazil with 60% vaccine coverage", "What is the R0 of dengue?"],
  configure: ["Yes, fetch the data", "Use a population of 2 million", "Add a vaccination campaign at 80% coverage"],
  ground: ["Run it", "Which data sources were used?", "Lower the contact rate by 20%"],
  run: [],
  interpret: ["What does the peak mean for hospitals?", "Compare with 90% vaccine coverage", "Create a report"],
  report: ["Shorten the summary", "Run another scenario to compare", "Start a new scenario"],
};

/** model: the assistant suggested it; draft: a stage draft; intro: one of the welcome's introduction questions; option: a Try next button under a run; reference: a "Use this value" button. */
export type ChipSource = "model" | "draft" | "intro" | "option" | "reference";

/** The chips above the composer: the model's suggestions when it made any, otherwise the stage's drafts. */
export function chipsFor(stage: Stage, suggestions: string[]): { items: string[]; source: ChipSource } {
  if (suggestions.length > 0) return { items: suggestions, source: "model" };
  return { items: DRAFTS[stage], source: "draft" };
}
