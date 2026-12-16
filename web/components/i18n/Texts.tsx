"use client";

import dynamic from "next/dynamic";
import type { ComponentType, ReactNode } from "react";
import type { Locale } from "@/lib/i18n/locales";
import { EnTexts } from "./EnTexts";

// Each other language's texts are their own chunk, loaded only by a page in that language. next/dynamic splits only
// from a client component, hence this one. English is in every page anyway (the context's default), so it is direct.
// No `loading` and no `ssr: false`: either would add a fallback, and the page would show without its texts first.
const PROVIDERS: Record<Locale, ComponentType<{ children: ReactNode }>> = {
  en: EnTexts,
  es: dynamic(() => import("./EsTexts").then((m) => m.EsTexts)),
  fr: dynamic(() => import("./FrTexts").then((m) => m.FrTexts)),
  zh: dynamic(() => import("./ZhTexts").then((m) => m.ZhTexts)),
};

export function Texts({ locale, children }: { locale: Locale; children: ReactNode }) {
  const Provider = PROVIDERS[locale];
  return <Provider>{children}</Provider>;
}
