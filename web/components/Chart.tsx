"use client";

import { useState, type PointerEvent } from "react";
import { useTexts } from "@/components/i18n/TextsContext";
import type { Catalogue } from "@/lib/i18n/catalogue/en";
import { bandFor, bandPath, compact, isReplicateLine, linePath, nearestIndex, niceTicks, seriesFor, stackLines, thinPoints, yScale, type ChartView, type Series, type Span } from "@/lib/client/chart";

const PAD = { top: 12, right: 12, bottom: 28, left: 52 };
const MAX_POINTS = 400;
/** A reference line this many times above the curves is named in the legend, not drawn: drawing it would flatten them. */
const REFERENCE_REACH = 5;

/** The legend of the replicates drawn faint: how many, of how many in all (when not all are drawn), and whether those that died out are among them. */
function replicateLegend(words: Catalogue["charts"]["replicates"], drawn: number, total: number | undefined, diedOut: boolean): string {
  if (total === undefined) return diedOut ? words.eachWithDiedOut(drawn) : words.each(drawn);
  return diedOut ? words.eachOfWithDiedOut(drawn, total) : words.eachOf(drawn, total);
}

type Props = {
  series: Series;
  view: ChartView;
  height?: number;
  /** The viewBox width; pass the column's rendered width so text and strokes keep their size. */
  width?: number;
  /** Round-1 spec 5: how many replicate runs the band spans. */
  replicates?: number;
  /** A log axis from 1; not for stacked areas or Rt. */
  log?: boolean;
  /** The view's lines piled up as areas (the compartments: together they are the population). */
  stacked?: boolean;
  /** Measures in place, shaded behind the curves. */
  spans?: Span[];
  /** A level to read the curves against: hospital beds; Rt has its own at 1. */
  reference?: { value: number; label: string };
  /** The replicates view: how many runs there were in all (the band's count leaves out those that died out). */
  replicateTotal?: number;
  /** The by-age view: each group's label, youngest first. */
  ageGroups?: string[];
};

/** An epidemic curve as inline SVG: axes, one path per line, a legend, and a readout of the day under the pointer. */
export function Chart(props: Props) {
  const [hover, setHover] = useState<number | null>(null);
  return <ChartFigure {...props} hover={hover} onHover={setHover} />;
}

/** The chart with the day under the pointer given (null: none), so that a static render can show the readout. */
export function ChartFigure({ series, view, height = 240, width = 640, replicates, log = false, stacked = false, spans = [], reference, ageGroups, replicateTotal, hover, onHover }: Props & { hover: number | null; onHover: (index: number | null) => void }) {
  const texts = useTexts();
  const c = texts.charts;
  const drawn = seriesFor(texts, view, series, ageGroups);
  // the replicates view: every replicate's own curve drawn faint, under the run shown; the legend and the readout are of that run
  const faint = view === "replicates" ? drawn.filter(isReplicateLine) : [];
  const lines = view === "replicates" ? drawn.filter((line) => !isReplicateLine(line)) : drawn;
  const days = Array.isArray(series.day) ? series.day : [];
  if (lines.length === 0 || days.length === 0) return <p className="text-sm text-ink-faint">{c.unavailable}</p>;

  const plotW = width - PAD.left - PAD.right;
  const plotH = height - PAD.top - PAD.bottom;
  const xMax = days[days.length - 1] || 1;
  const pile = stacked && lines.length > 1 ? stackLines(lines) : null;
  const band = pile ? null : bandFor(view, series);
  const level = view === "rt" ? { value: 1, label: c.reference.rt } : reference;
  const curveMax = Math.max(...(pile ? pile.at(-1)!.upper : [...lines, ...faint].flatMap((line) => line.values)), ...(band ? band.upper : []));
  const levelDrawn = level !== undefined && level.value <= REFERENCE_REACH * Math.max(curveMax, 1e-9);
  const scale = yScale(Math.max(curveMax, levelDrawn ? level.value : 0), log && !pile && view !== "rt");
  const xTicks = niceTicks(xMax, 5).filter((tick) => tick <= xMax);
  const x = (day: number) => (day / xMax) * plotW;
  const y = (value: number) => plotH - (scale.at(value) / scale.top) * plotH;
  const placed = (values: number[]) => values.map(scale.at);
  const path = (values: number[]) => linePath(thinPoints(days, placed(values), MAX_POINTS), plotW, plotH, xMax, scale.top);
  const paths = lines.map((line) => ({ ...line, d: path(line.values) }));
  const bandD = band ? bandPath(days, placed(band.lower), placed(band.upper), plotW, plotH, xMax, scale.top) : null;

  function onMove(event: PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const px = ((event.clientX - box.left) / box.width) * width - PAD.left;
    const day = Math.round(Math.max(0, Math.min(1, px / plotW)) * xMax);
    onHover(nearestIndex(days, day));
  }

  return (
    <figure>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full touch-pan-y"
        role="img"
        aria-label={texts.quantities.names(lines.map((line) => line.label))}
        onPointerMove={onMove}
        onPointerLeave={() => onHover(null)}
      >
        <g transform={`translate(${PAD.left} ${PAD.top})`}>
          {spans.map((span, i) => (
            <rect key={`${span.label}${i}`} data-span={span.label} x={x(Math.min(span.start, xMax))} width={Math.max(1.5, x(Math.min(span.end, xMax)) - x(Math.min(span.start, xMax)))} y={0} height={plotH} fill="var(--color-ink)" fillOpacity={0.07} />
          ))}
          {scale.ticks.map((tick) => (
            <g key={tick}>
              <line x1={0} x2={plotW} y1={y(tick)} y2={y(tick)} stroke="var(--color-line)" />
              <text x={-8} y={y(tick) + 4} textAnchor="end" fontSize={11} fill="var(--color-ink-faint)">
                {view === "rt" ? tick : compact(tick)}
              </text>
            </g>
          ))}
          {xTicks.map((tick) => (
            <text key={tick} x={x(tick)} y={plotH + 18} textAnchor="middle" fontSize={11} fill="var(--color-ink-faint)">
              {tick}
            </text>
          ))}
          {faint.map((line) => (
            <path key={line.key} data-replicate={line.key} d={path(line.values)} fill="none" stroke="var(--color-ink-soft)" strokeOpacity={0.45} strokeWidth={0.8} strokeLinejoin="round" />
          ))}
          {bandD && <path data-band={lines[0].key} d={bandD} fill={lines[0].color} fillOpacity={0.15} stroke="none" />}
          {pile
            ? pile.map((area) => <path key={area.key} data-area={area.key} d={bandPath(days, area.lower, area.upper, plotW, plotH, xMax, scale.top)} fill={area.color} fillOpacity={0.55} stroke={area.color} strokeWidth={0.6} />)
            : paths.map((line) => <path key={line.key} d={line.d} fill="none" stroke={line.color} strokeWidth={1.8} strokeLinejoin="round" />)}
          {level && levelDrawn && <line data-reference={level.label} x1={0} x2={plotW} y1={y(level.value)} y2={y(level.value)} stroke="var(--color-ink-soft)" strokeDasharray="6 4" />}
          {hover !== null && <line x1={x(days[hover])} x2={x(days[hover])} y1={0} y2={plotH} stroke="var(--color-ink-faint)" strokeDasharray="3 3" />}
        </g>
      </svg>
      <figcaption className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-soft">
        {lines.map((line) => (
          <span key={line.key}>
            <span aria-hidden="true" className="mr-1 inline-block h-2 w-2 rounded-full align-middle" style={{ background: line.color }} />
            {hover === null ? line.label : c.readout(line.label, view === "rt" ? (line.values[hover] ?? 0).toFixed(2) : compact(line.values[hover] ?? 0))}
          </span>
        ))}
        {faint.length > 0 && (
          <span>
            <span aria-hidden="true" className="mr-1 inline-block w-3 border-t border-ink-soft align-middle opacity-60" />
            {replicateLegend(c.replicates, faint.length, replicateTotal && replicateTotal > faint.length ? replicateTotal : undefined, Boolean(replicateTotal && replicates && replicateTotal > replicates))}
          </span>
        )}
        {band && (
          <span>
            <span aria-hidden="true" className="mr-1 inline-block h-2 w-3 align-middle opacity-30" style={{ background: lines[0].color }} />
            {band.kind === "fit" ? c.band.fit : replicates === undefined ? c.band.allReplicates : c.band.replicates(replicates)}
          </span>
        )}
        {level && (
          <span>
            <span aria-hidden="true" className="mr-1 inline-block w-3 border-t border-dashed border-ink-soft align-middle" />
            {levelDrawn ? level.label : c.reference.aboveTheChart(level.label)}
          </span>
        )}
        {spans.length > 0 && (
          <span>
            <span aria-hidden="true" className="mr-1 inline-block h-2 w-3 bg-ink align-middle opacity-10" />
            {c.shaded(spans.map((span) => span.label))}
          </span>
        )}
        <span>{hover === null ? texts.common.days : c.day(days[hover])}</span>
      </figcaption>
    </figure>
  );
}
