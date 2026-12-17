import { useTexts } from "@/components/i18n/TextsContext";
import { useEnglish } from "@/components/i18n/useEnglish";
import { bandPath, compact, linePath, niceTicks } from "@/lib/client/chart";
import { calibrationNotes, calibrationText, fittedSeries, periodWord, type CalibrationResult, type FittedSeries } from "@/lib/sim/calibration";

const PAD = { top: 12, right: 12, bottom: 28, left: 52 };

/** One fitted series: its counts (dots) against the model (line, with the 95% range of the fitted curve), each at the middle of its period. */
function Panel({ c, series: s, height, width }: { c: CalibrationResult; series: FittedSeries; height: number; width: number }) {
  const texts = useTexts();
  const plotW = width - PAD.left - PAD.right;
  const plotH = height - PAD.top - PAD.bottom;
  const mid = c.days.map((day) => day + c.period_days / 2);
  const xMax = (c.days.at(-1) ?? 0) + c.period_days || 1;
  const band = s.low && s.high ? { low: s.low, high: s.high } : null;
  const yTicks = niceTicks(Math.max(1, ...s.observed, ...s.expected, ...(band ? band.high : [])), 4);
  const yTop = yTicks[yTicks.length - 1];
  const xTicks = niceTicks(xMax, 5).filter((tick) => tick <= xMax);
  const x = (day: number) => (day / xMax) * plotW;
  const y = (value: number) => plotH - (value / yTop) * plotH;
  const per = periodWord(texts, c.period_days, false);
  const words = texts.results.fit;
  return (
    <div data-fit={s.name}>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label={words.figure(s.label, per)}>
        <g transform={`translate(${PAD.left} ${PAD.top})`}>
          {yTicks.map((tick) => (
            <g key={tick}>
              <line x1={0} x2={plotW} y1={y(tick)} y2={y(tick)} stroke="var(--color-line)" />
              <text x={-8} y={y(tick) + 4} textAnchor="end" fontSize={11} fill="var(--color-ink-faint)">
                {compact(tick)}
              </text>
            </g>
          ))}
          {xTicks.map((tick) => (
            <text key={tick} x={x(tick)} y={plotH + 18} textAnchor="middle" fontSize={11} fill="var(--color-ink-faint)">
              {tick}
            </text>
          ))}
          {band && <path data-band="fit" d={bandPath(mid, band.low, band.high, plotW, plotH, xMax, yTop)} fill="var(--color-accent)" fillOpacity={0.15} stroke="none" />}
          <path d={linePath(mid.map((day, i) => ({ x: day, y: s.expected[i] ?? 0 })), plotW, plotH, xMax, yTop)} fill="none" stroke="var(--color-accent)" strokeWidth={1.8} strokeLinejoin="round" />
          {mid.map((day, i) => (
            <circle key={day} cx={x(day)} cy={y(s.observed[i] ?? 0)} r={2.6} fill="var(--color-ink)" />
          ))}
        </g>
      </svg>
      <span className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-soft">
        <span>
          <span aria-hidden="true" className="mr-1 inline-block h-2 w-2 rounded-full bg-ink align-middle" />
          {words.perPeriod(s.label, per)}
        </span>
        <span>
          <span aria-hidden="true" className="mr-1 inline-block h-2 w-2 rounded-full bg-accent align-middle" />
          {words.model}
        </span>
        {band && (
          <span>
            <span aria-hidden="true" className="mr-1 inline-block h-2 w-3 bg-accent align-middle opacity-30" />
            {words.band}
          </span>
        )}
        <span>{texts.common.days}</span>
      </span>
    </div>
  );
}

/** A calibration's counts against the fitted model, one chart per series fitted (cases, deaths); under them, what was fitted and what to keep in mind. */
export function FitChart({ calibration: c, height = 200, width = 640 }: { calibration: CalibrationResult; height?: number; width?: number }) {
  const texts = useTexts();
  const english = useEnglish();
  return (
    <figure className="mt-3 space-y-2">
      {fittedSeries(texts, c).map((series) => (
        <Panel key={series.name} c={c} series={series} height={height} width={width} />
      ))}
      <figcaption className="text-xs text-ink-soft">
        <span className="block text-ink">{texts.results.fit.sentence(calibrationText(texts, c))}</span>
        {/* the fit's notes stay English until stage 3 takes them */}
        {calibrationNotes(c).map((note) => (
          <span key={note} className="mt-1 block" {...english}>
            {note}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
