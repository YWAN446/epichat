import { Brand } from "@/components/Brand";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { requestLocale } from "@/lib/i18n/server";

/** An unknown, malformed, or revoked share link, in the reader's language. */
export default async function SharedUnavailable() {
  const t = catalogueFor(await requestLocale()).share.page;
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-paper px-4 text-center">
      <Brand />
      <p className="text-ink-soft">{t.unavailable}</p>
    </div>
  );
}
