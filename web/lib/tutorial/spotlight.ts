/** Where the tutorial's dimming and its card go, given where the target is. Pure geometry; the component measures. */
import type { Target } from "./steps";

export type Rect = { top: number; left: number; width: number; height: number };
type Size = { width: number; height: number };

/** Room left clear around the target. */
export const HOLE_PAD = 6;
export const CARD_WIDTH = 320;
/** Between the hole and the card: room for the arrow. */
export const CARD_GAP = 32;
export const ARROW_SIZE = 24;
/** The Dashboard column's width in the tutorial, unless the participant has it wider or drags it. */
export const TUTORIAL_DASHBOARD_WIDTH = 480;
/** Kept between the card and the viewport's edge when it has to be pushed back on screen. */
const EDGE = 8;
/** How long a missing target is waited for before the card offers Next. */
export const TARGET_WAIT_MS = 2000;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** The lit area: the padded target, clipped to the viewport; null for a target off the screen. */
export function holeRect(target: Rect, viewport: Size): Rect | null {
  const { width: W, height: H } = viewport;
  const x0 = clamp(target.left - HOLE_PAD, 0, W);
  const x1 = clamp(target.left + target.width + HOLE_PAD, 0, W);
  const y0 = clamp(target.top - HOLE_PAD, 0, H);
  const y1 = clamp(target.top + target.height + HOLE_PAD, 0, H);
  return x1 <= x0 || y1 <= y0 ? null : { top: y0, left: x0, width: x1 - x0, height: y1 - y0 };
}

/** A target cut down to what shows inside its scrolling column; a target scrolled right out of it is left as it is. */
export function clipTo(target: Rect, column: Rect): Rect {
  const top = Math.max(target.top, column.top);
  const left = Math.max(target.left, column.left);
  const bottom = Math.min(target.top + target.height, column.top + column.height);
  const right = Math.min(target.left + target.width, column.left + column.width);
  return bottom <= top || right <= left ? target : { top, left, width: right - left, height: bottom - top };
}

/** The part of a scrolling column that a footer stuck to its bottom does not cover. */
export function withoutFooter(column: Rect, footerHeight: number): Rect {
  return { ...column, height: Math.max(0, column.height - footerHeight) };
}

/** The four dim panels around a target: the viewport, minus the lit area. A target off the screen leaves no hole. */
export function dimPanels(target: Rect, viewport: Size): Rect[] {
  const { width: W, height: H } = viewport;
  const hole = holeRect(target, viewport) ?? { top: H, left: 0, width: 0, height: 0 };
  const x0 = hole.left;
  const x1 = hole.left + hole.width;
  const y0 = hole.top;
  const y1 = hole.top + hole.height;
  return [
    { top: 0, left: 0, width: W, height: y0 },
    { top: y1, left: 0, width: W, height: H - y1 },
    { top: y0, left: 0, width: x0, height: y1 - y0 },
    { top: y0, left: x1, width: W - x1, height: y1 - y0 },
  ];
}

/** Which side of its target the card took; "corner" when none had room. */
export type Side = "below" | "above" | "left" | "right" | "corner";

/**
 * Where the card goes: below the target when it fits, else above, else to its left, else to its right; failing all,
 * the bottom right corner. Always fully on screen. Given the column the target lives in, the card first tries the
 * left and then the right of that whole column: a card for something in the Dashboard sits over the conversation,
 * never over what is beside or under its target.
 */
export function cardPosition(target: Rect, card: Size, viewport: Size, beside?: Rect | null): { top: number; left: number; side: Side } {
  const { width: W, height: H } = viewport;
  const maxLeft = Math.max(0, W - card.width - EDGE);
  const maxTop = Math.max(0, H - card.height - EDGE);
  const left = clamp(target.left, Math.min(EDGE, maxLeft), maxLeft);
  const top = clamp(target.top, Math.min(EDGE, maxTop), maxTop);
  const bottom = target.top + target.height + HOLE_PAD;
  const right = target.left + target.width + HOLE_PAD;
  const usual = [
    { top: bottom + CARD_GAP, left, side: "below" as Side },
    { top: target.top - HOLE_PAD - CARD_GAP - card.height, left, side: "above" as Side },
    { top, left: target.left - HOLE_PAD - CARD_GAP - card.width, side: "left" as Side },
    { top, left: right + CARD_GAP, side: "right" as Side },
  ];
  const outside = beside
    ? [
        { top, left: beside.left - HOLE_PAD - CARD_GAP - card.width, side: "left" as Side },
        { top, left: beside.left + beside.width + HOLE_PAD + CARD_GAP, side: "right" as Side },
      ]
    : [];
  const candidates = [...outside, ...usual];
  const fits = (at: { top: number; left: number }) => at.top >= 0 && at.left >= 0 && at.top + card.height <= H && at.left + card.width <= W;
  return candidates.find(fits) ?? { top: maxTop, left: maxLeft, side: "corner" };
}

/**
 * Where the arrow goes, given the lit area and the side the card took: in the middle of the gap between them, level
 * with the lit area's centre, turned to point at it (0 is up). No arrow for a card in the corner.
 */
export function arrowAt(hole: Rect, side: Side, viewport: Size): { top: number; left: number; rotate: number } | null {
  if (side === "corner") return null;
  const inset = (CARD_GAP - ARROW_SIZE) / 2;
  const x = clamp(hole.left + hole.width / 2 - ARROW_SIZE / 2, 0, Math.max(0, viewport.width - ARROW_SIZE));
  const y = clamp(hole.top + hole.height / 2 - ARROW_SIZE / 2, 0, Math.max(0, viewport.height - ARROW_SIZE));
  if (side === "below") return { top: hole.top + hole.height + inset, left: x, rotate: 0 };
  if (side === "above") return { top: hole.top - inset - ARROW_SIZE, left: x, rotate: 180 };
  if (side === "left") return { top: y, left: hole.left - inset - ARROW_SIZE, rotate: 90 };
  return { top: y, left: hole.left + hole.width + inset, rotate: 270 };
}

/** The tutorial's Dashboard width: what the participant dragged it to here, else their own width when wider than the tutorial's. */
export function dashboardWidth(remembered: number, dragged: number | null): number {
  return dragged ?? Math.max(remembered, TUTORIAL_DASHBOARD_WIDTH);
}

/** How the page finds a target: the `data-tutorial` mark the components carry, or the Profile tab's and its panel's own ids. */
export function selectorFor(target: Exclude<Target, "centre">): string {
  return target === "tab-profile" || target === "panel-profile" ? `#${target}` : `[data-tutorial="${target}"]`;
}

/**
 * How far a scrolling column must move so a target that is not fully inside it sits at its middle; 0 when the target
 * is already fully in view. A target taller than the column is shown from its top. The column is scrolled itself:
 * asking the browser to scroll the target into view would also move the page.
 */
export function scrollToCentre(target: Rect, column: Rect): number {
  if (target.height > column.height) return Math.round(target.top - column.top);
  const inView = target.top >= column.top && target.top + target.height <= column.top + column.height;
  if (inView) return 0;
  return Math.round(target.top + target.height / 2 - (column.top + column.height / 2));
}
