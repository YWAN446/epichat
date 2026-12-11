import type { CostKinds, CostSummary } from "@/lib/admin/cost";

const HEAD = "px-2 py-1.5 text-left font-semibold text-ink-soft";
const CELL = "px-2 py-1.5 font-mono";
/** The most conversations listed; the totals above the list are of all of them. */
export const CONVERSATIONS_SHOWN = 50;
/** From this share of the budget on, the page says the budget is nearly used. */
const NEARLY = 0.8;

export const usd = (value: number): string => (value > 0 && value < 0.005 ? "under $0.01" : `$${value.toFixed(2)}`);

const KINDS: [keyof CostKinds, string][] = [
  ["cacheWrite", "Writing to the prompt cache"],
  ["output", "Output"],
  ["cacheRead", "Reading from the prompt cache"],
  ["input", "Input not cached"],
  ["webSearch", "Web searches"],
  ["other", "Simulation repairs"],
];

function budgetNote(summary: CostSummary): string | null {
  if (summary.budgetUsd <= 0) return null;
  if (summary.spentUsd >= summary.budgetUsd) return "The monthly budget is used up: EpiChat is closed to everyone until the 1st, or until the budget (MONTHLY_BUDGET_USD) is raised.";
  if (summary.spentUsd >= NEARLY * summary.budgetUsd) return `${Math.round((100 * summary.spentUsd) / summary.budgetUsd)}% of the monthly budget is used. When it is used up, EpiChat closes to everyone until the 1st.`;
  return null;
}

/** The researcher page's cost of the model calls: this month against the budget, what it went to, by day and by conversation. */
export function CostTable({ summary }: { summary: CostSummary }) {
  const totals: [string, string][] = [
    ["Spent", usd(summary.spentUsd)],
    ["Budget", usd(summary.budgetUsd)],
    ["Left", usd(summary.leftUsd)],
    ["Turns", String(summary.turns)],
    ["Researcher accounts", usd(summary.researcherUsd)],
    ["Participants", usd(summary.participantUsd)],
  ];
  if (summary.previous) totals.push([`Month before (${summary.previous.month})`, `${usd(summary.previous.spentUsd)}, ${summary.previous.turns} turns`]);
  const kindsTotal = KINDS.reduce((total, [key]) => total + summary.kinds[key], 0);
  const note = budgetNote(summary);
  const shown = summary.conversations.slice(0, CONVERSATIONS_SHOWN);
  const per = summary.perConversation;
  return (
    <div>
      <dl className="mb-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
        {totals.map(([label, value]) => (
          <div key={label} className="flex gap-2">
            <dt className="text-ink-soft">{label}</dt>
            <dd className="font-mono font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      {note && (
        <p role="status" className="mb-3 text-sm font-semibold">
          {note}
        </p>
      )}

      <h4 className="mt-4 mb-1 text-sm font-semibold">What it went to</h4>
      <dl className="mb-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
        {KINDS.filter(([key]) => summary.kinds[key] > 0).map(([key, label]) => (
          <div key={key} className="flex gap-2">
            <dt className="text-ink-soft">{label}</dt>
            <dd className="font-mono">
              {usd(summary.kinds[key])} ({Math.round((100 * summary.kinds[key]) / kindsTotal)}%)
            </dd>
          </div>
        ))}
        {kindsTotal === 0 && <div className="text-ink-soft">No finished turns this month.</div>}
      </dl>

      <h4 className="mt-4 mb-1 text-sm font-semibold">By day</h4>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-line">
              {["Day", "Turns", "Accounts", "Cost"].map((label) => (
                <th key={label} scope="col" className={HEAD}>
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {summary.days.map((row) => (
              <tr key={row.day} className="border-b border-line">
                <th scope="row" className={`${CELL} text-left font-normal`}>
                  {row.day}
                </th>
                <td className={CELL}>{row.turns}</td>
                <td className={CELL}>{row.accounts}</td>
                <td className={CELL}>{usd(row.costUsd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h4 className="mt-4 mb-1 text-sm font-semibold">By conversation</h4>
      <p className="mb-2 text-sm text-ink-soft">
        {per.n === 0
          ? "No conversations this month."
          : `${per.n} this month: median ${usd(per.medianUsd)}, mean ${usd(per.meanUsd)}, highest ${usd(per.maxUsd)}.${per.n > shown.length ? ` The latest ${shown.length} are listed.` : ""}`}
      </p>
      {shown.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-line">
                {["Conversation", "Latest turn", "Account", "Turns", "Model calls", "Web searches", "Cost"].map((label) => (
                  <th key={label} scope="col" className={HEAD}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => (
                <tr key={row.id} className="border-b border-line">
                  <th scope="row" className={`${CELL} text-left font-normal`}>
                    {row.id}
                  </th>
                  <td className={CELL}>{row.day}</td>
                  <td className={CELL}>{row.researcher ? "researcher" : "participant"}</td>
                  <td className={CELL}>{row.turns}</td>
                  <td className={CELL}>{row.modelCalls}</td>
                  <td className={CELL}>{row.webSearches}</td>
                  <td className={CELL}>{usd(row.costUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
