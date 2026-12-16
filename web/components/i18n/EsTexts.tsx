"use client";

import { es } from "@/lib/i18n/catalogue/es";
import { TextsContext } from "./TextsContext";

const VALUE = { locale: "es" as const, texts: es };

export function EsTexts({ children }: { children: React.ReactNode }) {
  return <TextsContext value={VALUE}>{children}</TextsContext>;
}
