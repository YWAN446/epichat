import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Brand } from "@/components/Brand";
import { isResearcher } from "@/lib/config";
import { ENGLISH_NAMES, HTML_LANG, LOCALES, LOCALE_NAMES, isLocale } from "@/lib/i18n/locales";
import { reviewRows } from "@/lib/i18n/review";
import { loadParticipant, redirectFor } from "@/lib/participant.server";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ lang?: string | string[] }> };

const CELL = "border-b border-line px-3 py-2 align-top text-left font-normal break-words";

/** For the person who checks a language: every text beside its English. Saved from the browser and sent; English, plain, no scripts. */
export default async function TextsPage({ searchParams }: Props) {
  const { lang } = await searchParams;
  const participant = await loadParticipant();
  const destination = redirectFor(participant.status);
  if (destination || !participant.user) redirect(destination ?? "/sign-in");
  if (!isResearcher(participant.settings, participant.user.email)) notFound();

  const reviewLanguages = LOCALES.filter((locale) => locale !== "en");
  if (typeof lang !== "string" || !isLocale(lang) || lang === "en") {
    return (
      <main className="mx-auto flex min-h-dvh max-w-5xl flex-col px-6 py-10">
        <Brand />
        <h2 className="mt-8 text-2xl font-semibold">Interface texts for review</h2>
        <p className="mt-2 text-ink-soft">Choose a language:</p>
        <ul className="mt-2 list-disc pl-6">
          {reviewLanguages.map((locale) => (
            <li key={locale}>
              <Link className="underline" href={`/admin/texts?lang=${locale}`}>
                {ENGLISH_NAMES[locale]} ({LOCALE_NAMES[locale]})
              </Link>
            </li>
          ))}
        </ul>
      </main>
    );
  }

  const rows = reviewRows(lang);
  return (
    <main className="mx-auto flex min-h-dvh max-w-6xl flex-col px-6 py-10">
      <Brand />
      <h2 className="mt-8 text-2xl font-semibold">
        {ENGLISH_NAMES[lang]} ({LOCALE_NAMES[lang]}): interface texts
      </h2>
      <p className="mt-2 text-ink-soft">
        {rows.length} texts. Where a text has values in it, it is shown with examples (for instance an address or a number), and a piece in square brackets stands for a link or a word placed in the sentence.
      </p>
      <table className="mt-6 w-full table-fixed border-collapse text-sm">
        <thead>
          <tr className="border-b border-line">
            <th scope="col" className={`${CELL} w-1/5 font-medium`}>Key</th>
            <th scope="col" className={`${CELL} w-2/5 font-medium`}>English</th>
            <th scope="col" lang={HTML_LANG[lang]} className={`${CELL} w-2/5 font-medium`}>{LOCALE_NAMES[lang]}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <td className={`${CELL} font-mono text-xs`}>{row.key}</td>
              <td className={CELL}>{row.english}</td>
              <td lang={HTML_LANG[lang]} className={CELL}>{row.text}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
