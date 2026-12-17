import type { Locale } from "./locales";

// The platform's plural rules: English has one and other; Spanish and French also many (a million: "de jours"), and
// French counts 0 and 1.5 as one; Chinese has other only.
const RULES: Record<Locale, Intl.PluralRules> = {
  en: new Intl.PluralRules("en"),
  es: new Intl.PluralRules("es"),
  fr: new Intl.PluralRules("fr"),
  zh: new Intl.PluralRules("zh-Hans"),
};

/** The form of a counted noun for `n` in the language. A class without a form of its own takes `other`. */
export function plural(locale: Locale, n: number, forms: { one?: string; many?: string; other: string }): string {
  const form: Intl.LDMLPluralRule = RULES[locale].select(n);
  return (form === "one" || form === "many" ? forms[form] : undefined) ?? forms.other;
}
