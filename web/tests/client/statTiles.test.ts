import { createElement } from "react";
import { describe, expect, it } from "vitest";

import { StatTiles } from "@/components/RunSummary";
import { LOCALES, type Locale } from "@/lib/i18n/locales";
import type { RunPayload } from "@/lib/tools/types";
import { elementsOf, treeOf, type Read, type Shape } from "../helpers/elements";
import { inLanguage } from "../helpers/i18n";

const spread = (median: number, min = median, max = median) => ({ mean: median, median, min, max });
const payload = (stats: object, population: number): RunPayload =>
  ({ kind: "run", run_id: null, stats: { n_agents: 10000, sim_days: 366, ...stats }, attack_rate_pct: 40, pop_scale: 1, population, warnings: [], repairs: [], data_sources: [], duration_ms: 1, cold_start: false, diagnostics: [] }) as unknown as RunPayload;
/** The usual run: values of up to eight digits ("12,345,678"). */
const SHORT = payload({ solver: "ode", peak_day: 45, peak_infections: 12_345_678, total_infected: 20_000_000, total_deaths: 12_345 }, 50_000_000);
/** A billion people over four replicates: a value of ten digits and its range ("1,080,004,385 to 1,380,004,385"). */
const LONG = payload({
  solver: "abm", peak_day: 60, peak_infections: 1_380_004_385, total_infected: 1_300_000_000, total_deaths: 1_380_004,
  replicate_summary: { n: 4, died_out: 0, peak_day: spread(60, 55, 70), peak_infections: spread(1_380_004_385, 1_080_004_385, 1_380_004_385), total_infected: spread(1_300_000_000), total_deaths: spread(1_380_004, 1_080_004, 1_380_004), attack_rate_pct: spread(94.2, 78.3, 100) },
}, 1_380_004_385);

/** Tailwind's spacing step and a rem, in px. */
const STEP = 4;
const REM = 16;
/** The values' font: 16 px JetBrains Mono, 0.6 em a character; a Chinese character, from another face, 1 em. A range is 12 px. */
const valueWidth = (text: string): number => [...text].reduce((width, ch) => width + (ch.codePointAt(0)! >= 0x2e80 ? 16 : 9.6), 0);
const RANGE_SIZE = 12 / 16;
/**
 * The usual card in the chat is about 494 px inside, 477 beside a scrollbar, and about 678 on a wide screen; the cards of the
 * Dashboard are narrower. With the widths at which the columns change, and a pixel below.
 */
const WIDTHS = [280, 303, 304, 328, 360, 475, 476, 477, 494, 560, 591, 592, 678];
/** What a value needs beside its width: a pixel to spare. */
const SPARE = 1;

const classesOf = (shape: Shape): string[] => String(shape.props.className ?? "").split(/\s+/);
const textOf = (shape: Shape): string => (Array.isArray(shape.children) ? shape.children.join("") : String(shape.children));
const step = (classes: string[], name: string): number => Number(classes.map((c) => new RegExp(`^${name}-([\\d.]+)$`).exec(c)).find(Boolean)![1]) * STEP;

/** The columns the grid's classes give a container this wide: grid-cols-N, then each @min-[…rem]:grid-cols-N that the width reaches. */
function columnsAt(classes: string[], width: number): number {
  const base = Number(classes.map((c) => /^grid-cols-(\d+)$/.exec(c)).find(Boolean)![1]);
  const queries = classes.flatMap((c) => {
    const query = /^@min-\[([\d.]+)rem\]:grid-cols-(\d+)$/.exec(c);
    return query ? [{ from: Number(query[1]) * REM, columns: Number(query[2]) }] : [];
  });
  return queries.sort((a, b) => a.from - b.from).reduce((columns, query) => (width >= query.from ? query.columns : columns), base);
}

/** The tiles as rendered: the classes of their container, grid and tiles, and what each tile shows. */
function tilesOf(locale: Locale, run: RunPayload) {
  const tree: Read = treeOf(createElement(StatTiles, { payload: run }), inLanguage(locale));
  const [root] = elementsOf(tree, (shape) => shape.type === "div");
  const [grid] = elementsOf(tree, (shape) => shape.type === "dl");
  const tiles = elementsOf(grid.children, (shape) => shape.type === "div");
  const shown = (size: string) => elementsOf(grid.children, (shape) => shape.type === "dd" && classesOf(shape).includes(size)).map(textOf);
  return { container: classesOf(root), grid: classesOf(grid), gap: step(classesOf(grid), "gap"), padding: step(classesOf(tiles[0]), "px?"), values: shown("text-base"), ranges: shown("text-xs") };
}

describe("the result tiles: a large number stays inside its tile (multi-language stage 3)", () => {
  it("are the brief's numbers", () => {
    expect(tilesOf("en", LONG).values).toContain("1,380,004,385");
    expect(tilesOf("en", LONG).ranges).toContain("1,080,004,385 to 1,380,004,385");
    expect(Math.max(...tilesOf("en", SHORT).values.map((value) => value.length))).toBe("12,345,678".length);
  });

  it.each(LOCALES)("%s: by the card's width, four in a row where four hold the values, else two, else one", (locale) => {
    const short = tilesOf(locale, SHORT);
    const long = tilesOf(locale, LONG);
    // the columns answer to the width the tiles are given (a container query), not to the window's
    for (const tiles of [short, long]) {
      expect(tiles.container).toContain("@container");
      expect(tiles.grid.filter((c) => c.includes("grid-cols") && !/^(@min-\[[\d.]+rem\]:)?grid-cols-\d+$/.test(c))).toEqual([]);
    }
    expect(WIDTHS.map((width) => columnsAt(short.grid, width))).toEqual([2, 2, 2, 2, 2, 2, 4, 4, 4, 4, 4, 4, 4]);
    expect(WIDTHS.map((width) => columnsAt(long.grid, width))).toEqual([1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 4, 4]);
    for (const tiles of [short, long]) {
      const inside = (width: number, columns: number) => (width - tiles.gap * (columns - 1)) / columns - 2 * tiles.padding;
      for (const width of WIDTHS) {
        const room = inside(width, columnsAt(tiles.grid, width));
        for (const value of tiles.values) expect(valueWidth(value) + SPARE, `${value} at ${width} px`).toBeLessThanOrEqual(room);
        // a range wraps at its spaces, not at a no-break space
        for (const word of tiles.ranges.flatMap((range) => range.split(" "))) expect(valueWidth(word) * RANGE_SIZE + SPARE, `${word} at ${width} px`).toBeLessThanOrEqual(room);
      }
      // four in a row starts at the narrowest width that holds the widest value of its kind (ten characters, and thirteen:
      // 2,000,000,000 people at most) with a pixel to spare: a pixel narrower, four would not
      const widest = Math.max(...tiles.values.map(valueWidth));
      const four = WIDTHS.find((width) => columnsAt(tiles.grid, width) === 4)!;
      expect(widest + SPARE).toBeGreaterThan(inside(four - 1, 4));
    }
  });
});
