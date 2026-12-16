import { cache } from "react";
import { cookies, headers } from "next/headers";
import { isResearcher, loadSettings } from "../config";
import { createClient } from "../supabase/server";
import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale, offeredLocales, resolveLocale, type Locale } from "./locales";

/**
 * The decision, apart from the request: a cookie for a language the setting does not offer is accepted only from a
 * researcher, and the person is looked up only in that case. A lookup that fails counts as "not a researcher".
 */
export async function decideLocale(input: {
  cookie: string | undefined;
  acceptLanguage: string | null;
  offeredSetting: readonly string[];
  isResearcher: () => Promise<boolean>;
}): Promise<Locale> {
  const { cookie, acceptLanguage, offeredSetting } = input;
  let offered = offeredLocales(offeredSetting, false);
  if (isLocale(cookie) && !offered.includes(cookie)) {
    const researcher = await input.isResearcher().catch(() => false);
    if (researcher) offered = offeredLocales(offeredSetting, true);
  }
  return resolveLocale({ cookie, acceptLanguage, offered });
}

/** The interface language of this request. Reads no profile; never throws. Works with nobody signed in. */
export const requestLocale = cache(async (): Promise<Locale> => {
  try {
    const settings = loadSettings();
    const [cookieStore, headerList] = await Promise.all([cookies(), headers()]);
    return await decideLocale({
      cookie: cookieStore.get(LOCALE_COOKIE)?.value,
      acceptLanguage: headerList.get("accept-language"),
      offeredSetting: settings.offeredLanguages,
      isResearcher: async () => {
        const supabase = await createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        return isResearcher(settings, user?.email);
      },
    });
  } catch {
    return DEFAULT_LOCALE;
  }
});
