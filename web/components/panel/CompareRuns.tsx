"use client";

import { useEffect, useState } from "react";
import { useTexts } from "@/components/i18n/TextsContext";
import type { RunArtifact } from "@/lib/client/artifacts";
import { compact, linePath, niceTicks, thinPoints, yScale, type Series } from "@/lib/client/chart";
import { MAX_COMPARED, avertedTotals, type Averted, baselineOf, compareDays, compareLines, compareSpans, compareViews, rtNotes, type CompareView, type ComparedRun } from "@/lib/client/compare";
import { loadSeries } from "@/lib/client/series";
import type { Catalogue } from "@/lib/i18n/catalogue/en";
import { isUnfinished } from "@/lib/sim/headline";

const PAD = { top: 12, right: 12, bottom: 28, left: 52 };
const WIDTH = 320;
const HEIGHT = 220;

/** A run against the baseline at the end: the infections averted or the infections more, with the share of the baseline's when it had any. */
function averted(c: Catalogue["charts"]["compare"], row: Averted): string {
  const infections = Math.round(Math.abs(row.averted));
  const share = row.share === null ? null : Math.abs(row.share * 100).toFixed(1);
  if (row.averted >= 0) return share === null ? c.averted(row.index, row.baseline, infections) : c.avertedShare(row.index, row.baseline, infections, share);
  return share === null ? c.more(row.index, row.baseline, infections) : c.moreShare(row.index, row.baseline, infections, share);
}

/** Every run's series: its payload's own, or fetched once for a replayed run (null: not available). */
function useSeriesOf(runs: RunArtifact[]): Map<number, Series | null> {
  const [loaded, setLoaded] = useState<Map<number, Series | null>>(new Map());
  const wanted = runs.filter((run) => !run.payload.series && run.payload.run_id).map((run) => `${run.index}:${run.payload.run_id}`).join(",");
  useEffect(() => {
    let active = true;
    for (const entry of wanted ? wanted.split(",") : []) {
      const [index, id] = entry.split(":");
      void loadSeries(id).then((series) => {
        if (active) setLoaded((before) => new Map(before).set(Number(index), series));
      });
    }
    return () => {
      active = false;
    };
  }, [wanted]);
  const out = new Map(loaded);
  for (const run of runs) if (run.payload.series) out.set(run.index, run.payload.series);
  return out;
}

/** The runs on one chart (the latest ones to start with), their measures shaded, and each against the baseline. */
export function CompareRuns({ runs, initialView = "infected" }: { runs: RunArtifact[]; /** The view it opens on. */ initialView?: CompareView }) {
  const texts = useTexts();
  const c = texts.charts.compare;
  const [picked, setPicked] = useState<number[] | null>(null);
  const [view, setView] = useState<CompareView>(initialView);
  const [log, setLog] = useState(false);
  const series = useSeriesOf(runs);
  if (runs.length < 2) return null;
  const chosen = picked ?? runs.slice(-4).map((run) => run.index);
  const compared: ComparedRun[] = runs.flatMap((run) => {
    const own = series.get(run.index);
    return chosen.includes(run.index) && own && Array.isArray(own.day) && own.day.length > 0 ? [{
      index: run.index, series: own, params: run.effective, population: run.payload.population, repeats: Boolean(run.payload.stats.repeat_infections),
      whole: !isUnfinished(run.payload.diagnostics) && !(run.payload.stats.replicate_summary && run.payload.stats.replicate_summary.died_out === run.payload.stats.replicate_summary.n),
      rtMissing: run.payload.stats.rt_missing,
    }] : [];
  });
  const views = compareViews(compared);
  const shown = views.includes(view) ? view : "infected";
  const lines = compareLines(texts, shown, compared);
  const spans = compareSpans(texts, compared);
  const baseline = baselineOf(compared);
  const totals = avertedTotals(compared);
  const byChance = runs.some((run) => totals.some((row) => row.index === run.index || row.baseline === run.index) && (typeof run.payload.replicates === "object" ? run.payload.replicates.n : (run.payload.replicates ?? 1)) > 1);
  const plotW = WIDTH - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const xMax = Math.max(1, compareDays(compared, shown)); // the longest run drawn: a line that stops early is seen to stop
  const notes = shown === "rt" ? rtNotes(texts, compared) : [];
  const all = lines.flatMap((line) => line.values);
  const floor = Math.min(0, ...all);                      // the averted view can go below zero
  const scale = yScale(Math.max(1e-9, ...all) - floor, log && shown !== "rt" && shown !== "averted");
  const x = (day: number) => (day / xMax) * plotW;
  const y = (value: number) => plotH - (scale.at(value - floor) / scale.top) * plotH;
  const toggle = (index: number) => setPicked(chosen.includes(index) ? chosen.filter((i) => i !== index) : [...chosen, index].slice(-MAX_COMPARED));
  return (
    <section aria-label={c.title} className="rounded-lg border border-line p-3">
      <h3 className="text-xs font-semibold tracking-wide text-ink-faint uppercase">{c.title}</h3>
      <div role="group" aria-label={c.runsLabel} className="mt-2 flex flex-wrap gap-1">
        {runs.map((run) => (
          <button key={run.index} type="button" aria-pressed={chosen.includes(run.index)} onClick={() => toggle(run.index)} className="rounded-full border border-line px-2.5 py-0.5 text-xs aria-pressed:border-accent aria-pressed:bg-accent-wash">
            {texts.common.run(run.index)}
          </button>
        ))}
      </div>
      <div role="group" aria-label={c.viewsLabel} className="mt-2 flex flex-wrap gap-1">
        {views.map((candidate) => (
          <button key={candidate} type="button" aria-pressed={shown === candidate} onClick={() => setView(candidate)} className="rounded-full border border-line px-2.5 py-0.5 text-xs aria-pressed:border-accent aria-pressed:bg-accent-wash">
            {texts.charts.compareViews[candidate]}
          </button>
        ))}
        {shown !== "rt" && shown !== "averted" && (
          <label className="ml-auto flex items-center gap-1 text-xs text-ink-soft">
            <input type="checkbox" checked={log} onChange={(event) => setLog(event.target.checked)} />
            {texts.charts.logScale}
          </label>
        )}
      </div>
      {lines.length === 0 ? (
        <p className="mt-2 text-sm text-ink-faint">{compared.length === 0 ? c.pick : shown === "rt" ? c.noRt : c.nothing}</p>
      ) : (
        <figure className="mt-2">
          <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="w-full" role="img" aria-label={c.figure(texts.charts.compareViews[shown], texts.quantities.names(lines.map((line) => line.label)))}>
            <g transform={`translate(${PAD.left} ${PAD.top})`}>
              {spans.map((span, i) => (
                <rect key={`${span.label}${i}`} data-span={span.label} x={x(Math.min(span.start, xMax))} width={Math.max(1.5, x(Math.min(span.end, xMax)) - x(Math.min(span.start, xMax)))} y={0} height={plotH} fill="var(--color-ink)" fillOpacity={0.07} />
              ))}
              {scale.ticks.map((tick) => (
                <g key={tick}>
                  <line x1={0} x2={plotW} y1={y(tick + floor)} y2={y(tick + floor)} stroke="var(--color-line)" />
                  <text x={-8} y={y(tick + floor) + 4} textAnchor="end" fontSize={11} fill="var(--color-ink-faint)">
                    {shown === "rt" ? tick : compact(tick + floor)}
                  </text>
                </g>
              ))}
              {niceTicks(xMax, 5).filter((tick) => tick <= xMax).map((tick) => (
                <text key={tick} x={x(tick)} y={plotH + 18} textAnchor="middle" fontSize={11} fill="var(--color-ink-faint)">
                  {tick}
                </text>
              ))}
              {shown === "rt" && <line x1={0} x2={plotW} y1={y(1)} y2={y(1)} stroke="var(--color-ink-soft)" strokeDasharray="6 4" />}
              {floor < 0 && <line x1={0} x2={plotW} y1={y(0)} y2={y(0)} stroke="var(--color-ink-soft)" />}
              {lines.map((line) => (
                <path key={line.index} data-run={line.index} d={linePath(thinPoints(line.days, line.values.map((v) => scale.at(v - floor)), 400), plotW, plotH, xMax, scale.top)} fill="none" stroke={line.color} strokeWidth={1.8} strokeLinejoin="round" />
              ))}
            </g>
          </svg>
          <figcaption className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-soft">
            {lines.map((line) => (
              <span key={line.index}>
                <span aria-hidden="true" className="mr-1 inline-block h-2 w-2 rounded-full align-middle" style={{ background: line.color }} />
                {line.label}
              </span>
            ))}
            {shown === "rt" && <span>{c.rtLevel}</span>}
            {spans.length > 0 && <span>{texts.charts.shaded(spans.map((span) => span.label))}</span>}
            <span>{texts.common.days}</span>
          </figcaption>
        </figure>
      )}
      {notes.length > 0 && (
        <ul className="mt-2 text-xs text-ink-soft">
          {notes.map((note) => (
            <li key={note.index}>{note.text}</li>
          ))}
        </ul>
      )}
      {totals.length > 0 && baseline && (
        <ul className="mt-2 text-xs text-ink-soft">
          {totals.map((row) => (
            <li key={row.index}>{averted(c, row)}</li>
          ))}
          {byChance && <li>{c.byChance}</li>}
        </ul>
      )}
    </section>
  );
}
