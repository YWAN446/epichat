"use client";

import { FitChart } from "@/components/FitChart";
import { useTexts } from "@/components/i18n/TextsContext";
import { useState } from "react";
import { formatDuration } from "@/lib/client/activity";
import { bandRuns } from "@/lib/sim/headline";
import { defaultRows } from "@/lib/client/parameters";
import { runNumbersSkip, type RunArtifact } from "@/lib/client/artifacts";
import { VIEW_LABELS, viewsFor, type ChartView } from "@/lib/client/chart";
import { CHART_VIEWS } from "@/lib/enums";
import { fmtValue } from "@/lib/sim/pyformat";
import { ByAgeTable } from "../ByAgeTable";
import { Chart } from "../Chart";
import { ModelDiagram } from "../ModelDiagram";
import { CompareRuns } from "./CompareRuns";
import { rtNote } from "@/lib/client/compare";
import { interventionSpans } from "@/lib/client/spans";
import { StatTiles, useRunSeries } from "../RunSummary";
import { RunCode } from "../RunCode";


/** All hospital beds of the place (World Bank, per 1,000 people) for the run's population: a level to read the people in hospital against. */
export function bedsReference(payload: RunArtifact["payload"]): { value: number; label: string } | undefined {
  // the description is English text from lib/data/wbData360.ts and stays English in this version: this match is on it
  // the field also carries physicians or nurses per 1,000 when a country has no beds figure (lib/data/wbData360.ts): beds only
  const beds = payload.data_sources.find((source) => source.field === "treatment_capacity" && String(source.description ?? "").startsWith("hospital beds"));
  const per1000 = Number(beds?.value);
  if (!beds || !(per1000 > 0) || !(payload.population > 0)) return undefined;
  const value = Math.round((per1000 * payload.population) / 1000);
  return { value, label: `All hospital beds (${fmtValue(value)}, for every cause)` };
}

type Props = { runs: RunArtifact[]; onChartView: (view: ChartView, turnId: string) => void; /** The tutorial: the view every run shows; a press is reported and the tutorial decides. */ view?: ChartView };

function RunEntry({ run, open: initiallyOpen, onChartView, view: forced }: { run: RunArtifact; open: boolean; onChartView: Props["onChartView"]; view?: ChartView }) {
  const texts = useTexts();
  const [open, setOpen] = useState(initiallyOpen);
  const [own, setView] = useState<ChartView>("infected");
  const [log, setLog] = useState(false);
  const [stacked, setStacked] = useState(false);
  const view = forced ?? own;
  const series = useRunSeries(run.payload);
  const p = run.payload;
  return (
    <li className="rounded-lg border border-line">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center justify-between px-3 py-2 text-left font-medium hover:bg-paper-2">
        <span>Run {run.index}</span>
        <span className="text-xs text-ink-faint">
          {formatDuration(texts, p.duration_ms)}
          {p.cold_start ? ", cold start" : ""}
        </span>
      </button>
      {open && (
        <div className="space-y-3 px-3 pb-3">
          <StatTiles payload={p} />
          <div role="group" aria-label="Chart view" className="flex flex-wrap gap-1">
            {viewsFor(series === "loading" ? null : series, CHART_VIEWS).map((candidate) => (
              <button
                key={candidate}
                type="button"
                data-tutorial={`view-${candidate}`}
                aria-pressed={view === candidate}
                onClick={() => {
                  setView(candidate);
                  onChartView(candidate, run.turnId);
                }}
                className="rounded-full border border-line px-2.5 py-0.5 text-xs aria-pressed:border-accent aria-pressed:bg-accent-wash"
              >
                {VIEW_LABELS[candidate]}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-x-4 text-xs text-ink-soft">
            {view === "compartments" && (
              <label className="flex items-center gap-1">
                <input type="checkbox" checked={stacked} onChange={(event) => setStacked(event.target.checked)} />
                Stacked
              </label>
            )}
            {view !== "rt" && !(view === "compartments" && stacked) && (
              <label className="flex items-center gap-1">
                <input type="checkbox" checked={log} onChange={(event) => setLog(event.target.checked)} />
                Log scale
              </label>
            )}
          </div>
          <div data-tutorial="chart">
            {series === "loading" ? (
              <p className="text-ink-faint">Loading the curve…</p>
            ) : series ? (
              <Chart series={series} view={view} width={320} replicates={bandRuns(p.replicates)} log={log} stacked={view === "compartments" && stacked} ageGroups={p.stats.by_age?.groups} replicateTotal={p.replicates?.n} spans={interventionSpans(texts, run.effective, series.day?.at(-1) ?? 0)} reference={view === "hospital" ? bedsReference(p) : undefined} />
            ) : (
              <p className="text-ink-faint">Series unavailable.</p>
            )}
          </div>
          {rtNote(p.stats.rt_missing) && <p className="text-xs text-ink-faint">{rtNote(p.stats.rt_missing)}</p>}
          {view === "age" && p.stats.by_age && <ByAgeTable ages={p.stats.by_age} repeats={Boolean(p.stats.repeat_infections)} shownRun={(p.replicates?.n ?? 1) > 1} />}
          {p.stats.calibration && <FitChart calibration={p.stats.calibration} width={320} />}
          {p.stats.diagram && (
            <details>
              <summary className="cursor-pointer text-xs font-semibold tracking-wide text-ink-faint uppercase">Model diagram</summary>
              <div className="mt-2">
                <ModelDiagram diagram={p.stats.diagram} />
              </div>
            </details>
          )}
          <details>
            <summary className="cursor-pointer text-xs font-semibold tracking-wide text-ink-faint uppercase">Effective parameters</summary>
            <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 font-mono text-xs">
              {run.effective === null ? (
                // review of phase C: a run stored before today's bounds (a ten-year infectious period was legal once) still opens
                <div className="col-span-2 font-sans text-ink-faint">{"This run's parameters were stored in a form that can no longer be listed."}</div>
              ) : (
                defaultRows(run.effective).map(([key, value]) => (
                  <div key={key} className="contents">
                    <dt className="text-ink-faint">{key}</dt>
                    <dd>{value}</dd>
                  </div>
                ))
              )}
              {run.effective !== null && run.effective.interventions.length > 0 && (
                <div className="contents">
                  <dt className="text-ink-faint">interventions</dt>
                  <dd>{run.effective.interventions.map((i) => `${i.type}${i.coverage !== null && i.coverage !== undefined ? ` ${Math.round(i.coverage * 100)}%` : ""}`).join(", ")}</dd>
                </div>
              )}
              <div className="contents">
                <dt className="text-ink-faint">population</dt>
                <dd>
                  {fmtValue(p.population)} (scale {fmtValue(p.pop_scale)})
                </dd>
              </div>
            </dl>
          </details>
          <RunCode runId={p.run_id} />
          {p.repairs.length > 0 && (
            <details>
              <summary className="cursor-pointer text-xs font-semibold tracking-wide text-warn-ink uppercase">Repairs ({p.repairs.length})</summary>
              <ol className="mt-1 list-decimal pl-4 text-xs text-ink-soft">
                {p.repairs.map((repair) => (
                  <li key={repair.attempt}>
                    {repair.error}
                    {repair.changes && repair.changes.length > 0 && <span> → {repair.changes.map((change) => `${change.field}: ${fmtValue(change.from)} → ${fmtValue(change.to)}`).join("; ")}</span>}
                  </li>
                ))}
              </ol>
            </details>
          )}
          {p.data_sources.length > 0 && (
            <details>
              <summary className="cursor-pointer text-xs font-semibold tracking-wide text-ink-faint uppercase">Data sources ({p.data_sources.length})</summary>
              <ul className="mt-1 text-xs text-ink-soft">
                {p.data_sources.map((source) => (
                  <li key={source.field}>
                    <span className="font-mono">{source.field}</span> = {fmtValue(source.value)} — {source.citation}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {p.warnings.length > 0 && <p className="text-xs text-warn-ink">{p.warnings.join(" ")}</p>}
        </div>
      )}
    </li>
  );
}

export const RUN_NUMBERS_SKIP = "Runs are numbered in the order they were made. A number missing here belongs to a reply that was not kept.";

/** Every run of the conversation, newest first and open. */
export function RunsSection({ runs, onChartView, view }: Props) {
  if (runs.length === 0) return <p className="text-ink-faint">Each simulation you run appears here with its key numbers and chart.</p>;
  const newest = runs[runs.length - 1];
  return (
    <div className="space-y-2">
      <CompareRuns runs={runs} />
      {runNumbersSkip(runs) && <p className="text-xs text-ink-faint">{RUN_NUMBERS_SKIP}</p>}
      <ul className="space-y-2">
        {[...runs].reverse().map((run) => (
          <RunEntry key={run.turnId + run.index} run={run} open={run === newest} onChartView={onChartView} view={view} />
        ))}
      </ul>
    </div>
  );
}
