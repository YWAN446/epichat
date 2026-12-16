import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Newsreader } from "next/font/google";
import type { ComponentType } from "react";
import { EnTexts } from "@/components/i18n/EnTexts";
import { EsTexts } from "@/components/i18n/EsTexts";
import { FrTexts } from "@/components/i18n/FrTexts";
import { ZhTexts } from "@/components/i18n/ZhTexts";
import { HTML_LANG, type Locale } from "@/lib/i18n/locales";
import { requestLocale } from "@/lib/i18n/server";
import "./globals.css";

const newsreader = Newsreader({
  subsets: ["latin"],
  variable: "--font-newsreader",
  display: "swap",
});
const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains",
  display: "swap",
});

export const metadata: Metadata = {
  title: "EpiChat",
  description: "A conversational AI agent for epidemiological simulation.",
  icons: { icon: "/favicon.ico", apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = { themeColor: "#f8f5ee" };

// A catalogue holds functions, which cannot be passed to the browser as a prop, so each language has its own provider
// that imports its texts there; the server renders the one for this request.
const TEXTS: Record<Locale, ComponentType<{ children: React.ReactNode }>> = { en: EnTexts, es: EsTexts, fr: FrTexts, zh: ZhTexts };

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const locale = await requestLocale();
  const Texts = TEXTS[locale];
  return (
    <html lang={HTML_LANG[locale]} className={`${newsreader.variable} ${jetbrains.variable}`}>
      <body className="bg-paper font-serif text-ink antialiased">
        <Texts>{children}</Texts>
      </body>
    </html>
  );
}
