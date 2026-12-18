"use client";

import { useEffect, useRef, useState } from "react";
import { useTexts } from "@/components/i18n/TextsContext";
import { ARROW_SIZE, CARD_WIDTH, TARGET_WAIT_MS, arrowAt, cardPosition, clipTo, dimPanels, holeRect, scrollToCentre, selectorFor, withoutFooter, type Rect } from "@/lib/tutorial/spotlight";
import type { Target } from "@/lib/tutorial/steps";
import { StepCard, type StepCardProps } from "./StepCard";

type Props = {
  target: Target;
  card: StepCardProps;
  /** Offered on the card when the target cannot be found, so nobody is stuck. */
  onMissing: () => void;
  /** A press card points at its target with an arrow and a pulsing ring; a look card only rings what it shows. */
  mode: "press" | "look";
  /** The column the target lives in: the card goes beside that whole column when there is room. */
  beside?: Exclude<Target, "centre">;
};

type Measured = { rect: Rect | null; beside: Rect | null; missing: boolean; viewport: { width: number; height: number }; card: { width: number; height: number } };

/** Light enough that the screen behind stays readable; the ring and the card carry the emphasis. */
const DIM = "fixed z-40 bg-ink/20";
/** How often the target is measured: it moves when a section opens, a turn appears, or the window changes. */
const MEASURE_MS = 200;
const RESCROLL_MS = 1000;
/** A look card puts its target in place only while the screen settles; after that the participant scrolls freely to read it. */
const LOOK_SETTLE_MS = 800;
const START: Measured = { rect: null, beside: null, missing: false, viewport: { width: 0, height: 0 }, card: { width: CARD_WIDTH, height: 200 } };

const sameRect = (a: Rect | null, b: Rect | null) => a === b || (a !== null && b !== null && a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height);
const same = (a: Measured, b: Measured) =>
  sameRect(a.rect, b.rect) && sameRect(a.beside, b.beside) && a.missing === b.missing && a.viewport.width === b.viewport.width && a.viewport.height === b.viewport.height && a.card.width === b.card.width && a.card.height === b.card.height;

const toRect = (box: DOMRect): Rect => ({ top: box.top, left: box.left, width: box.width, height: box.height });

/** The nearest ancestor that scrolls up and down: the conversation column or the Dashboard. */
function scrollParent(element: HTMLElement): HTMLElement | null {
  for (let node = element.parentElement; node && node !== document.body; node = node.parentElement) {
    const overflow = window.getComputedStyle(node).overflowY;
    if ((overflow === "auto" || overflow === "scroll") && node.scrollHeight > node.clientHeight) return node;
  }
  return null;
}

/**
 * The tutorial's dimming: everything but the target is covered by four panels that swallow presses; the target shows
 * through the hole, ringed in the accent colour, and stays pressable. A "centre" card dims the whole screen. The
 * target is scrolled into view, and after two seconds without one the card offers Next. Mount it with a key per card,
 * so each card starts its own search. The ring's pulse and the arrow's bob are CSS, off under reduced motion.
 */
export function Spotlight({ target, card, onMissing, mode, beside }: Props) {
  const [measured, setMeasured] = useState<Measured>(START);
  const cardRef = useRef<HTMLDivElement>(null);
  const next = useTexts().tutorial.buttons.next;

  useEffect(() => {
    const started = Date.now();
    let scrolledAt = 0;
    const measure = () => {
      const viewport = { width: window.innerWidth, height: window.innerHeight };
      const cardBox = cardRef.current;
      const size = cardBox ? { width: cardBox.offsetWidth, height: cardBox.offsetHeight } : START.card;
      let rect: Rect | null = null;
      let missing = false;
      if (target !== "centre") {
        const element = document.querySelector<HTMLElement>(selectorFor(target));
        const box = element?.getBoundingClientRect();
        if (!element || !box || (box.width === 0 && box.height === 0)) missing = Date.now() - started >= TARGET_WAIT_MS;
        else {
          // A press target is brought back into view whenever it leaves it (an answer can push it away), at most once a second.
          // Only its own column is scrolled; the page itself must stay where it is.
          const column = scrollParent(element);
          rect = toRect(box);
          if (column) {
            // The conversation's footer is stuck over the column's bottom: what is under it is not in view. A target in the footer itself never needs scrolling.
            const footer = column.querySelector<HTMLElement>(":scope > footer");
            const inFooter = footer?.contains(element) ?? false;
            const whole = toRect(column.getBoundingClientRect());
            const frame = footer && !inFooter ? withoutFooter(whole, footer.offsetHeight) : whole;
            const may = mode === "press" ? Date.now() - scrolledAt > RESCROLL_MS : Date.now() - started < LOOK_SETTLE_MS;
            const delta = may && !inFooter ? scrollToCentre(rect, frame) : 0;
            if (delta !== 0) {
              scrolledAt = Date.now();
              column.scrollTop += delta;
            }
            // Only what shows inside its own column is lit, never the header or footer around it.
            rect = clipTo(rect, frame);
          }
          if (window.scrollY !== 0 || window.scrollX !== 0) window.scrollTo(0, 0);
        }
      }
      const besideBox = beside ? document.querySelector<HTMLElement>(selectorFor(beside))?.getBoundingClientRect() : undefined;
      const next: Measured = { rect, beside: besideBox && besideBox.width > 0 ? toRect(besideBox) : null, missing, viewport, card: size };
      setMeasured((old) => (same(old, next) ? old : next));
    };
    const first = window.requestAnimationFrame(measure);
    const timer = window.setInterval(measure, MEASURE_MS);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    // A new card takes the focus, so a keyboard or screen-reader user hears it.
    cardRef.current?.focus({ preventScroll: true });
    return () => {
      window.cancelAnimationFrame(first);
      window.clearInterval(timer);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [target, mode, beside]);

  const { rect, beside: column, missing, viewport, card: size } = measured;
  const whole: Rect = { top: 0, left: 0, width: viewport.width, height: viewport.height };
  const panels = rect === null ? [whole] : dimPanels(rect, viewport);
  const hole = rect === null ? null : holeRect(rect, viewport);
  const at = rect === null ? { top: Math.max(0, (viewport.height - size.height) / 2), left: Math.max(0, (viewport.width - size.width) / 2), side: "corner" as const } : cardPosition(rect, size, viewport, column);
  const arrow = hole && mode === "press" ? arrowAt(hole, at.side, viewport) : null;
  const shown: StepCardProps = missing && !card.primary ? { ...card, primary: { label: next, onPress: onMissing } } : card;

  return (
    <>
      {panels.map((panel, index) => (
        <div key={index} aria-hidden="true" className={DIM} style={{ top: panel.top, left: panel.left, width: panel.width, height: panel.height }} />
      ))}
      {hole && <div aria-hidden="true" className={`tutorial-ring pointer-events-none fixed z-40 rounded-lg border-2 border-accent${mode === "press" ? " tutorial-pulse" : ""}`} style={{ top: hole.top, left: hole.left, width: hole.width, height: hole.height }} />}
      {arrow && (
        <div aria-hidden="true" className="pointer-events-none fixed z-50 text-accent" style={{ top: arrow.top, left: arrow.left, width: ARROW_SIZE, height: ARROW_SIZE, transform: `rotate(${arrow.rotate}deg)` }}>
          <svg viewBox="0 0 24 24" width={ARROW_SIZE} height={ARROW_SIZE} className="tutorial-arrow">
            <path d="M12 2 3.5 13H9v9h6v-9h5.5Z" fill="currentColor" stroke="white" strokeWidth="1.5" strokeLinejoin="round" />
          </svg>
        </div>
      )}
      {/* Out of sight until the first measurement, so the card never flashes at the corner. */}
      <StepCard {...shown} cardRef={cardRef} style={{ top: at.top, left: at.left, visibility: viewport.width === 0 ? "hidden" : "visible" }} />
    </>
  );
}
