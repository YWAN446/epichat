"use client";

import { FitChart } from "@/components/FitChart";
import { useTexts } from "@/components/i18n/TextsContext";
import { placed } from "@/components/i18n/placed";
import { useEnglish } from "@/components/i18n/useEnglish";
import { useEffect, useState } from "react";
import { runViews, type Series } from "@/lib/client/chart";
import { CHART_VIEWS } from "@/lib/enums";
import { initialSeriesState, loadSeries } from "@/lib/client/series";
import type { TryNextOption } from "@/lib/client/tryNext";
import { bandRuns, headline, isUnfinished, replicateNote, runScale } from "@/lib/sim/headline";
import type { RunPayload } from "@/lib/tools/types";
import { Chart } from "./Chart";
import { interventionSpans } from "@/lib/client/spans";
import { coerceParams } from "@/lib/sim/params";
import { RunCode } from "./RunCode";

/** The run's series: the payload's own, or fetched once for a replayed run. */
export function useRunSeries(payload: RunPayload): Series | null | "loading" {
  const [state, setState] = useState<Series | null | "loading">(() => initialSeriesState(payload));
  useEffect(() => {
    if (payload.series || !payload.run_id) return;
    let active = true;
    void loadSeries(payload.run_id).then((series) => {
      if (active) setState(series);
    });
    return () => {
      active = false;
    };
  }, [payload.series, payload.run_id]);
  return state;
}

/**
 * The tiles' columns by the width they are given (a container query), for values in 16 px monospace (9.6 px a character) in
 * tiles 8 px apart with 8 px of padding, each from the narrowest width that holds the widest value with a pixel to spare.
 * Values of up to FOUR_IN_A_ROW characters sit four in a row from 29.75rem (the usual card in the chat is about 494 px, less
 * a scrollbar's 17), two below; a longer value (1,380,004,385 people) four in a row from 37rem, two from 19rem, one below.
 */
const COLUMNS = { short: "grid-cols-2 @min-[29.75rem]:grid-cols-4", long: "grid-cols-1 @min-[19rem]:grid-cols-2 @min-[37rem]:grid-cols-4" };
/** Eight digits and their commas. */
const FOUR_IN_A_ROW = 10;
/** A value's width in the monospace characters: a Chinese character is about as wide as two. */
const charactersWide = (value: string): number => [...value].reduce((width, ch) => width + (ch.codePointAt(0)! >= 0x2e80 ? 2 : 1), 0);

/** Peak day, peak infections, attack rate, deaths: of the run, or the means over its replicates with the lowest and highest. */
export function StatTiles({ payload }: { payload: RunPayload }) {
  const texts = useTexts();
  const unfinished = isUnfinished(payload.diagnostics);
  // a run with replicates shows their means and ranges; one stored before the summary was is summarised from its payload
  const scale = runScale(texts, payload.stats.solver, payload.pop_scale);
  const { replicates, note, cells } = headline(texts, payload.stats, payload.attack_rate_pct, { stats: payload.replicates?.stats, population: payload.population }, payload.pop_scale, unfinished);
  const columns = cells.some(({ value }) => charactersWide(value) > FOUR_IN_A_ROW) ? COLUMNS.long : COLUMNS.short;
  return (
    <div className="@container">
      <dl className={`grid gap-2 ${columns}`}>
        {cells.map(({ id, label, value, range }) => (
          <div key={id} className="rounded-lg bg-paper-2 p-2">
            <dt className="text-xs text-ink-faint">{label}</dt>
            <dd className="font-mono text-base font-semibold">{value}</dd>
            {range && <dd className="font-mono text-xs text-ink-faint">{range}</dd>}
          </div>
        ))}
      </dl>
      {replicates !== null ? <p className="mt-1.5 text-xs text-ink-faint">{note ?? replicateNote(texts, replicates)}</p> : note ? <p className="mt-1.5 text-xs text-ink-faint">{note}</p> : null}
      {scale && <p className="mt-1.5 text-xs text-ink-faint">{scale}</p>}
      {unfinished && <p className="mt-1.5 text-xs text-warn">{texts.results.unfinished}</p>}
    </div>
  );
}

/** Inline under the run's tool call: the tiles and the infected curve. The panel carries the rest, and a line here names it. With options (the latest run only; follow-up spec 7.4) the interventions to try are buttons that send what they read. */
export function RunSummary({ payload, options, onPick, optionTarget }: { payload: RunPayload; options?: TryNextOption[]; onPick?: (label: string) => void; /** The tutorial: the option it asks the participant to press. */ optionTarget?: string }) {
  const texts = useTexts();
  const english = useEnglish();
  const series = useRunSeries(payload);
  // manual testing, 2026-12-09: the card draws one view (and the fit); it names the others, so they are found
  // (the same card is on a shared conversation's page, which has a Runs section and no Dashboard by name)
  const more = series && series !== "loading" ? runViews(texts, series, payload.stats, CHART_VIEWS).slice(1) : [];
  return (
    <section aria-label={texts.results.label} className="my-3 rounded-xl border border-line bg-surface p-3">
      <StatTiles payload={payload} />
      <div className="mt-3">
        {series === "loading" ? (
          <p className="text-sm text-ink-faint">{texts.common.loadingCurve}</p>
        ) : series ? (
          <Chart series={series} view="infected" height={200} replicates={bandRuns(payload.replicates)} spans={interventionSpans(texts, coerceParams(payload.effective_params), series.day?.at(-1) ?? 0)} />
        ) : (
          <p className="text-sm text-ink-faint">{texts.charts.unavailable}</p>
        )}
      </div>
      {payload.stats.calibration && <FitChart calibration={payload.stats.calibration} />}
      {more.length > 0 && (
        <p className="mt-2 text-xs text-ink-faint">{placed(texts.charts.moreViews, <span className="text-ink-soft">{texts.quantities.names(more)}</span>)}</p>
      )}
      {payload.stats.solver && <p className="mt-2 text-xs text-ink-faint">{texts.parameters.ranAs(texts.parameters.solvers[payload.stats.solver])}</p>}
      <RunCode runId={payload.run_id} />
      {options && options.length > 0 && onPick && (
        <div aria-label={texts.results.tryNext} className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-ink-faint">{texts.results.tryNext}</span>
          {/* in the page's language, or the service's English where the page cannot write the option (lib/client/tryNext.ts) */}
          {options.map(({ label, english: kept }) => (
            <button
              key={label}
              type="button"
              data-tutorial={label === optionTarget ? "option" : undefined}
              {...(kept ? english : {})}
              onClick={() => onPick(label)}
              className="max-w-full rounded-2xl border border-line bg-surface px-3.5 py-1.5 text-left text-sm font-medium text-accent hover:border-accent hover:bg-accent-wash"
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
