import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Newsreader } from "next/font/google";
import { Texts } from "@/components/i18n/Texts";
import { HTML_LANG } from "@/lib/i18n/locales";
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

// A catalogue holds functions, which cannot be passed to the browser as a prop, so the layout passes only the
// language's code and Texts picks that language's provider.
export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const locale = await requestLocale();
  return (
    <html lang={HTML_LANG[locale]} className={`${newsreader.variable} ${jetbrains.variable}`}>
      <body className="bg-paper font-serif text-ink antialiased">
        <Texts locale={locale}>{children}</Texts>
      </body>
    </html>
  );
}
