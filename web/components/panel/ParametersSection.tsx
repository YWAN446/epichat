import { Fragment } from "react";
import { useTexts } from "@/components/i18n/TextsContext";
import { useEnglish } from "@/components/i18n/useEnglish";
import { ShowAll } from "@/components/panel/ShowAll";
import { parameterGroups, type ParameterGrid, type ParameterRow } from "@/lib/client/parameters";
import type { SimParams } from "@/lib/sim/params";

type Props = {
  params: SimParams | null;
  /** Where each value came from, by registry path (follow-up spec 8.4); null for a payload stored before the sources. */
  sources?: Record<string, string> | null;
  /** The chosen references behind the reference tags, by registry path (follow-up spec 9.4). */
  references?: Record<string, string> | null;
  /** A configuration exists. Without parameters it was stored before the payloads carried them, which is said rather than denied. */
  configured: boolean;
};

const HEADING = "mb-1 text-xs font-semibold tracking-wide text-ink-faint uppercase";
const LIST = "grid grid-cols-[auto_1fr] gap-x-3 gap-y-1";
const TAG = "ml-1.5 rounded bg-paper-2 px-1.5 py-px text-[0.6875rem] font-normal text-ink-soft";

function Grid({ grid }: { grid: ParameterGrid }) {
  return (
    <table className="text-xs">
      <thead>
        <tr>
          {grid.columns.map((column) => (
            <th key={column.id} scope="col" className="pr-3 text-left font-normal text-ink-faint">
              {column.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {grid.rows.map(([head, ...cells]) => (
          <tr key={head.id}>
            <th scope="row" className="pr-3 text-left font-normal text-ink-faint">
              {head.label}
            </th>
            {cells.map((cell, index) => (
              <td key={index} className="pr-3 font-mono">
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Rows({ rows }: { rows: ParameterRow[] }) {
  const texts = useTexts();
  const english = useEnglish();
  return (
    <dl className={LIST}>
      {rows.map((row) => (
        <Fragment key={row.id}>
          <div className="contents">
            <dt className="text-ink-faint">{row.label}</dt>
            <dd className="font-medium">
              {row.value}
              {row.sources.map((tag) => (
                <span key={tag} className={TAG}>
                  <span className="sr-only">{texts.parameters.sourceOfTag}</span>
                  {texts.parameters.sourceTags[tag]}
                </span>
              ))}
              {/* the chosen reference's title, as the database stores it: English, as it was published */}
              {row.note && (
                <span {...english} className="block text-xs font-normal text-ink-faint">
                  {row.note}
                </span>
              )}
            </dd>
          </div>
          {row.grid && (
            <div className="col-span-2 overflow-x-auto pb-1">
              <Grid grid={row.grid} />
            </div>
          )}
        </Fragment>
      ))}
    </dl>
  );
}

/**
 * The scenario's current parameters in words with units, generated from the registry (follow-up spec 8): what the next run uses,
 * or what the latest run used. Five groups; each shows its core parameters and the values that are not the default, and keeps
 * every other parameter of the scenario's model and network behind "Show all", a control that stays under the list and reads
 * "Show fewer" once the rest are shown. A value's tags say where it came from.
 */
export function ParametersSection({ params, sources, references, configured }: Props) {
  const texts = useTexts();
  if (!params) return <p className="text-ink-faint">{configured ? texts.parameters.notRecorded : texts.parameters.empty}</p>;
  const groups = parameterGroups(texts, params, sources, references);
  return (
    <div className="space-y-3">
      <p className="text-xs text-ink-faint">{sources ? texts.parameters.introWithTags : texts.parameters.intro}</p>
      {groups.map((group) => {
        const shown = group.rows.filter((row) => row.shown);
        const hidden = group.rows.filter((row) => !row.shown);
        return (
          <section key={group.id}>
            <h4 className={HEADING}>{group.title}</h4>
            {group.lines ? (
              group.lines.length === 0 ? (
                <p className="text-ink-faint">{texts.parameters.noInterventions}</p>
              ) : (
                <ul className="list-disc pl-4">
                  {group.lines.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              )
            ) : (
              <>
                <Rows rows={shown} />
                {hidden.length > 0 && (
                  <ShowAll label={texts.parameters.showAll(group.rows.length)} about={group.about}>
                    <Rows rows={hidden} />
                  </ShowAll>
                )}
              </>
            )}
          </section>
        );
      })}
    </div>
  );
}
