"use client";

import { en } from "@/lib/i18n/catalogue/en";
import { TextsContext } from "./TextsContext";

// One object for the page's life: a re-render of the layout does not re-render every reader.
const VALUE = { locale: "en" as const, texts: en };

export function EnTexts({ children }: { children: React.ReactNode }) {
  return <TextsContext value={VALUE}>{children}</TextsContext>;
}
