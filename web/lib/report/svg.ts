/** A figure as a standalone SVG: axes, ticks, one path per line, a legend. Pure, so the server draws it for the HTML report. */
import { bandPath, compact, linePath, niceTicks } from "@/lib/client/chart";
import type { ReportBlock } from "./document";
import { escapeHtml } from "./escape";

type Figure = Extract<ReportBlock, { kind: "figure" }>;

/** One colour per run, in order; the app's accent first. */
export const FIGURE_COLORS = ["#8c3b2a", "#2b5f8a", "#3b7d4f", "#b8860b", "#6a4c93", "#c0392b", "#16a085", "#7f8c8d", "#d35400", "#2c3e50", "#8e44ad", "#27ae60"];

const INK = "#2d2622";
const FAINT = "#6b625a";
const GRID = "#ddd6cc";

type Diagram = Extract<ReportBlock, { kind: "diagram" }>;

/** A diagram of boxes and arrows as a standalone SVG, at its own size (the model's states and transitions). */
export function diagramSvg(diagram: Diagram): string {
  const n = (v: number) => Number(v.toFixed(1));
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(diagram.width)} ${n(diagram.height)}" width="${n(diagram.width)}" height="${n(diagram.height)}" role="img" aria-label="${escapeHtml(diagram.caption)}" font-family="system-ui, sans-serif">`,
    `<defs><marker id="${escapeHtml(diagram.id)}-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="${FAINT}"/></marker></defs>`,
  ];
  for (const arrow of diagram.arrows) {
    const d = arrow.via ? `M${n(arrow.from[0])} ${n(arrow.from[1])} Q${n(arrow.via[0])} ${n(arrow.via[1])} ${n(arrow.to[0])} ${n(arrow.to[1])}` : `M${n(arrow.from[0])} ${n(arrow.from[1])} L${n(arrow.to[0])} ${n(arrow.to[1])}`;
    parts.push(`<path d="${d}" fill="none" stroke="${FAINT}" stroke-width="1.2"${arrow.dashed ? ' stroke-dasharray="5 3"' : ""} marker-end="url(#${escapeHtml(diagram.id)}-arrow)"/>`);
  }
  for (const node of diagram.nodes) {
    parts.push(`<rect x="${n(node.x - node.w / 2)}" y="${n(node.y - node.h / 2)}" width="${n(node.w)}" height="${n(node.h)}" rx="8" fill="#ffffff" stroke="${FAINT}"/>`);
    parts.push(`<text x="${n(node.x)}" y="${n(node.y + 4)}" text-anchor="middle" font-size="11.5" fill="${INK}">${escapeHtml(node.label)}</text>`);
  }
  for (const arrow of diagram.arrows) {
    parts.push(`<text x="${n(arrow.at[0])}" y="${n(arrow.at[1])}" text-anchor="${arrow.anchor}" font-size="10" fill="${FAINT}" stroke="#faf7f2" stroke-width="3" paint-order="stroke">${escapeHtml(arrow.label)}</text>`);
  }
  parts.push("</svg>");
  return parts.join("");
}

export function figureSvg(figure: Figure, width = 720, height = 320): string {
  const margin = { top: 16, right: 16, bottom: 44, left: 60 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;
  const xMax = Math.max(0, ...figure.lines.flatMap((line) => line.x));
  const yMax = Math.max(0, figure.level?.value ?? 0, ...figure.lines.flatMap((line) => [...line.y, ...(line.band?.upper ?? [])]));
  const yTicks = niceTicks(yMax, 4);
  const yTop = yTicks.at(-1) ?? 1;
  const xTicks = niceTicks(xMax, 6).filter((tick) => xMax === 0 || tick <= xMax);
  const color = (i: number) => FIGURE_COLORS[i % FIGURE_COLORS.length];
  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${escapeHtml(figure.caption)}" font-family="system-ui, sans-serif" font-size="12">`,
  );
  parts.push(`<g transform="translate(${margin.left},${margin.top})">`);
  // the measures in place, behind everything else
  for (const span of figure.spans ?? []) {
    const from = xMax > 0 ? (Math.min(span.start, xMax) / xMax) * plotW : 0;
    const to = xMax > 0 ? (Math.min(span.end, xMax) / xMax) * plotW : 0;
    parts.push(`<rect x="${from.toFixed(1)}" y="0" width="${Math.max(1.5, to - from).toFixed(1)}" height="${plotH}" fill="${INK}" fill-opacity="0.07"/>`);
  }
  for (const tick of yTicks) {
    const y = plotH - (yTop > 0 ? (tick / yTop) * plotH : 0);
    parts.push(`<line x1="0" x2="${plotW}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${GRID}" stroke-width="1"/>`);
    parts.push(`<text x="-8" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="${FAINT}">${yTop < 20 ? tick : compact(tick)}</text>`);
  }
  for (const tick of xTicks) {
    const x = xMax > 0 ? (tick / xMax) * plotW : 0;
    parts.push(`<text x="${x.toFixed(1)}" y="${plotH + 18}" text-anchor="middle" fill="${FAINT}">${compact(tick)}</text>`);
  }
  parts.push(`<line x1="0" x2="${plotW}" y1="${plotH}" y2="${plotH}" stroke="${FAINT}"/>`);
  parts.push(`<line x1="0" x2="0" y1="0" y2="${plotH}" stroke="${FAINT}"/>`);
  // replicate bands first, so every line stays on top of every band (live test 2026-11-21)
  figure.lines.forEach((line, i) => {
    if (!line.band || line.x.length === 0) return;
    parts.push(`<path d="${bandPath(line.x, line.band.lower, line.band.upper, plotW, plotH, xMax, yTop)}" fill="${color(i)}" fill-opacity="0.18" stroke="none"/>`);
  });
  figure.lines.forEach((line, i) => {
    const points = line.x.map((x, j) => ({ x, y: line.y[j] ?? 0 }));
    if (points.length === 0) return;
    parts.push(`<path d="${linePath(points, plotW, plotH, xMax, yTop)}" fill="none" stroke="${color(i)}" stroke-width="2"/>`);
  });
  if (figure.level) {
    const y = plotH - (yTop > 0 ? (figure.level.value / yTop) * plotH : 0);
    parts.push(`<line x1="0" x2="${plotW}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${FAINT}" stroke-dasharray="6 4"/>`);
    parts.push(`<text x="${plotW - 4}" y="${(y - 5).toFixed(1)}" text-anchor="end" fill="${FAINT}">${escapeHtml(figure.level.label)}</text>`);
  }
  parts.push(`<text x="${plotW / 2}" y="${plotH + 36}" text-anchor="middle" fill="${INK}">${escapeHtml(figure.xLabel)}</text>`);
  parts.push(`<text transform="rotate(-90)" x="${-plotH / 2}" y="-46" text-anchor="middle" fill="${INK}">${escapeHtml(figure.yLabel)}</text>`);
  figure.lines.forEach((line, i) => {
    const x = 8 + (i % 3) * (plotW / 3);
    const y = 14 + Math.floor(i / 3) * 16;
    parts.push(`<rect x="${x}" y="${y - 9}" width="12" height="3" fill="${color(i)}"/>`);
    parts.push(`<text x="${x + 16}" y="${y}" fill="${INK}">${escapeHtml(line.label)}</text>`);
  });
  parts.push("</g></svg>");
  return parts.join("");
}
