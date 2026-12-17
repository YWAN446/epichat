import { useTexts } from "@/components/i18n/TextsContext";
import { useEnglish } from "@/components/i18n/useEnglish";
import { populationRow, scenarioRows } from "@/lib/client/format";
import type { ConfigPayload, DiseasePayload, PopulationView } from "@/lib/tools/types";

type Props = { config: ConfigPayload | null; disease: DiseasePayload | null; /** Round-1 spec 1: the population counts are scaled to. */ population?: PopulationView | null };

/** The disease's display name when the lookup matches the configuration; the key in sentence case otherwise. */
function diseaseName(key: string | null, disease: DiseasePayload | null): string {
  if (!key) return "—";
  if (disease && disease.canonical_name === key) return disease.display_name;
  return key.charAt(0).toUpperCase() + key.slice(1);
}

/** What is being modelled, in words, and the configuration's warnings. The literature lives in Data, the values in Parameters. */
export function ScenarioSection({ config, disease, population }: Props) {
  const texts = useTexts();
  const english = useEnglish();
  if (!config) return <p className="text-ink-faint">{texts.parameters.scenarioEmpty}</p>;
  const rows = scenarioRows(texts, config.config, diseaseName(config.config.disease, disease));
  if (population) rows.splice(rows.findIndex((row) => row.id === "country") + 1, 0, populationRow(texts, population));
  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        {rows.map((row) => (
          <div key={row.id} className="contents">
            <dt className="text-ink-faint">{row.label}</dt>
            <dd className="font-medium">{row.value}</dd>
          </div>
        ))}
      </dl>
      {config.warnings.length > 0 && (
        // stored with the configuration, in English
        <ul {...english} className="rounded-r-lg border-l-[3px] border-warn bg-warn-wash px-3 py-2 text-warn-ink">
          {config.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
