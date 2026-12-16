"use client";

import { zh } from "@/lib/i18n/catalogue/zh";
import { TextsContext } from "./TextsContext";

const VALUE = { locale: "zh" as const, texts: zh };

export function ZhTexts({ children }: { children: React.ReactNode }) {
  return <TextsContext value={VALUE}>{children}</TextsContext>;
}
