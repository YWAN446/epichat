import type { Locale } from "../locales";
import { en, type Catalogue } from "./en";
import { es } from "./es";
import { fr } from "./fr";
import { zh } from "./zh";

export type { Catalogue };

// Server code and tests. A client component reads its texts with useTexts() from components/i18n/TextsContext.
const CATALOGUES: Record<Locale, Catalogue> = { en, es, fr, zh };

export function catalogueFor(locale: Locale): Catalogue {
  return CATALOGUES[locale];
}

/** Texts a translation may leave exactly as in English: names, not sentences. */
export const SHARED: readonly string[] = ["EpiChat", "Google", "Starsim", "R₀", "Rt", "SEIR", "English", "Español", "Français", "简体中文", "Markdown", "HTML", "Word", "PDF", "Poisson", "COVID-19"];
