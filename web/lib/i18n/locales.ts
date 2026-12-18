// No server imports here: client components use this too.
export const LOCALES = ["en", "es", "fr", "zh"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";

/** Each language's name in itself, for the menu. */
export const LOCALE_NAMES: Record<Locale, string> = { en: "English", es: "Español", fr: "Français", zh: "简体中文" };
/** Each language's name in English, for the assistant's language note. */
export const ENGLISH_NAMES: Record<Locale, string> = { en: "English", es: "Spanish", fr: "French", zh: "Simplified Chinese" };
export const HTML_LANG: Record<Locale, string> = { en: "en", es: "es", fr: "fr", zh: "zh-Hans" };

export const LOCALE_COOKIE = "epichat_lang";
export const LOCALE_COOKIE_MAX_AGE = 31_536_000;

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** English always, first; then the setting's known codes in LOCALES order. A researcher is offered every language. */
export function offeredLocales(setting: readonly string[], researcher: boolean): Locale[] {
  if (researcher) return [...LOCALES];
  return LOCALES.filter((locale) => locale === DEFAULT_LOCALE || setting.includes(locale));
}

/**
 * The languages the menu offers (those offered, and the page's own), or null when it does not show: one language only. The
 * menu (components/LanguageMenu.tsx) and what the assistant is told of it (lib/chat/prompt.ts) both read it here.
 */
export function menuChoices(offered: readonly Locale[], current: Locale): Locale[] | null {
  const options = LOCALES.filter((code) => offered.includes(code) || code === current);
  return options.length < 2 ? null : options;
}

// Traditional Chinese is not offered: a zh tag with the Hant script, or for Taiwan, Hong Kong or Macau without the Hans
// script, is no match for zh.
function isTraditional(subtags: string[]): boolean {
  if (subtags.includes("hans")) return false;
  return subtags.some((tag) => tag === "hant" || tag === "tw" || tag === "hk" || tag === "mo");
}

/** An entry's quality: 1 when it gives none, 0 (left out) when it is not a number from 0 to 1 as the standard writes it. */
function qualityOf(params: readonly string[]): number {
  const weight = params.find((param) => param.split("=", 1)[0].trim().toLowerCase() === "q");
  if (weight === undefined) return 1;
  const value = weight.includes("=") ? weight.slice(weight.indexOf("=") + 1).trim() : "";
  return /^(?:0(?:\.\d*)?|1(?:\.0*)?)$/.test(value) ? Number(value) : 0;
}

/** The browser's offered language of highest quality, matched on the primary subtag; of equal qualities, the first. */
export function matchAccepted(header: string | null | undefined, offered: readonly Locale[]): Locale | null {
  if (!header) return null;
  const entries: { subtags: string[]; quality: number }[] = [];
  for (const part of header.split(",")) {
    const [range, ...params] = part.split(";");
    const subtags = range.trim().toLowerCase().split("-");
    const quality = qualityOf(params);
    if (quality > 0 && subtags[0] !== "") entries.push({ subtags, quality });
  }
  // A browser set to Traditional Chinese sends a bare zh after its regional tag (zh-TW,zh;q=0.9): that zh is Traditional too.
  const traditional = entries.some(({ subtags: [primary, ...rest] }) => primary === "zh" && isTraditional(rest));
  let best: { locale: Locale; quality: number } | null = null;
  for (const { subtags, quality } of entries) {
    const [primary, ...rest] = subtags;
    if (!isLocale(primary) || !offered.includes(primary)) continue;
    if (primary === "zh" && (isTraditional(rest) || (rest.length === 0 && traditional))) continue;
    if (best === null || quality > best.quality) best = { locale: primary, quality };
  }
  return best?.locale ?? null;
}

/** The cookie when it names an offered language, else the browser's, else English. */
export function resolveLocale(input: { cookie: string | undefined; acceptLanguage: string | null; offered: readonly Locale[] }): Locale {
  const { cookie, acceptLanguage, offered } = input;
  if (isLocale(cookie) && offered.includes(cookie)) return cookie;
  return matchAccepted(acceptLanguage, offered) ?? DEFAULT_LOCALE;
}
