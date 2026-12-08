import { bandPath, compact, linePath, niceTicks } from "@/lib/client/chart";
import { calibrationNotes, calibrationText, periodWord, type CalibrationResult } from "@/lib/sim/calibration";

const PAD = { top: 12, right: 12, bottom: 28, left: 52 };

/** A calibration's counts (dots) against the fitted model (line, with the 95% range of the fitted curve), each at the middle of its period; under it, what was fitted and what to keep in mind. */
export function FitChart({ calibration: c, height = 200, width = 640 }: { calibration: CalibrationResult; height?: number; width?: number }) {
  const plotW = width - PAD.left - PAD.right;
  const plotH = height - PAD.top - PAD.bottom;
  const mid = c.days.map((day) => day + c.period_days / 2);
  const xMax = (c.days.at(-1) ?? 0) + c.period_days || 1;
  const band = c.expected_low && c.expected_high ? { low: c.expected_low, high: c.expected_high } : null;
  const yTicks = niceTicks(Math.max(1, ...c.observed, ...c.expected, ...(band ? band.high : [])), 4);
  const yTop = yTicks[yTicks.length - 1];
  const xTicks = niceTicks(xMax, 5).filter((tick) => tick <= xMax);
  const x = (day: number) => (day / xMax) * plotW;
  const y = (value: number) => plotH - (value / yTop) * plotH;
  const per = periodWord(c.period_days, false);
  return (
    <figure className="mt-3">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label={`Reported cases per ${per} and the fitted model`}>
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
          <path d={linePath(mid.map((day, i) => ({ x: day, y: c.expected[i] ?? 0 })), plotW, plotH, xMax, yTop)} fill="none" stroke="var(--color-accent)" strokeWidth={1.8} strokeLinejoin="round" />
          {mid.map((day, i) => (
            <circle key={day} cx={x(day)} cy={y(c.observed[i] ?? 0)} r={2.6} fill="var(--color-ink)" />
          ))}
        </g>
      </svg>
      <figcaption className="mt-1 text-xs text-ink-soft">
        <span className="flex flex-wrap gap-x-4 gap-y-1">
          <span>
            <span aria-hidden="true" className="mr-1 inline-block h-2 w-2 rounded-full bg-ink align-middle" />
            Reported cases per {per}
          </span>
          <span>
            <span aria-hidden="true" className="mr-1 inline-block h-2 w-2 rounded-full bg-accent align-middle" />
            Fitted model
          </span>
          {band && (
            <span>
              <span aria-hidden="true" className="mr-1 inline-block h-2 w-3 bg-accent align-middle opacity-30" />
              95% range of the fitted curve (single counts scatter more widely)
            </span>
          )}
          <span>Days</span>
        </span>
        <span className="mt-1 block text-ink">{calibrationText(c)}.</span>
        {calibrationNotes(c).map((note) => (
          <span key={note} className="mt-1 block">
            {note}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
