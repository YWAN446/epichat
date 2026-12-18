import { useTexts } from "@/components/i18n/TextsContext";
import { useEnglish, useStoredIn } from "@/components/i18n/useEnglish";
import { countryName, describeField, nationalNote, sourceLabel } from "@/lib/client/format";
import type { ChosenSource, DataPayload, DiseasePayload, PopulationView } from "@/lib/tools/types";
import { LiteratureTable } from "./LiteratureTable";

type Props = {
  data: DataPayload[];
  /** The latest disease lookup: its literature table heads the section. */
  disease: DiseasePayload | null;
  onReferencesOpen?: (parameter: string) => void;
  /** False on the public share page, where the references route is out of reach. */
  references?: boolean;
  /** Follow-up spec 9.2: sends the message that applies one literature estimate; absent on the share page. */
  onUseReference?: (message: string) => void;
  /** A reply is streaming. */
  busy?: boolean;
  /** Round-1 spec 1: for an area, the section says what stays national. */
  population?: PopulationView | null;
  countryIso3?: string | null;
  /** Disease scope: the literature references the participant chose and the web sources they confirmed. */
  chosen?: ChosenSource[];
};

/** A citation with its address as a link: "Title (2021). https://…". */
function Citation({ text }: { text: string }) {
  const match = /^(.*?)\s*(https?:\/\/\S+)$/.exec(text);
  if (!match) return <>{text}</>;
  return (
    <>
      {match[1]}{" "}
      <a href={match[2]} target="_blank" rel="noreferrer" className="underline underline-offset-2">
        {match[2]}
      </a>
    </>
  );
}

/**
 * The literature behind the disease, then every data fetch applied to the current scenario, each field in words with its unit.
 * A citation is stored in English and stays so; a tool's warnings and its note (describeField's `stored`) are shown in the
 * language they were stored in: the page's of the conversation then, English before stage 3 of the languages. Whole warnings
 * are separated by a space in every language, so that none runs into the next.
 */
export function DataSection({ data, disease, onReferencesOpen, references, onUseReference, busy, population, countryIso3, chosen = [] }: Props) {
  const texts = useTexts();
  const english = useEnglish();
  const stored = useStoredIn();
  const note = population && countryIso3 ? nationalNote(texts, population, countryIso3) : null;
  return (
    <div className="space-y-4">
      {note && <p className="rounded-r-lg border-l-[3px] border-accent bg-accent-wash px-3 py-2 text-ink-soft">{note}</p>}
      {disease && <LiteratureTable disease={disease} onReferencesOpen={onReferencesOpen} references={references} onUseReference={onUseReference} busy={busy} />}
      {chosen.length > 0 && (
        <div>
          <p className="font-medium">{texts.data.chosen}</p>
          <ul className="mt-1 space-y-1.5 text-xs">
            {chosen.map((source) => {
              const field = describeField(texts, source.field, source.value);
              return (
                <li key={source.field}>
                  <span className="text-ink-faint">{field.label}</span> <span className="font-mono">{field.value}</span>
                  <p {...english} className="text-ink-soft">
                    <Citation text={source.citation} />
                  </p>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {data.length === 0 ? (
        <p className="text-ink-faint">{chosen.length > 0 ? texts.data.nothingFetched : texts.data.empty}</p>
      ) : (
        <ul className="space-y-3">
          {data.map((entry, index) => (
            <li key={index}>
              <p className="font-medium">
                {sourceLabel(texts, entry.source)} <span className="font-normal text-ink-faint">· {countryName(texts, entry.iso3)}</span>
              </p>
              <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
                {Object.entries(entry.applied).map(([key, value]) => {
                  const field = describeField(texts, key, value);
                  return (
                    <div key={key} className="contents">
                      <dt className="text-ink-faint">{field.label}</dt>
                      <dd {...(field.stored ? stored(entry.language) : {})} className="font-mono">
                        {field.value}
                      </dd>
                    </div>
                  );
                })}
              </dl>
              {entry.warnings && entry.warnings.length > 0 && <p {...stored(entry.language)} className="mt-1 text-xs text-warn-ink">{entry.warnings.join(" ")}</p>}
              {entry.citations.length > 0 && (
                <ul {...english} className="mt-1 text-xs text-ink-soft">
                  {entry.citations.map((citation) => (
                    <li key={citation}>
                      {/^https?:\/\//.test(citation) ? (
                        <a href={citation} target="_blank" rel="noreferrer" className="underline underline-offset-2">
                          {citation}
                        </a>
                      ) : (
                        citation
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
