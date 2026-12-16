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

// Traditional Chinese is not offered: a zh tag for Taiwan, Hong Kong, Macau or the Hant script is no match for zh.
function isTraditional(subtags: string[]): boolean {
  return subtags.some((tag) => tag === "hant" || tag === "tw" || tag === "hk" || tag === "mo");
}

/** The first of the browser's languages (by quality value) that is offered, matched on the primary subtag. */
export function matchAccepted(header: string | null | undefined, offered: readonly Locale[]): Locale | null {
  if (!header) return null;
  const entries = header
    .split(",")
    .map((part, index) => {
      const [range, ...params] = part.trim().split(";");
      const q = params.map((p) => /^\s*q\s*=\s*([\d.]+)\s*$/i.exec(p)?.[1]).find((v) => v !== undefined);
      const quality = q === undefined ? 1 : Number(q);
      return { subtags: range.trim().toLowerCase().split("-"), quality: Number.isFinite(quality) ? quality : 0, index };
    })
    .filter((entry) => entry.quality > 0 && entry.subtags[0] !== "")
    .sort((a, b) => b.quality - a.quality || a.index - b.index);
  for (const { subtags } of entries) {
    const [primary, ...rest] = subtags;
    if (!isLocale(primary) || !offered.includes(primary)) continue;
    if (primary === "zh" && isTraditional(rest)) continue;
    return primary;
  }
  return null;
}

/** The cookie when it names an offered language, else the browser's, else English. */
export function resolveLocale(input: { cookie: string | undefined; acceptLanguage: string | null; offered: readonly Locale[] }): Locale {
  const { cookie, acceptLanguage, offered } = input;
  if (isLocale(cookie) && offered.includes(cookie)) return cookie;
  return matchAccepted(acceptLanguage, offered) ?? DEFAULT_LOCALE;
}
