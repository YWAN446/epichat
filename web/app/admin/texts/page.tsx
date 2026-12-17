import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Brand } from "@/components/Brand";
import { isResearcher } from "@/lib/config";
import { GLOSSARIES } from "@/lib/i18n/glossary";
import { ENGLISH_NAMES, HTML_LANG, LOCALES, LOCALE_NAMES, isLocale } from "@/lib/i18n/locales";
import { reviewRows } from "@/lib/i18n/review";
import { loadParticipant, redirectFor } from "@/lib/participant.server";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ lang?: string | string[] }> };

const CELL = "border-b border-line px-3 py-2 align-top text-left font-normal break-words";

/**
 * For the person who checks a language: the glossary, then every text beside its English and where it appears. Saved from
 * the browser and sent; English, plain, no scripts. Each cell in the language carries its `lang`, and so its fonts.
 */
export default async function TextsPage({ searchParams }: Props) {
  const { lang } = await searchParams;
  const participant = await loadParticipant();
  const destination = redirectFor(participant.status);
  if (destination || !participant.user) redirect(destination ?? "/sign-in");
  if (!isResearcher(participant.settings, participant.user.email)) notFound();

  const reviewLanguages = LOCALES.filter((locale) => locale !== "en");
  if (typeof lang !== "string" || !isLocale(lang) || lang === "en") {
    return (
      <main lang="en" className="mx-auto flex min-h-dvh max-w-5xl flex-col px-6 py-10">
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

  const terms = GLOSSARIES[lang];
  const rows = reviewRows(lang);
  return (
    <main lang="en" className="mx-auto flex min-h-dvh max-w-6xl flex-col px-6 py-10">
      <Brand />
      <h2 className="mt-8 text-2xl font-semibold">
        {ENGLISH_NAMES[lang]} ({LOCALE_NAMES[lang]}): interface texts
      </h2>
      <h3 className="mt-8 text-lg font-semibold">Glossary</h3>
      <p className="mt-1 text-ink-soft">
        {terms.length} terms, each written one way in every text. A word under &ldquo;Avoid&rdquo; is in none of the texts: a test checks it.
      </p>
      <table className="mt-4 w-full table-fixed border-collapse text-sm">
        <thead>
          <tr className="border-b border-line">
            <th scope="col" className={`${CELL} w-1/6 font-medium`}>English</th>
            <th scope="col" lang={HTML_LANG[lang]} className={`${CELL} w-1/4 font-medium`}>{LOCALE_NAMES[lang]}</th>
            <th scope="col" className={`${CELL} w-1/6 font-medium`}>Avoid</th>
            <th scope="col" className={`${CELL} w-5/12 font-medium`}>What it means here, and the source</th>
          </tr>
        </thead>
        <tbody>
          {terms.map((term, index) => (
            <tr key={index}>
              <td className={CELL}>{term.en}</td>
              <td lang={HTML_LANG[lang]} className={CELL}>{term.text}</td>
              <td lang={HTML_LANG[lang]} className={CELL}>{term.avoid?.join(", ")}</td>
              <td className={CELL}>{term.note}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3 className="mt-10 text-lg font-semibold">Texts</h3>
      <p className="mt-1 text-ink-soft">
        {rows.length} texts. Where a text has values in it, it is shown with examples (for instance an address or a number), and a piece in square brackets stands for a link or a word placed in the sentence.
      </p>
      <table className="mt-4 w-full table-fixed border-collapse text-sm">
        <thead>
          <tr className="border-b border-line">
            <th scope="col" className={`${CELL} w-1/6 font-medium`}>Key</th>
            <th scope="col" className={`${CELL} w-1/3 font-medium`}>English</th>
            <th scope="col" lang={HTML_LANG[lang]} className={`${CELL} w-1/3 font-medium`}>{LOCALE_NAMES[lang]}</th>
            <th scope="col" className={`${CELL} w-1/6 font-medium`}>Where it appears</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <td className={`${CELL} font-mono text-xs`}>{row.key}</td>
              <td className={CELL}>{row.english}</td>
              <td lang={HTML_LANG[lang]} className={CELL}>{row.text}</td>
              <td className={`${CELL} text-ink-soft`}>{row.note}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
