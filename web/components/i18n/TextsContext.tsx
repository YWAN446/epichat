"use client";

import { createContext, useContext } from "react";
import { en, type Catalogue } from "@/lib/i18n/catalogue/en";
import type { Locale } from "@/lib/i18n/locales";

// English by default, so a component rendered outside a provider (a test, a page not yet wrapped) still reads its texts.
export const TextsContext = createContext<{ locale: Locale; texts: Catalogue }>({ locale: "en", texts: en });

export function useTexts(): Catalogue {
  return useContext(TextsContext).texts;
}

export function useLocale(): Locale {
  return useContext(TextsContext).locale;
}
