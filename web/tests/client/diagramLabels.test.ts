import { describe, expect, it } from "vitest";

import { NODE, labelAnchor, layoutDiagram } from "@/lib/client/diagram";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { LOCALES } from "@/lib/i18n/locales";
import type { ModelDiagram as Diagram } from "@/lib/sim/client";

/**
 * Every diagram the app can draw, in every language: no two arrow names on one line run into each other, none runs off
 * the drawing or over a state, and no state's name is wider than its box (review of Task 9, multi-language stage 2).
 * The widths are estimated: a serif face's letters, rounded up, a Chinese character a full em.
 */
const NARROW = /[ilIjJtfríìîïl.,;:'’()\-/ \u00a0]/;
const WIDE = /[mwMWœŒ]/;
const FULL = /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef\u3000-\u303f]/;
function estimate(text: string, size: number): number {
  return [...text].reduce((sum, char) => sum + size * (FULL.test(char) ? 1 : NARROW.test(char) ? 0.32 : WIDE.test(char) ? 0.85 : /\p{Lu}/u.test(char) ? 0.72 : 0.55), 0);
}
const ARROW_SIZE = 10;
const STATE_SIZE = 11.5;
const GAP = 2;

// the models EpiChat builds (epichat/sim/model.py) and the COVID-19 library's (its states and transitions as Starsim draws them)
const flow = (from: string, to: string | null, name: string, transmission = false) => ({ from, to, name, detail: "5 days", transmission });
const SIR = { states: ["S", "I", "R"], flows: [flow("S", "I", "infection", true), flow("I", "R", "recovery")] };
const SIS = { states: ["S", "I"], flows: [flow("S", "I", "infection", true), flow("I", "S", "recovery")] };
const SIS_IMMUNE = { states: ["S", "I", "R"], flows: [flow("S", "I", "infection", true), flow("I", "R", "recovery"), flow("I", "S", "recovery")] };
const SEIR = { states: ["S", "E", "I", "R"], flows: [flow("S", "E", "infection", true), flow("E", "I", "onset"), flow("I", "R", "recovery")] };
const SEIAR = { states: ["S", "E", "I", "A", "R"], flows: [flow("S", "E", "infection", true), flow("E", "A", "onset"), flow("E", "I", "onset"), flow("I", "R", "recovery"), flow("A", "R", "asymp_recovery")] };
const COVID = {
  states: ["S", "E", "INS", "ISy", "ISev", "ICr", "R"],
  flows: [flow("S", "E", "infection", true), flow("E", "INS", "onset"), flow("INS", "ISy", "symptoms"), flow("INS", "R", "symptoms"), flow("ISy", "ISev", "severe"), flow("ISy", "R", "severe"), flow("ISev", "ICr", "critical"), flow("ISev", "R", "critical"), flow("ICr", "R", "outcome"), flow("ICr", null, "outcome")],
};
const dying = (d: Diagram): Diagram => ({ ...d, flows: [...d.flows, flow("I", null, "death")] });
const waning = (d: Diagram): Diagram => ({ ...d, flows: [...d.flows, flow("R", "S", "waning")] });
const withBirths = (d: Diagram): Diagram => ({ ...d, flows: [...d.flows, ...d.states.map((state) => flow(state, null, "deaths"))] });
const MODELS: Record<string, Diagram> = {
  SIR,
  "SIR, deaths": dying(SIR),
  SIRS: waning(SIR),
  "SIRS, deaths": dying(waning(SIR)),
  SIS,
  "SIS, immunity": SIS_IMMUNE,
  "SIS, waning immunity": waning(SIS_IMMUNE),
  SEIR,
  "SEIR, deaths": dying(SEIR),
  SEIRS: waning(SEIR),
  "SEIRS, deaths": dying(waning(SEIR)),
  SEIAR,
  "SEIAR, deaths": dying(SEIAR),
  SEIARS: waning(SEIAR),
  "SEIARS, deaths": dying(waning(SEIAR)),
  "COVID-19 (hospital)": COVID,
};
const ALL_DIAGRAMS: Record<string, Diagram> = Object.fromEntries(Object.entries(MODELS).flatMap(([name, d]) => [[name, d], [`${name}, births and deaths`, withBirths(d)]]));

type Box = { text: string; x0: number; x1: number; y0: number; y1: number };
function problems(locale: (typeof LOCALES)[number], diagram: Diagram): string[] {
  const layout = layoutDiagram(catalogueFor(locale), diagram);
  const found: string[] = [];
  for (const node of layout.nodes) {
    const width = estimate(node.label, STATE_SIZE);
    if (width > NODE.w) found.push(`state "${node.label}" is some ${Math.round(width)} wide in a box of ${NODE.w}`);
  }
  const labels: Box[] = layout.flows.map((flow) => {
    const width = estimate(flow.label, ARROW_SIZE);
    const anchor = labelAnchor(flow, layout.width);
    const x0 = anchor === "middle" ? flow.lx - width / 2 : anchor === "start" ? flow.lx : flow.lx - width;
    return { text: flow.label, x0, x1: x0 + width, y0: flow.ly - 8, y1: flow.ly + 2 };
  });
  const boxes: Box[] = layout.nodes.map((node) => ({ text: node.label, x0: node.x - NODE.w / 2, x1: node.x + NODE.w / 2, y0: node.y - NODE.h / 2, y1: node.y + NODE.h / 2 }));
  const meet = (a: Box, b: Box, gap: number) => a.x0 < b.x1 + gap && b.x0 < a.x1 + gap && a.y0 < b.y1 && b.y0 < a.y1;
  labels.forEach((label, k) => {
    if (label.x0 < 0 || label.x1 > layout.width) found.push(`arrow "${label.text}" runs off the drawing (${Math.round(label.x0)} to ${Math.round(label.x1)} of ${layout.width})`);
    for (const box of boxes) if (meet(label, box, 0)) found.push(`arrow "${label.text}" runs over the state "${box.text}"`);
    for (const other of labels.slice(k + 1)) if (meet(label, other, GAP)) found.push(`arrows "${label.text}" and "${other.text}" run into each other`);
  });
  return found;
}

describe("the model's diagram in every language", () => {
  it("draws every model the app runs", () => {
    expect(Object.keys(ALL_DIAGRAMS)).toHaveLength(32);
  });
  // English is as it was before the other languages, and is not changed here
  it("in en, finds no state or arrow name too wide", () => {
    expect(Object.entries(ALL_DIAGRAMS).flatMap(([name, diagram]) => problems("en", diagram).map((problem) => `${name}: ${problem}`))).toEqual([]);
  });
  for (const locale of LOCALES.filter((locale) => locale !== "en")) {
    it(`in ${locale}, no two arrow names on one line run into each other, none runs off the drawing or over a state, and every state's name fits its box`, () => {
      expect(Object.entries(ALL_DIAGRAMS).flatMap(([name, diagram]) => problems(locale, diagram).map((problem) => `${name}: ${problem}`))).toEqual([]);
    });
  }
});
