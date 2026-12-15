import type { AffiliationSummary } from "@/lib/admin/affiliations";

const HEAD = "px-2 py-1.5 text-left font-semibold text-ink-soft";
const CELL = "px-2 py-1.5";

/** The researcher page's list of the institutions and organizations people named, with how many named each. */
export function AffiliationTable({ summary }: { summary: AffiliationSummary }) {
  return (
    <div>
      <dl className="mb-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
        {(
          [
            ["Answered the questionnaire", summary.asked],
            ["Named one", summary.named],
            ["Left it empty", summary.asked - summary.named],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="flex gap-2">
            <dt className="text-ink-soft">{label}</dt>
            <dd className="font-mono font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      {summary.rows.length === 0 ? (
        <p className="text-sm text-ink-soft">Nobody has named an institution or organization yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-line">
                <th scope="col" className={HEAD}>
                  Institution or organization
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
