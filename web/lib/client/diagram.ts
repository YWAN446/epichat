/** Where the states and arrows of a model's diagram go (visualization round 2, 2026-12-08). Pure. */
import type { Catalogue } from "@/lib/i18n/catalogue/en";
import { entryOf } from "@/lib/records";
import type { ModelDiagram } from "@/lib/sim/client";

/** Plain words for the states EpiChat's models and the COVID-19 library have; any other state shows its own name. */
export const stateName = (t: Catalogue, id: string): string => entryOf<string>(t.charts.diagram.states, id) ?? id;
/** An arrow's name by Starsim's name for it; one the catalogue does not name is shown as Starsim names it, its underscores as spaces. */
const flowName = (t: Catalogue, name: string): string => entryOf<string>(t.charts.diagram.flows, name) ?? name.replace(/_/g, " ");
/** Whether a state or an arrow is shown by Starsim's own name, which is English: the catalogue has no words for it. */
const ownState = (t: Catalogue, id: string): boolean => entryOf<string>(t.charts.diagram.states, id) === undefined;
const ownFlow = (t: Catalogue, name: string): boolean => entryOf<string>(t.charts.diagram.flows, name) === undefined;
/** About half a label's width at the arrows' size: a letter is some 6 units wide, a Chinese character some 10. */
const halfWidth = (label: string): number => [...label].reduce((sum, char) => sum + (/[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/.test(char) ? 5 : 3), 0);

export const NODE = { w: 138, h: 28, dy: 62, dx: 148 };
/** The room beside the states: wide on a side that arrows bend out to, narrow otherwise. */
const MARGIN = { top: 10, side: 86, bare: 8 };

/** starsim: the label is Starsim's own name (English), which a page in another language marks as such. */
export type PlacedNode = { id: string; label: string; starsim: boolean; x: number; y: number };
/** An arrow as an SVG path, where its label goes, and what it is. */
export type PlacedFlow = { d: string; /** The same line as points: straight from `from` to `to`, or bent through `via`. */ from_xy: [number, number]; to_xy: [number, number]; via_xy?: [number, number]; lx: number; ly: number; /** Starsim's name for the arrow ("death" for any arrow out of the model), its words on the drawing, and whether those are Starsim's own (English). */ name: string; label: string; starsim: boolean; from: string; to: string | null; transmission: boolean; kind: "next" | "skip" | "back" | "death" };
export type DiagramLayout = { width: number; height: number; nodes: PlacedNode[]; flows: PlacedFlow[] };

/**
 * Top to bottom, in the order an infection passes through the states: each state one row below the last state that leads to it
 * (states reached together share a row). An arrow to the next row is straight; one that skips rows bends out to the right,
 * one that goes back up (waning) to the left; a death is a short arrow out of its state, on the side with fewer arrows.
 */
/** Deaths from other causes (births and deaths on): Starsim gives every state one, and they are listed, not drawn. */
export const isBackgroundDeath = (flow: { to: string | null; name: string }): boolean => flow.to === null && flow.name === "deaths";

export function layoutDiagram(t: Catalogue, full: ModelDiagram): DiagramLayout {
  const diagram = { states: full.states, flows: full.flows.filter((flow) => !isBackgroundDeath(flow)) };
  const start = diagram.flows.find((f) => f.transmission)?.from ?? diagram.states[0];
  // an arrow back to a state already on the way here (waning) is a way back, not a step on; every other arrow goes down
  const onward = new Map<string, string[]>();
  const walking = new Set<string>();
  const walked = new Set<string>();
  const walk = (id: string) => {
    walking.add(id);
    walked.add(id);
    onward.set(id, []);
    for (const flow of diagram.flows) {
      if (flow.from !== id || flow.to === null || walking.has(flow.to)) continue;
      onward.get(id)!.push(flow.to);
      if (!walked.has(flow.to)) walk(flow.to);
    }
    walking.delete(id);
  };
  walk(start);
  // each state as far down as its longest way from the start, so a state every branch ends in (recovered) is below them all
  const depth = new Map<string, number>([[start, 0]]);
  const settle = (id: string) => {
    for (const to of onward.get(id) ?? []) {
      if ((depth.get(to) ?? -1) < depth.get(id)! + 1) {
        depth.set(to, depth.get(id)! + 1);
        settle(to);
      }
    }
  };
  settle(start);
  // a state no arrow reaches goes on a row of its own at the end
  let last = Math.max(0, ...depth.values());
  for (const id of diagram.states) if (!depth.has(id)) depth.set(id, ++last);
  const rows: string[][] = [];
  for (const id of diagram.states) (rows[depth.get(id)!] ??= []).push(id);
  const widest = Math.max(1, ...rows.map((row) => row?.length ?? 0));
  const span = (f: ModelDiagram["flows"][number]) => (f.to === null ? 0 : depth.get(f.to)! - depth.get(f.from)!);
  const backs = diagram.flows.some((f) => span(f) < 0);
  // a death leaves its state on the outer side of its row; from the middle (or a row of one), on the side without the arrows back up
  const place = new Map<string, number>();
  for (const row of rows) (row ?? []).forEach((id, k) => place.set(id, row.length > 1 ? Math.sign(k - (row.length - 1) / 2) : 0));
  const deathSide = (id: string): number => place.get(id) || (backs ? 1 : -1);
  const dying = diagram.flows.filter((f) => f.to === null).map((f) => deathSide(f.from));
  // a bend's name is set beside the states, so its side is at least as wide as the longest (in English it always was; a translation can be longer)
  const room = (side: number) => Math.max(MARGIN.side, ...diagram.flows.filter((f) => f.to !== null && (side < 0 ? span(f) < 0 : span(f) > 1)).map((f) => 2 * (halfWidth(flowName(t, f.name)) + 4)));
  const left = backs || dying.includes(-1) ? room(-1) : MARGIN.bare;
  const right = diagram.flows.some((f) => span(f) > 1) || dying.includes(1) ? room(1) : MARGIN.bare;
  const inner = NODE.w + (widest - 1) * NODE.dx;
  const width = left + inner + right;
  const centre = left + inner / 2;
  const nodes: PlacedNode[] = rows.flatMap((row, r) => (row ?? []).map((id, k) => ({ id, label: stateName(t, id), starsim: ownState(t, id), x: centre + (k - (row.length - 1) / 2) * NODE.dx, y: MARGIN.top + NODE.h / 2 + r * NODE.dy })));
  const at = new Map(nodes.map((node) => [node.id, node]));
  const flows: PlacedFlow[] = diagram.flows.flatMap((flow): PlacedFlow[] => {
    const a = at.get(flow.from);
    if (!a) return [];
    // an arrow out of the model is a death, whatever Starsim calls the transition (the COVID-19 library's is "outcome")
    const name = flow.to === null ? "death" : flow.name;
    const base = { name, label: flowName(t, name), starsim: ownFlow(t, name), from: flow.from, to: flow.to, transmission: flow.transmission };
    if (flow.to === null) {
      const side = deathSide(flow.from);
      const x0 = a.x + side * (NODE.w / 2);
      const x1 = x0 + side * 34;
      return [{ ...base, kind: "death" as const, from_xy: [x0, a.y], to_xy: [x1, a.y], d: `M${x0} ${a.y} L${x1} ${a.y}`, lx: x1 + side * 4, ly: a.y + 3.5 }];
    }
    const b = at.get(flow.to);
    if (!b) return [];
    const rows = span(flow);
    if (rows === 1) {
      const y0 = a.y + NODE.h / 2;
      const y1 = b.y - NODE.h / 2;
      return [{ ...base, kind: "next" as const, from_xy: [a.x, y0], to_xy: [b.x, y1], d: `M${a.x} ${y0} L${b.x} ${y1}`, lx: (a.x + b.x) / 2, ly: (y0 + y1) / 2 + 3.5 }];
    }
    // out of the side of one state and into the side of the other, bending further out the more rows it passes
    const side = rows > 1 ? 1 : -1;
    const x0 = a.x + side * (NODE.w / 2);
    const x1 = b.x + side * (NODE.w / 2);
    const out = Math.max(x0 * side, x1 * side) * side + side * Math.min(MARGIN.side * 1.7, 40 + 22 * Math.abs(rows));
    return [{ ...base, kind: rows > 1 ? ("skip" as const) : ("back" as const), from_xy: [x0, a.y], to_xy: [x1, b.y], via_xy: [out, (a.y + b.y) / 2], d: `M${x0} ${a.y} Q${out} ${(a.y + b.y) / 2} ${x1} ${b.y}`, lx: (x0 + 2 * out + x1) / 4, ly: (a.y + b.y) / 2 + 3.5 }];
  });
  // a long bend's label is centred on its curve, which can run to the drawing's edge: keep the whole label inside (review, 2026-12-08),
  // and off a state its line passes (a translation's name can be longer than the room between the curve and the states)
  for (const flow of flows) {
    if (flow.kind !== "skip" && flow.kind !== "back") continue;
    const half = Math.min(width / 2, halfWidth(flow.label) + 4);
    const beside = nodes.filter((node) => Math.abs(node.y - flow.ly) < NODE.h / 2 + 8);
    if (beside.length > 0) {
      flow.lx = flow.kind === "back" ? Math.min(flow.lx, Math.min(...beside.map((node) => node.x)) - NODE.w / 2 - half) : Math.max(flow.lx, Math.max(...beside.map((node) => node.x)) + NODE.w / 2 + half);
    }
    flow.lx = Math.min(width - half, Math.max(half, flow.lx));
  }
  return { width, height: MARGIN.top * 2 + NODE.h + (rows.length - 1) * NODE.dy, nodes, flows };
}

/** Which way an arrow's label is set from its point: a death's label runs outward from the end of its short arrow. */
export const labelAnchor = (flow: PlacedFlow, width: number): "start" | "middle" | "end" => (flow.kind === "death" ? (flow.lx > width / 2 ? "start" : "end") : "middle");

/** "infection (Susceptible → Exposed)": an arrow in words, for the list of rates under the diagram and the report's table. */
export function flowWords(t: Catalogue, flow: { from: string; to: string | null; name: string }): { name: string; from: string; to: string; /** Which of the three are Starsim's own names (English). */ starsim: { name: boolean; from: boolean; to: boolean } } {
  return {
    name: flowName(t, flow.name),
    from: stateName(t, flow.from),
    to: flow.to === null ? t.charts.diagram.death : stateName(t, flow.to),
    starsim: { name: ownFlow(t, flow.name), from: ownState(t, flow.from), to: flow.to !== null && ownState(t, flow.to) },
  };
}
