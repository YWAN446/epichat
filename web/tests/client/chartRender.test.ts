import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Chart, ChartFigure } from "@/components/Chart";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { LOCALES, type Locale } from "@/lib/i18n/locales";
import { renderIn } from "../helpers/i18n";

describe("the chart draws the replicate band (round-1 spec 5)", () => {
  const series = { day: [0, 1, 2], n_infected: [5, 9, 4], n_infected_p10: [4, 6, 2], n_infected_p90: [7, 20, 8] };
  it("shades the band, names it in the legend, and fits its top", () => {
    const html = renderToStaticMarkup(createElement(Chart, { series, view: "infected", replicates: 3 }));
    expect(html).toContain('data-band="n_infected"');
    expect(html).toContain("10 to 90% of 3 runs");
    expect(html).toContain(">20<");                                     // the y axis reaches the band's top, not just the line's 9
  });
  it("draws no band without the keys", () => {
    const html = renderToStaticMarkup(createElement(Chart, { series: { day: [0, 1], n_infectious: [1, 2] }, view: "infected" }));
    expect(html).not.toContain("data-band");
    expect(html).not.toContain("10 to 90%");
  });
});

describe("the chart draws the band of a fit (2026-12-09)", () => {
  const series = { day: [0, 1, 2], n_infected: [5, 9, 4], n_infected_low95: [4, 6, 2], n_infected_high95: [7, 20, 8] };
  it("shades it, calls it the 95% range of the fit, and fits its top", () => {
    const html = renderToStaticMarkup(createElement(Chart, { series, view: "infected" }));
    expect(html).toContain('data-band="n_infected"');
    expect(html).toContain("95% range of the fit");
    expect(html).not.toContain("10 to 90%");                            // it is not a band of replicates
    expect(html).toContain(">20<");
  });
});

describe("the chart in every language (multi-language stage 2)", () => {
  const DAYS = [0, 12, 24];
  const series = {
    day: DAYS, n_infected: [5, 1240, 4], n_infected_p10: [4, 900, 2], n_infected_p90: [7, 2000, 8], n_susceptible: [95, 50, 10], n_infectious: [3, 800, 2], n_recovered: [0, 40, 90],
    rt: [2.5, 1.25, 0.6], n_hospital: [0, 30, 2], n_icu: [0, 6, 1], n_infected_rep0: [5, 1000, 3], n_infected_rep1: [5, 1500, 5],
  };
  const figure = (locale: Locale, props: Record<string, unknown>) => renderIn(locale, createElement(ChartFigure, { series, view: "infected", hover: null, onHover: () => {}, ...props } as never)).replaceAll("&#x27;", "'");

  it.each(LOCALES)("in %s, names the lines, the band, the days and the measures in the legend", (locale) => {
    const t = catalogueFor(locale);
    const html = figure(locale, { replicates: 3, spans: [{ start: 0, end: 12, label: "Schools closed" }, { start: 12, end: 24, label: "Masks" }] });
    expect(html).toContain(`aria-label="${t.charts.lines.n_infected}"`);
    expect(html).toContain(`</span>${t.charts.lines.n_infected}</span>`);
    expect(html).toContain(`</span>${t.charts.band.replicates(3)}</span>`);
    expect(html).toContain(`</span>${t.charts.shaded(["Schools closed", "Masks"])}</span>`);
    expect(html).toContain(`<span>${t.common.days}</span>`);
    // a band of the run's replicates whose count is not known, and the band of a fit
    expect(figure(locale, {})).toContain(`</span>${t.charts.band.allReplicates}</span>`);
    const fitted = renderIn(locale, createElement(ChartFigure, { series: { day: DAYS, n_infected: [5, 9, 4], n_infected_low95: [4, 6, 2], n_infected_high95: [7, 20, 8] }, view: "infected", hover: null, onHover: () => {} })).replaceAll("&#x27;", "'");
    expect(fitted).toContain(`</span>${t.charts.band.fit}</span>`);
    // the compartments, each by its name
    const compartments = figure(locale, { view: "compartments" });
    for (const key of ["n_susceptible", "n_infectious", "n_recovered"] as const) expect(compartments).toContain(`</span>${t.charts.lines[key]}</span>`);
    expect(compartments).toContain(`aria-label="${t.quantities.names([t.charts.lines.n_susceptible, t.charts.lines.n_infectious, t.charts.lines.n_recovered])}"`);
  });

  it.each(LOCALES)("in %s, reads out the day under the pointer and each line's value there, the numbers written one way", (locale) => {
    const t = catalogueFor(locale);
    const html = figure(locale, { hover: 1 });
    expect(html).toContain(`<span>${t.charts.day(12)}</span>`);
    expect(html).toContain(`</span>${t.charts.readout(t.charts.lines.n_infected, "1.2k")}</span>`);
    expect(t.charts.day(12)).toContain("12");
    const rt = figure(locale, { view: "rt", hover: 1 });
    expect(rt).toContain(`</span>${t.charts.readout(t.charts.lines.rt, "1.25")}</span>`);
  });

  it.each(LOCALES)("in %s, says what the level is, and when it is above the chart", (locale) => {
    const t = catalogueFor(locale);
    const rt = figure(locale, { view: "rt" });
    expect(rt).toContain(`data-reference="${t.charts.reference.rt}"`);
    expect(rt).toContain(`</span>${t.charts.reference.rt}</span>`);
    const beds = t.charts.reference.beds(5000);
    expect(figure(locale, { view: "hospital", reference: { value: 50, label: beds } })).toContain(`</span>${beds}</span>`);
    expect(figure(locale, { view: "hospital", reference: { value: 5000, label: beds } })).toContain(`</span>${t.charts.reference.aboveTheChart(beds)}</span>`);
  });

  it.each(LOCALES)("in %s, counts the replicates drawn faint, with those that died out", (locale) => {
    const t = catalogueFor(locale).charts.replicates;
    const view = (props: Record<string, unknown>) => figure(locale, { view: "replicates", ...props });
    expect(view({ replicates: 2, replicateTotal: 2 })).toContain(`</span>${t.each(2)}</span>`);
    expect(view({ replicates: 30, replicateTotal: 30 })).toContain(`</span>${t.eachOf(2, 30)}</span>`);
    expect(view({ replicates: 1, replicateTotal: 2 })).toContain(`</span>${t.eachWithDiedOut(2)}</span>`);
    expect(view({ replicates: 20, replicateTotal: 30 })).toContain(`</span>${t.eachOfWithDiedOut(2, 30)}</span>`);
    expect(view({ replicates: 2, replicateTotal: 2 })).toContain(`</span>${catalogueFor(locale).charts.replicateShown}</span>`);
  });

  it.each(LOCALES)("in %s, says so when there is nothing to draw", (locale) => {
    expect(renderIn(locale, createElement(Chart, { series: { day: [] }, view: "infected" }))).toBe(`<p class="text-sm text-ink-faint">${catalogueFor(locale).charts.unavailable}</p>`);
  });

  it("is the same figure in English as before, the day under the pointer as Day 12", () => {
    const html = figure("en", { hover: 1, replicates: 3 });
    expect(html).toContain("<span>Day 12</span>");
    expect(html).toContain("Currently infected: 1.2k</span>");
    expect(html).toContain("10 to 90% of 3 runs");
    expect(renderToStaticMarkup(createElement(Chart, { series, view: "infected", replicates: 3 }))).toBe(figure("en", { replicates: 3 }));
  });
});
