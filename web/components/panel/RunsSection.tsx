"use client";

import { FitChart } from "@/components/FitChart";
import { useTexts } from "@/components/i18n/TextsContext";
import { useEnglish, useStoredIn } from "@/components/i18n/useEnglish";
import { useState } from "react";
import { formatDuration } from "@/lib/client/activity";
import { bandRuns } from "@/lib/sim/headline";
import { defaultRows } from "@/lib/client/parameters";
import { runNumbersSkip, type RunArtifact } from "@/lib/client/artifacts";
import { viewsFor, type ChartView } from "@/lib/client/chart";
import { CHART_VIEWS } from "@/lib/enums";
import type { Catalogue } from "@/lib/i18n/catalogue/en";
import { entryOf } from "@/lib/records";
import type { SimParams } from "@/lib/sim/params";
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
export function bedsReference(t: Catalogue, payload: RunArtifact["payload"]): { value: number; label: string } | undefined {
  // the description is English text from lib/data/wbData360.ts and stays English in this version: this match is on it
  // the field also carries physicians or nurses per 1,000 when a country has no beds figure (lib/data/wbData360.ts): beds only
  const beds = payload.data_sources.find((source) => source.field === "treatment_capacity" && String(source.description ?? "").startsWith("hospital beds"));
  const per1000 = Number(beds?.value);
  if (!beds || !(per1000 > 0) || !(payload.population > 0)) return undefined;
  const value = Math.round((per1000 * payload.population) / 1000);
  return { value, label: t.charts.reference.beds(value) };
}

/** A run's measures in its list of parameters: each by its kind (the Scenario section's names), with its coverage when it has one. */
function interventionsLine(t: Catalogue, interventions: SimParams["interventions"]): string {
  return t.quantities.names(interventions.map((i) => {
    const name = entryOf<string>(t.parameters.interventionTypes, i.type) ?? i.type;
    return i.coverage !== null && i.coverage !== undefined ? t.charts.card.withCoverage(name, Math.round(i.coverage * 100)) : name;
  }));
}

type Props = { runs: RunArtifact[]; onChartView: (view: ChartView, turnId: string) => void; /** The tutorial: the view every run shows; a press is reported and the tutorial decides. */ view?: ChartView };

function RunEntry({ run, open: initiallyOpen, onChartView, view: forced }: { run: RunArtifact; open: boolean; onChartView: Props["onChartView"]; view?: ChartView }) {
  const texts = useTexts();
  const english = useEnglish();
  const stored = useStoredIn();
  const c = texts.charts;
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
        <span>{texts.common.run(run.index)}</span>
        <span className="text-xs text-ink-faint">{p.cold_start ? c.card.coldStart(formatDuration(texts, p.duration_ms)) : formatDuration(texts, p.duration_ms)}</span>
      </button>
      {open && (
        <div className="space-y-3 px-3 pb-3">
          <StatTiles payload={p} />
          <div role="group" aria-label={c.viewsLabel} className="flex flex-wrap gap-1">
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
                {c.views[candidate]}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-x-4 text-xs text-ink-soft">
            {view === "compartments" && (
              <label className="flex items-center gap-1">
                <input type="checkbox" checked={stacked} onChange={(event) => setStacked(event.target.checked)} />
                {c.stacked}
              </label>
            )}
            {view !== "rt" && !(view === "compartments" && stacked) && (
              <label className="flex items-center gap-1">
                <input type="checkbox" checked={log} onChange={(event) => setLog(event.target.checked)} />
                {c.logScale}
              </label>
            )}
          </div>
          <div data-tutorial="chart">
            {series === "loading" ? (
              <p className="text-ink-faint">{texts.common.loadingCurve}</p>
            ) : series ? (
              <Chart series={series} view={view} width={320} replicates={bandRuns(p.replicates)} log={log} stacked={view === "compartments" && stacked} ageGroups={p.stats.by_age?.groups} replicateTotal={p.replicates?.n} spans={interventionSpans(texts, run.effective, series.day?.at(-1) ?? 0)} reference={view === "hospital" ? bedsReference(texts, p) : undefined} />
            ) : (
              <p className="text-ink-faint">{c.unavailable}</p>
            )}
          </div>
          {rtNote(texts, p.stats.rt_missing) && <p className="text-xs text-ink-faint">{rtNote(texts, p.stats.rt_missing)}</p>}
          {view === "age" && p.stats.by_age && <ByAgeTable ages={p.stats.by_age} repeats={Boolean(p.stats.repeat_infections)} shownRun={(p.replicates?.n ?? 1) > 1} />}
          {p.stats.calibration && <FitChart calibration={p.stats.calibration} width={320} />}
          {p.stats.diagram && (
            <details>
              <summary className="cursor-pointer text-xs font-semibold tracking-wide text-ink-faint uppercase">{c.modelDiagram}</summary>
              <div className="mt-2">
                <ModelDiagram diagram={p.stats.diagram} />
              </div>
            </details>
          )}
          <details>
            <summary className="cursor-pointer text-xs font-semibold tracking-wide text-ink-faint uppercase">{texts.parameters.effective}</summary>
            <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 font-mono text-xs">
              {run.effective === null ? (
                // review of phase C: a run stored before today's bounds (a ten-year infectious period was legal once) still opens
                <div className="col-span-2 font-sans text-ink-faint">{texts.parameters.stale}</div>
              ) : (
                defaultRows(texts, run.effective).map((row) => (
                  <div key={row.id} className="contents">
                    <dt className="text-ink-faint">{row.label}</dt>
                    <dd>{row.value}</dd>
                  </div>
                ))
              )}
              {run.effective !== null && run.effective.interventions.length > 0 && (
                <div className="contents">
                  <dt className="text-ink-faint">{c.card.interventions}</dt>
                  <dd>{interventionsLine(texts, run.effective.interventions)}</dd>
                </div>
              )}
              <div className="contents">
                <dt className="text-ink-faint">{texts.parameters.runPopulation}</dt>
                <dd>{texts.parameters.populationAndScale(p.population, p.pop_scale)}</dd>
              </div>
            </dl>
          </details>
          <RunCode runId={p.run_id} />
          {p.repairs.length > 0 && (
            <details>
              <summary className="cursor-pointer text-xs font-semibold tracking-wide text-warn-ink uppercase">{c.card.repairs(p.repairs.length)}</summary>
              <ol className="mt-1 list-decimal pl-4 text-xs text-ink-soft" {...english}>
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
              <summary className="cursor-pointer text-xs font-semibold tracking-wide text-ink-faint uppercase">{c.card.dataSources(p.data_sources.length)}</summary>
              <ul className="mt-1 text-xs text-ink-soft" {...english}>
                {p.data_sources.map((source) => (
                  <li key={source.field}>
                    <span className="font-mono">{source.field}</span> = {fmtValue(source.value)} — {source.citation}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {p.warnings.length > 0 && (
            // stored with the run, in the language of the page it was made on (English before stage 3); a space between whole
            // warnings, in every language, so that none runs into the next
            <p className="text-xs text-warn-ink" {...stored(p.language)}>
              {p.warnings.join(" ")}
            </p>
          )}
        </div>
      )}
    </li>
  );
}

/** Every run of the conversation, newest first and open. */
export function RunsSection({ runs, onChartView, view }: Props) {
  const texts = useTexts();
  if (runs.length === 0) return <p className="text-ink-faint">{texts.charts.runs.empty}</p>;
  const newest = runs[runs.length - 1];
  return (
    <div className="space-y-2">
      <CompareRuns runs={runs} />
      {runNumbersSkip(runs) && <p className="text-xs text-ink-faint">{texts.charts.runs.numbersSkip}</p>}
      <ul className="space-y-2">
        {[...runs].reverse().map((run) => (
          <RunEntry key={run.turnId + run.index} run={run} open={run === newest} onChartView={onChartView} view={view} />
        ))}
      </ul>
    </div>
  );
}
