// The words each language writes for EpiChat's terms and the parts of its screen. Server side only: the readers' page
// (app/admin/texts) shows them, and tests/i18n/glossary.test.ts holds every text of a language's catalogue to them.
import type { Locale } from "../locales";
import { es } from "./es";
import { fr } from "./fr";
import { zh } from "./zh";

/**
 * A term in English and as the language writes it, everywhere. `avoid`: near-synonyms a translator could slip into, each
 * checked as text inside every entry (case aside), so each is a word that cannot rightly occur elsewhere. `note`: what the
 * term means here where the English is ambiguous, and the source of the word.
 */
export type Term = { en: string; text: string; avoid?: string[]; note?: string };

export const GLOSSARIES: Record<Exclude<Locale, "en">, Term[]> = { es, fr, zh };
