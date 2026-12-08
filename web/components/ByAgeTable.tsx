import { byAgeRows } from "@/lib/client/byAge";
import type { ByAge } from "@/lib/sim/client";

export function ByAgeTable({ ages, repeats = false }: { ages: ByAge; repeats?: boolean }) {
  const { columns, rows } = byAgeRows(ages, repeats);
  return (
    <table data-by-age className="w-full text-xs">
      <thead>
        <tr className="text-left text-ink-faint">
          {columns.map((column, i) => (
            <th key={column} className={`py-0.5 font-normal ${i > 0 ? "text-right" : ""}`}>
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row[0]} className="border-t border-line">
            {row.map((cell, i) => (
              <td key={i} className={`py-0.5 ${i > 0 ? "text-right font-mono" : ""}`}>
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
      <caption className="mt-1 caption-bottom text-left text-ink-faint">The people at the start of the run; the infections do not count the people infected at the start.</caption>
    </table>
  );
}
