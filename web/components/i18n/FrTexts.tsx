"use client";

import { fr } from "@/lib/i18n/catalogue/fr";
import { TextsContext } from "./TextsContext";

const VALUE = { locale: "fr" as const, texts: fr };

export function FrTexts({ children }: { children: React.ReactNode }) {
  return <TextsContext value={VALUE}>{children}</TextsContext>;
}
