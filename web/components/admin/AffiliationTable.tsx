import type { AffiliationSummary } from "@/lib/admin/affiliations";

const HEAD = "px-2 py-1.5 text-left font-semibold text-ink-soft";
const CELL = "px-2 py-1.5";

export type AnswerLabels = { /** The count of people who answered. */ named: string; /** The answers' column. */ column: string; /** When nobody has answered. */ none: string };
const INSTITUTION: AnswerLabels = { named: "Named an institution or organization", column: "Institution or organization", none: "Nobody has named an institution or organization yet." };
export const HOME_COUNTRY: AnswerLabels = { named: "Named the country they are based in", column: "Country", none: "Nobody has named the country they are based in yet." };
export const LANGUAGE: AnswerLabels = { named: "Named a preferred language", column: "Preferred language", none: "Nobody has named a preferred language yet." };

/** The researcher page's list of the answers to one optional question (the institution, unless told otherwise), with how many people gave each. */
export function AffiliationTable({ summary, labels = INSTITUTION }: { summary: AffiliationSummary; labels?: AnswerLabels }) {
  return (
    <div>
      <dl className="mb-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
        {(
          [
            ["Saved the questionnaire", summary.saved],
            [labels.named, summary.named],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="flex gap-2">
            <dt className="text-ink-soft">{label}</dt>
            <dd className="font-mono font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      {summary.rows.length === 0 ? (
        <p className="text-sm text-ink-soft">{labels.none}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-line">
                <th scope="col" className={HEAD}>
                  {labels.column}
                </th>
                <th scope="col" className={`${HEAD} text-right`}>
                  People
                </th>
              </tr>
            </thead>
            <tbody>
              {summary.rows.map((row) => (
                <tr key={row.name} className="border-b border-line">
                  <th scope="row" className={`${CELL} text-left font-normal`}>
                    {row.name}
                  </th>
                  <td className={`${CELL} text-right font-mono`}>{row.people}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
