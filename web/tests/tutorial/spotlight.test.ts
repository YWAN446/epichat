import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { StepCard } from "@/components/tutorial/StepCard";
import { ARROW_SIZE, CARD_GAP, CARD_WIDTH, HOLE_PAD, TARGET_WAIT_MS, arrowAt, cardPosition, clipTo, dashboardWidth, dimPanels, holeRect, scrollToCentre, selectorFor, withoutFooter } from "@/lib/tutorial/spotlight";

const VIEW = { width: 1280, height: 720 };
const inside = (rect: { top: number; left: number; width: number; height: number }, view = VIEW) => rect.left >= 0 && rect.top >= 0 && rect.left + rect.width <= view.width && rect.top + rect.height <= view.height;

describe("the spotlight's geometry", () => {
  it("dims everything but the padded target", () => {
    const panels = dimPanels({ top: 100, left: 900, width: 200, height: 40 }, VIEW);
    expect(panels).toHaveLength(4);
    const area = panels.reduce((sum, p) => sum + p.width * p.height, 0);
    expect(area).toBe(1280 * 720 - (200 + 2 * HOLE_PAD) * (40 + 2 * HOLE_PAD));
    for (const p of panels) expect(p.width >= 0 && p.height >= 0 && inside(p)).toBe(true);
  });

  it("clips the hole at the viewport's edge, and dims the whole screen for a target that is off it", () => {
    for (const p of dimPanels({ top: -4, left: 1270, width: 40, height: 40 }, VIEW)) expect(p.width >= 0 && p.height >= 0 && inside(p)).toBe(true);
    const off = dimPanels({ top: 2000, left: 100, width: 40, height: 40 }, VIEW);
    expect(off.reduce((sum, p) => sum + p.width * p.height, 0)).toBe(1280 * 720);
  });

  it("keeps the card on screen: below the target, else above, else beside", () => {
    const card = { width: CARD_WIDTH, height: 180 };
    expect(cardPosition({ top: 100, left: 400, width: 200, height: 40 }, card, VIEW).top).toBe(100 + 40 + HOLE_PAD + CARD_GAP);
    expect(cardPosition({ top: 660, left: 400, width: 200, height: 40 }, card, VIEW).top).toBe(660 - HOLE_PAD - CARD_GAP - 180);
    const tall = cardPosition({ top: 60, left: 900, width: 380, height: 640 }, card, VIEW); // a whole Dashboard section: the card goes beside it
    expect(tall.left + CARD_WIDTH).toBeLessThanOrEqual(900 - HOLE_PAD);
    for (const target of [{ top: 0, left: 0, width: 1280, height: 720 }, { top: 300, left: 1270, width: 10, height: 10 }, { top: 700, left: -50, width: 30, height: 30 }, { top: 2000, left: 100, width: 40, height: 40 }]) {
      expect(inside({ ...cardPosition(target, card, VIEW), ...card })).toBe(true);
    }
    const phone = { width: 360, height: 640 };
    expect(inside({ ...cardPosition({ top: 100, left: 100, width: 50, height: 30 }, card, phone), ...card }, phone)).toBe(true);
  });

  it("does not cover its own target when there is room", () => {
    const card = { width: CARD_WIDTH, height: 180 };
    const target = { top: 300, left: 500, width: 200, height: 40 };
    const at = cardPosition(target, card, VIEW);
    const overlaps = at.left < target.left + target.width && at.left + card.width > target.left && at.top < target.top + target.height && at.top + card.height > target.top;
    expect(overlaps).toBe(false);
  });

  it("brings a hidden target to the middle of its own scrolling column, and never scrolls the page (preview check)", () => {
    const column = { top: 60, left: 900, width: 380, height: 640 };
    expect(scrollToCentre({ top: 900, left: 910, width: 360, height: 40 }, column)).toBe(900 + 20 - (60 + 320));
    expect(scrollToCentre({ top: -200, left: 910, width: 360, height: 40 }, column)).toBe(-200 + 20 - 380);
    expect(scrollToCentre({ top: 100, left: 910, width: 360, height: 40 }, column)).toBe(0); // already in view: stay put
    expect(scrollToCentre({ top: 680, left: 910, width: 360, height: 40 }, column)).not.toBe(0); // cut off at the bottom edge
    expect(readFileSync("components/tutorial/Spotlight.tsx", "utf8")).not.toContain("scrollIntoView");
  });

  it("finds targets by attribute, and the Profile tab by its id", () => {
    expect(selectorFor("panel-data")).toBe('[data-tutorial="panel-data"]');
    expect(selectorFor("reply")).toBe('[data-tutorial="reply"]');
    expect(selectorFor("dashboard-button")).toBe('[data-tutorial="dashboard-button"]');
    expect(selectorFor("tab-profile")).toBe("#tab-profile");
    expect(selectorFor("practice-report")).toBe('[data-tutorial="practice-report"]');
    expect(TARGET_WAIT_MS).toBe(2000);
  });
});

describe("the spotlight's pointing (polish spec)", () => {
  const card = { width: CARD_WIDTH, height: 180 };

  it("puts a Dashboard card beside the whole Dashboard column, so it never covers anything in it (final review)", () => {
    const dashboard = { top: 50, left: 800, width: 480, height: 670 };
    const button = { top: 300, left: 1050, width: 90, height: 24 }; // the Incidence pill, well inside the column, chart below it
    expect(cardPosition(button, card, VIEW).side).toBe("below");
    const beside = cardPosition(button, card, VIEW, dashboard);
    expect(beside.side).toBe("left");
    expect(beside.left + CARD_WIDTH).toBeLessThanOrEqual(dashboard.left - HOLE_PAD);
    expect(beside.top).toBe(300);
    const narrow = { width: 700, height: 720 }; // no room on either side of the column: the usual order
    expect(cardPosition({ top: 300, left: 250, width: 90, height: 24 }, card, narrow, { top: 50, left: 200, width: 500, height: 670 }).side).toBe("below");
  });

  it("puts an answer's card beside the conversation, not over the replies under it (final review)", () => {
    const conversation = { top: 50, left: 0, width: 790, height: 670 }; // list folded: no room on the left
    const answer = { top: 120, left: 40, width: 700, height: 300 };
    expect(cardPosition(answer, card, VIEW).side).toBe("below");
    const beside = cardPosition(answer, card, VIEW, conversation);
    expect(beside.side).toBe("right");
    expect(beside.left).toBeGreaterThanOrEqual(790 + HOLE_PAD);
  });

  it("keeps the lit area inside the target's own column, and leaves room for a sticky footer (final review)", () => {
    const column = { top: 50, left: 260, width: 540, height: 670 };
    expect(clipTo({ top: -400, left: 300, width: 460, height: 2000 }, column)).toEqual({ top: 50, left: 300, width: 460, height: 670 });
    expect(clipTo({ top: 100, left: 300, width: 460, height: 40 }, column)).toEqual({ top: 100, left: 300, width: 460, height: 40 });
    const away = { top: 900, left: 300, width: 460, height: 40 };
    expect(clipTo(away, column)).toBe(away); // scrolled right out: left as it is, the screen's edge clips it
    expect(withoutFooter(column, 200)).toEqual({ top: 50, left: 260, width: 540, height: 470 });
    expect(scrollToCentre({ top: 600, left: 300, width: 200, height: 30 }, withoutFooter(column, 200))).not.toBe(0); // under the footer: moved
    expect(scrollToCentre({ top: 600, left: 300, width: 200, height: 30 }, column)).toBe(0);
  });

  it("says which side the card took, and falls back to a corner", () => {
    expect(cardPosition({ top: 660, left: 400, width: 200, height: 40 }, card, VIEW).side).toBe("above");
    expect(cardPosition({ top: 60, left: 0, width: 250, height: 660 }, card, VIEW).side).toBe("right");
    const whole = cardPosition({ top: 0, left: 0, width: 1280, height: 720 }, card, VIEW);
    expect(whole.side).toBe("corner");
    expect(whole.top + card.height).toBeLessThanOrEqual(720);
    expect(whole.left + card.width).toBeLessThanOrEqual(1280);
    expect(whole.top).toBeGreaterThan(360);
  });

  it("gives the lit area, clipped to the screen, and none for a target off it", () => {
    expect(holeRect({ top: 100, left: 900, width: 200, height: 40 }, VIEW)).toEqual({ top: 100 - HOLE_PAD, left: 900 - HOLE_PAD, width: 200 + 2 * HOLE_PAD, height: 40 + 2 * HOLE_PAD });
    expect(holeRect({ top: -50, left: 1200, width: 200, height: 100 }, VIEW)).toEqual({ top: 0, left: 1200 - HOLE_PAD, width: 80 + HOLE_PAD, height: 50 + HOLE_PAD });
    expect(holeRect({ top: 2000, left: 100, width: 40, height: 40 }, VIEW)).toBeNull();
  });

  it("puts the arrow in the gap between the card and the target, pointing at the target", () => {
    expect(CARD_GAP).toBeGreaterThanOrEqual(ARROW_SIZE + 4);
    const hole = { top: 100, left: 400, width: 200, height: 40 };
    expect(arrowAt(hole, "below", VIEW)).toEqual({ top: 140 + (CARD_GAP - ARROW_SIZE) / 2, left: 500 - ARROW_SIZE / 2, rotate: 0 });
    expect(arrowAt(hole, "above", VIEW)).toEqual({ top: 100 - (CARD_GAP + ARROW_SIZE) / 2, left: 500 - ARROW_SIZE / 2, rotate: 180 });
    expect(arrowAt(hole, "left", VIEW)).toEqual({ top: 120 - ARROW_SIZE / 2, left: 400 - (CARD_GAP + ARROW_SIZE) / 2, rotate: 90 });
    expect(arrowAt(hole, "right", VIEW)).toEqual({ top: 120 - ARROW_SIZE / 2, left: 600 + (CARD_GAP - ARROW_SIZE) / 2, rotate: 270 });
    expect(arrowAt(hole, "corner", VIEW)).toBeNull();
    const edge = arrowAt({ top: 100, left: 1270, width: 10, height: 40 }, "below", VIEW)!;
    expect(edge.left + ARROW_SIZE).toBeLessThanOrEqual(1280);
  });

  it("shows the top of a target taller than its column, not its middle", () => {
    const column = { top: 60, left: 300, width: 500, height: 640 };
    expect(scrollToCentre({ top: 400, left: 310, width: 480, height: 1500 }, column)).toBe(340);
    expect(scrollToCentre({ top: 60, left: 310, width: 480, height: 1500 }, column)).toBe(0);
  });

  it("finds the Profile's contents by id, and keeps the tutorial's Dashboard at least 480 px wide", () => {
    expect(selectorFor("panel-profile")).toBe("#panel-profile");
    expect(selectorFor("column-list")).toBe('[data-tutorial="column-list"]');
    expect(dashboardWidth(384, null)).toBe(480);
    expect(dashboardWidth(560, null)).toBe(560);
    expect(dashboardWidth(384, 300)).toBe(300); // dragged in the tutorial: theirs to choose
  });

  it("is light enough to read through, and still when the browser asks for less motion", () => {
    const spotlight = readFileSync("components/tutorial/Spotlight.tsx", "utf8");
    expect(spotlight).toContain("bg-ink/20");
    expect(spotlight).not.toContain("bg-ink/45");
    for (const piece of ["tutorial-ring", "tutorial-pulse", "tutorial-arrow"]) expect(spotlight).toContain(piece);
    const css = readFileSync("app/globals.css", "utf8");
    const motion = css.slice(css.indexOf("@media (prefers-reduced-motion: no-preference)"));
    for (const piece of [".tutorial-pulse", ".tutorial-arrow", ".tutorial-appear"]) expect(motion).toContain(piece);
    expect(css.slice(0, css.indexOf("@media (prefers-reduced-motion: no-preference)"))).not.toMatch(/\.tutorial-(pulse|arrow|appear)[^{]*\{[^}]*animation/);
  });
});

describe("the step card's colours (polish spec)", () => {
  it("has a coloured band for the step, an outlined Skip step and a coloured way out", () => {
    const html = renderToStaticMarkup(createElement(StepCard, { step: 5, text: "Switch the chart.", onSkip: () => {}, onEnd: () => {} }));
    expect(html).toMatch(/bg-accent[^"]*text-white[^"]*"[^>]*>Step 5 of 10</);
    expect(html).toMatch(/border-accent[^"]*text-accent[^"]*"[^>]*>Skip step</);
    expect(html).toMatch(/text-accent[^"]*"[^>]*>End tutorial</);
  });

  it("a look card offers Next and the way out, and no Skip step", () => {
    const html = renderToStaticMarkup(createElement(StepCard, { step: 2, text: "The setup so far.", onEnd: () => {}, primary: { label: "Next", onPress: () => {} } }));
    for (const piece of [">Next<", "End tutorial", "Step 2 of 10"]) expect(html).toContain(piece);
    expect(html).not.toContain("Skip step");
  });
});

describe("the step card", () => {
  it("names the step and always offers a way out", () => {
    const html = renderToStaticMarkup(createElement(StepCard, { step: 5, text: "Switch the chart.", onSkip: () => {}, onEnd: () => {} }));
    for (const piece of ['role="dialog"', 'aria-label="Tutorial"', 'aria-live="polite"', "Step 5 of 10", "Switch the chart.", "Skip step", "End tutorial"]) expect(html).toContain(piece);
  });

  it("has no step count or Skip step on the first and last cards, and shows their main button", () => {
    const first = renderToStaticMarkup(createElement(StepCard, { step: 0, text: "A 5-minute practice run.", onEnd: () => {}, endLabel: "Skip the tutorial", primary: { label: "Start", onPress: () => {} } }));
    expect(first).not.toContain("Step 0 of 10");
    expect(first).not.toContain("Skip step");
    for (const piece of [">Start<", "Skip the tutorial"]) expect(first).toContain(piece);
    const stuck = renderToStaticMarkup(createElement(StepCard, { step: 3, text: "Open Data.", onSkip: () => {}, onEnd: () => {}, primary: { label: "Next", onPress: () => {} } }));
    for (const piece of [">Next<", "Skip step", "End tutorial", "Step 3 of 10"]) expect(stuck).toContain(piece);
  });
});
