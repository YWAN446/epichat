import { TUTORIAL_LAST_STEP } from "../enums";
import { CARD_LABELS } from "../tutorial/steps";
import { en, type Catalogue } from "./catalogue/en";
import { longDate } from "./dates";

// Server side only: the readers' page (app/admin/texts) fills each text that takes values with these. A mapped type, so a
// new function text without examples fails tsc. A sentence that places a link or a word in bold takes the words that
// would be placed, here in square brackets so the reader sees where the link or the bold piece goes.
type ExamplesOf<T> = {
  [K in keyof T as T[K] extends (...args: never[]) => string ? K : T[K] extends object ? (keyof ExamplesOf<T[K]> extends never ? never : K) : never]: T[K] extends (
    ...args: infer A
  ) => string
    ? [A, ...A[]]
    : T[K] extends object
      ? ExamplesOf<T[K]>
      : never;
};
export type Examples = ExamplesOf<Catalogue>;

// A count in each plural class of the four languages: one (1, and 0 in French), many (a million in Spanish and French), other.
const COUNTS: [[number], ...[number][]] = [[0], [1], [2], [5], [21], [1_000_000]];
/** One example for each count of COUNTS, for an entry that takes more than the count. */
const eachCount = <T extends unknown[]>(make: (n: number) => T): [T, ...T[]] => [make(COUNTS[0][0]), ...COUNTS.slice(1).map(([n]) => make(n))];
// A value in a unit: the counts, and a fraction (French counts 1.5 as one).
const VALUES: [[number], ...[number][]] = [...COUNTS, [1.5]];
// A range, lowest to highest: each end in each plural class, and never one number twice.
const RANGES: [[number, number], ...[number, number][]] = [[7, 21], [0, 1], [1, 2], [1.5, 2], [2, 1_000_000], [1_000_000, 2_000_000]];

// Each example is built from the language's own catalogue, as the pages build it (app/sign-in/page.tsx,
// components/SignInForm.tsx, components/ForbiddenNotice.tsx): a sentence passed in is that language's sentence, a link or
// a bold piece is its words in square brackets. Values that are not texts are samples. The catalogue test calls each
// function with these: each text given must be written once, each number once, as commaInt or fmtValue writes it, and
// a count's examples must reach each plural class (COUNTS does).
export function examplesFor(t: Catalogue): Examples {
  const s = t.signIn;
  const email = "[name@example.org]";
  const q = t.quantities;
  const i = t.interventions;
  // a country's name in a sentence, in the language's own words: names that take an article, or are plural, in some languages
  const COUNTRIES: [[string], ...[string][]] = [[t.names.countries.KEN], [t.names.countries.USA], [t.names.countries.COD], [t.names.countries.CIV]];
  return {
    common: {
      run: [[1], [3]],
    },
    chat: {
      welcome: { questions: [[email]] },
      recap: { more: COUNTS },
      composer: { tooLong: [[6000], ...COUNTS] },
      reply: { backInTheBox: [[t.chat.reply.stoppedNothing]] },
      attach: {
        addedFromFile: eachCount((n): [number, string] => [n, "liberia.csv"]),
        readFromPicture: eachCount((n): [number, string] => [n, "table.png"]),
        readFromUnnamedPicture: COUNTS,
        fileUnopened: [["liberia.csv"]],
        pictureTooLarge: [["table.png"]],
        fileUnreadable: [["liberia.csv"]],
        raggedLine: [[2, "raw.csv"]],
        tooManyColumns: eachCount((n): [string, number] => ["wide.csv", n]),
        tooLargeForTable: eachCount((n): [string, number] => ["big.csv", n]),
        notATable: [["empty.csv"]],
        noNumbers: [["words.csv"]],
        tooManyRows: [["daily.csv", 1095, 400], ...eachCount((n): [string, number, number] => ["daily.csv", 1095, n]), ["daily.csv", 1, 400]],
        unnamedPictureTooManyRows: [[1095, 400], ...eachCount((n): [number, number] => [1095, n]), [1, 400]],
        countsTooLong: [[6004, 6000], [1, 0], [2, 1], [1_000_000, 6000]],
      },
    },
    suggestions: {
      // the options the service offers today (tests/helpers/whatIf.ts), and one at the ends of a run
      options: {
        campaign: [[70, 23, 53], [70, 160, 182], [100, 0, 365]],
        closeSchools: [[23], [0]],
        cutContacts: [[30, 160], [5, 0]],
        cutCommunityContacts: [[30, 23], [5, 0]],
        masks: [[20, 23], [20, 160]],
      },
      // the study's title stays as published, in English
      reference: {
        use: [
          [t.names.diseasesInText.measles, 1, q.parameterLabels.infectious_days, q.units.days(8), "A clinical overview, 2026"],
          [t.names.diseasesInText.mumps, 2, q.parameterLabels.r0, "14", "An outbreak in a closed community"],
          [t.names.diseasesInText.covid19, 3, q.parameterLabels.immunity_duration, q.units.months(10), "Quantifying the risk of SARS-CoV-2 reinfection over time, 2022"],
        ],
        useWithoutDisease: [[2, q.parameterLabels.r0, "14", "An outbreak in a closed community"]],
      },
      counts: {
        fromFile: [["nairobi-weekly.csv", 4], ["cases.csv", 1], ["kibera.txt", 2], ["daily.csv", 400]],
        fromPicture: [["table.png", 5], ["Screenshot 2026-12-17.png", 1], ["photo.jpg", 400]],
        column: [[1], [2]],
        span: [["2024-W01", "2024-W04"], ["Kibera", "Mathare"]],
        line: [["cases", "12, 30, 75"], [t.suggestions.counts.column(1), t.suggestions.counts.span("2024-W01", "2024-W04")]],
      },
    },
    sidebar: {
      deleteLabel: [["Measles in Nairobi"]],
      confirmDeleteLabel: [["Measles in Nairobi"]],
    },
    dashboard: {
      report: {
        facts: [...eachCount((n): [number, number, number] => [3, n, 1500]), [3, 8, 1], [3, 8, 2], [3, 8, 1_000_000]],
        factsInCharacters: [...eachCount((n): [number, number, number] => [3, n, 1500]), ...eachCount((n): [number, number, number] => [3, 8, n])],
        ready: [
          [`[${t.dashboard.report.readyLabel}]`, "Measles in Nairobi", 1],
          [`[${t.dashboard.report.readyLabel}]`, "Measles in Nairobi", 2],
        ],
      },
    },
    activity: {
      status: { unknownTool: [["something_new"]] },
      summary: {
        failed: [[t.activity.tools.run_simulation], ["something_new"]],
        lookedUp: [[t.names.diseasesInText.measles], [t.names.diseasesInText.covid19], [t.names.diseasesInText.rsv]],
        fetched: COUNTS,
        searched: [[2], [5], [21], [1_000_000]],
        read: COUNTS,
        ranIn: [[t.activity.seconds(42)], [t.activity.minutes(1.8)]],
        wroteVersion: [[1], [2]],
        rememberedThis: [["Prefers tables"]],
        listed: COUNTS,
      },
      seconds: [[1], [2], [42], [59]],
      minutes: [[1], [1.8], [2], [12.5]],
    },
    share: {
      snapshot: eachCount((n): [string, number] => [longDate(t.locale, new Date(Date.UTC(2026, 9, 9))), n]),
      page: { takenOn: [[longDate(t.locale, new Date(Date.UTC(2026, 9, 9)))]] },
    },
    quantities: {
      units: { days: VALUES, months: VALUES, years: VALUES, percentage: VALUES, people: VALUES, "contacts/day": VALUES, "per year": VALUES, "per 1,000 per year": VALUES },
      ranges: { days: RANGES, months: RANGES, years: RANGES, percentage: RANGES, people: RANGES, "contacts/day": RANGES, "per year": RANGES, "per 1,000 per year": RANGES },
      distributed: [
        [q.units.days(8), q.distributions.gamma, 2.4],
        [q.units.days(1), q.distributions.lognormal, 0.5],
      ],
      names: [[[t.charts.lines.n_susceptible, t.charts.lines.n_infectious, t.charts.lines.n_recovered]], [[t.charts.views.incidence, t.charts.views.cumulative, t.charts.modelDiagram]]],
      phrases: [[[q.ageBand("0–17", 40), q.ageBand("18–64", 52), q.ageBand("65+", 8)]], [[i.treatment.all, i.treatment.noCapacityLimit, i.fromInfectious]]],
      seedOnDay: [
        [q.units.people(20), 5],
        [q.units.percentage(0.1), 30],
      ],
      imports: { perDay: COUNTS, oneEvery: [[1.5], [2], [5], [21], [1_000_000]] },
      population: {
        inBrackets: eachCount((n): [number, string, string] => [n, q.population.areaIn("Example County", t.names.countries.KEN), "you set it"]),
        sourced: eachCount((n): [number, string, string] => [n, t.names.countries.KEN, "World Population Prospects (UN WPP)"]),
        areaIn: [["Example County", t.names.countries.KEN], ["Example County", t.names.countries.USA], ["Example County", t.names.countries.COD]],
      },
      national: { agesAndCoverage: COUNTRIES, ages: COUNTRIES, coverage: COUNTRIES, none: COUNTRIES },
      fit: { attack_rate: [[q.units.percentage(30)]], peak_day: [["60"]], peak_infections: [[q.units.people(500)]] },
      ageBand: [
        ["0–17", 40],
        ["65+", 8],
      ],
    },
    interventions: {
      window: {
        from: [[30], [1]],
        on: [[5], [0]],
        days: [[10, 40], [1, 3]],
        fromTo: [[30, 72], [0, 90]],
      },
      withWindow: [
        [i.vaccination.campaign(i.vaccination.coverage(q.units.percentage(70))), i.window.from(30)],
        [i.behaviour(q.units.percentage(40), q.units.percentage(0.5), 14), i.window.on(5)],
      ],
      vaccination: {
        plain: [[i.vaccination.coverage(q.units.percentage(70))], [i.vaccination.coverageNotSet]],
        campaign: [[i.vaccination.coverage(q.units.percentage(70))], [i.vaccination.coverageNotSet]],
        routine: [
          [i.vaccination.cohort(q.units.percentage(90)), i.vaccination.atMonths(9)],
          [i.vaccination.coverageNotSet, i.vaccination.atBirth],
        ],
        coverage: [[q.units.percentage(70)]],
        cohort: [[q.units.percentage(90)]],
        atMonths: COUNTS,
        atYears: COUNTS,
        efficacy: [[q.units.percentage(80)]],
        agesBetween: RANGES,
        agesOver: COUNTS,
        agesUnder: COUNTS,
        protection: [[q.units.days(180)]],
      },
      treatment: {
        share: [[q.units.percentage(50)]],
        capacity: COUNTS,
        efficacy: [[q.units.percentage(70)]],
        whileWaiting: [[0.3], [0.25]],
      },
      afterInfectious: [[q.units.days(2)], [q.units.days(1)]],
      testing: {
        everyDay: [[q.units.percentage(20)]],
        every: [[q.units.percentage(20), q.units.days(3)]],
        positivesTreatedWithEfficacy: [[q.units.percentage(80)]],
        sensitivity: [[q.units.percentage(90)]],
        specificity: [[q.units.percentage(98)]],
      },
      isolation: {
        share: [[q.units.percentage(40)]],
        cuts: [[q.units.percentage(80)]],
      },
      otherContacts: [["Market"]],
      contactReduction: [
        [i.contacts.school, q.units.percentage(100), i.window.fromTo(30, 72)],
        [i.otherContacts("Market"), q.units.percentage(50), i.window.from(10)],
      ],
      transmissionReduction: [[q.units.percentage(30), i.window.fromTo(0, 90)]],
      behaviour: eachCount((n): [string, string, number] => [q.units.percentage(40), q.units.percentage(0.5), n]),
      seasonality: [
        [0.3, 0],
        [0.25, 0.5],
      ],
      spans: {
        otherLayer: [["market"]],
        days: [
          [i.spans.names.isolation, 50, 182],
          [i.spans.layers.school, 1, 3],
        ],
        day: [[i.spans.names.treatment, 5]],
        toTheEnd: [[i.spans.days(i.spans.names.transmission_reduction, 100, 182)]],
      },
    },
    parameters: (() => {
      const p = t.parameters;
      const v = p.values;
      const c = p.calibration;
      const groups = [p.ageGroups.children, p.ageGroups.adults, p.ageGroups.elderly];
      return {
        showAll: COUNTS,
        libraryByAge: eachCount((n): [string, number] => ["60-79", n]),
        inUnit: [[q.phrases([p.libraryByAge("0-4", 7), p.libraryByAge("5-14", 7.1)]), p.libraryUnits.days]],
        values: {
          perGroup: [
            [p.ageGroups.children, "×1.5"],
            [p.ageGroups.elderly, q.units.percentage(10)],
          ],
          ofSymptomatic: [[q.units.percentage(50)]],
          ofInfectious: [[q.units.percentage(30)]],
          cv: VALUES,
          ofPeopleUnder: eachCount((n): [string, number] => [q.units.percentage(40), n]),
          ofPeopleFrom: eachCount((n): [string, number] => [q.units.percentage(20), n]),
          withVaccination: [[q.units.percentage(20), q.units.percentage(52)]],
          withVaccinationAbout: [[v.ofPeopleFrom(q.units.percentage(20), 30), q.units.percentage(52)]],
          matrix: [[q.contactSources.illustrative, [v.perGroup(groups[0], "7 / 2.5 / 0.5"), v.perGroup(groups[1], "2.5 / 9 / 1.5"), v.perGroup(groups[2], "0.5 / 1.5 / 3.5")], groups.join(" / ")]],
          layersContacts: [[0, 1, 2], [1, 2, 0], [2, 0, 1], [5, 21, 1_000_000], [21, 1_000_000, 5], [1_000_000, 5, 21]],
          layerLine: {
            household: [["×3"]],
            school: eachCount((n): [number, string] => [n, "×0.6"]),
            work: eachCount((n): [number, string] => [n, "×0.6"]),
            community: eachCount((n): [number, string] => [n, "×0.3"]),
          },
          parts: [[[v.layerLine.household("×3"), v.layerLine.school(30, "×0.6"), v.layerLine.work(16, "×0.6"), v.layerLine.community(20, "×0.3")]]],
          schoolAndWorkAges: [[6, 22, 18, 65], [5, 17, 16, 60]],
          birthsAndDeaths: eachCount((n): [number, string] => [n, q.units["per 1,000 per year"](7.9)]),
          replicatesUnused: COUNTS,
          needed: [[p.solvers.abm]],
          fittedBy: [
            [q.fit.attack_rate(q.units.percentage(30)), p.levers.beta],
            [q.fit.peak_infections(q.units.people(500)), p.levers.network_beta],
          ],
        },
        calibration: {
          counts: [
            [4, p.periods.weeks, c.series.cases, c.total.cases(4512)],
            [12, p.periods.days, c.series.deaths, c.total.deaths(107)],
            [52, p.periods.ofDaysPlural(3), c.series.both, c.total.both(4512, 107)],
          ],
          countsFrom: [
            [20, p.periods.weeks, c.series.cases, 0, c.total.cases(4512)],
            [52, p.periods.ofDaysPlural(3), c.series.both, 14, c.total.both(4512, 107)],
          ],
          total: {
            cases: COUNTS,
            deaths: COUNTS,
            both: [...eachCount((n): [number, number] => [n, 107]), ...eachCount((n): [number, number] => [4512, n])],
          },
          infectionsReported: [[q.units.percentage(30)]],
          caseDelay: VALUES,
          deathsReported: [[q.units.percentage(80)]],
          deathDelay: VALUES,
          alsoFitted: [
            [c.countsFrom(20, p.periods.weeks, c.series.cases, 0, c.total.cases(4512)), [c.fitted.seed]],
            [q.phrases([c.counts(12, p.periods.weeks, c.series.deaths, c.total.deaths(107)), c.deathDelay(12)]), [c.fitted.reporting_rate, c.fitted.death_delay]],
          ],
        },
        periods: { ofDays: COUNTS, ofDaysPlural: COUNTS },
        populationAndScale: [...eachCount((n): [number, number] => [n, 200]), ...eachCount((n): [number, number] => [2_000_000, n])],
        ranAs: [[p.solvers.ode], [p.solvers.abm]],
      };
    })(),
    data: (() => {
      const d = t.data;
      // a calibration's counts: 4 to 400 of them (CALIBRATION_POINTS)
      const counts: [[number], ...[number][]] = [[4], [12], [52], [400]];
      return {
        values: {
          treatment_capacity: VALUES,
          applied_treatment_capacity: VALUES,
          uhc_coverage: VALUES,
          applied_to_ages_under: VALUES,
          tb_incidence: VALUES,
          malaria_incidence: VALUES,
          diabetes_prevalence: VALUES,
        },
        vaccineCoverage: [[d.vaccines.mcv1], [d.vaccines.bcg], [d.vaccines.yfv]],
        fittedTo: [
          [d.levers.beta, q.fitTargets.attack_rate],
          [d.levers.network_beta, q.fitTargets.peak_day],
          [d.levers.behavior_response, q.fitTargets.peak_infections],
        ],
        fromLiterature: [[q.parameterLabels.infectious_days], [q.parameterLabels.r0]],
        fromWeb: [[q.parameterLabels.past_infection], [q.parameterLabels.incubation_days]],
        inLayer: [[d.interventions.contact_reduction, d.layers.school], [d.interventions.contact_reduction, d.layers.work]],
        fit: { peopleAndAgents: [...eachCount((n): [number, number] => [n, 500]), ...eachCount((n): [number, number] => [5000, n])] },
        calibration: {
          counts,
          countsOfCases: counts,
          countsOfDeaths: counts,
          caseDelay: VALUES,
          caseDelaySpread: [...eachCount((n): [number, number] => [n, 2.4]), [1.5, 2.4], ...eachCount((n): [number, number] => [6, n])],
          deathDelaySpread: [...eachCount((n): [number, number] => [n, 4]), [1.5, 4], ...eachCount((n): [number, number] => [12, n])],
          every: [[2], [3], [14], [31]],
          fromDay: [[0], [14]],
        },
        literature: { heading: [[t.names.diseases.measles], [t.names.diseases.covid19], [t.names.diseases.rsv]] },
        references: {
          count: COUNTS,
          consensusFrom: [["[pubmed.ncbi.nlm.nih.gov]"]],
          withRange: [
            [q.units.days(10), q.ranges.days(7, 21)],
            [q.units.percentage(10), q.ranges.percentage(8, 11)],
          ],
          withMetric: [
            ["CFR", q.units.percentage(10)],
            ["IFR", q.ranges.percentage(0.1, 0.3)],
          ],
        },
      };
    })(),
    charts: (() => {
      const c = t.charts;
      const d = c.diagram;
      const closed = i.spans.days(i.spans.names.contact_reduction, 40, 82);
      const isolation = i.spans.toTheEnd(i.spans.day(i.spans.names.isolation, 60));
      // the replicates drawn faint, two or more (NARROW_COUNTS); a total above them
      const drawn: [[number], ...[number][]] = [[2], [3], [10], [21]];
      const ofTotal: [[number, number], ...[number, number][]] = [[3, 30], [2, 10], [5, 21]];
      return {
        day: [[12], [0]],
        readout: [
          [c.lines.n_infected, "1.2k"],
          [c.lines.rt, "1.25"],
        ],
        age: [["0-17"], ["65+"]],
        ageGroup: [[1], [3]],
        ageGroups: [[1, 2], [3, 4]],
        replicate: [[1], [3]],
        replicates: { each: drawn, eachOf: ofTotal, eachWithDiedOut: drawn, eachOfWithDiedOut: ofTotal },
        band: { replicates: COUNTS },
        reference: { beds: COUNTS, aboveTheChart: [[c.reference.beds(2800)]] },
        shaded: [[[closed]], [[closed, isolation]]],
        moreViews: [[`[${q.names([c.views.compartments, c.views.incidence, c.modelDiagram])}]`]],
        rt: {
          run: [[2], [12]],
          runBecause: [
            [2, c.rt.missing.agents],
            [3, c.rt.missing.measures],
            [4, c.rt.missing.long],
          ],
          thisRunBecause: [[c.rt.missing.agents], [c.rt.missing.measures], [c.rt.missing.long]],
        },
        compare: {
          figure: [
            [c.compareViews.infected, q.names([t.common.run(1), t.common.run(2)])],
            [c.compareViews.averted, q.names([c.compare.against(2, 1), c.compare.against(3, 1)])],
          ],
          against: [[2, 1], [5, 3]],
          measureOfRun: [
            [2, closed],
            [3, isolation],
          ],
          averted: eachCount((n) => [7, 4, n]),
          avertedShare: eachCount((n) => [7, 4, n, "30.0"]),
          more: eachCount((n) => [7, 4, n]),
          moreShare: eachCount((n) => [7, 4, n, "20.0"]),
        },
        byAge: {
          share: [["97.4"], ["103.0"]],
          note: { overHundred: [[c.byAge.note.people]], ofShownReplicate: [[c.byAge.note.people], [c.byAge.note.overHundred(c.byAge.note.people)]] },
        },
        diagram: {
          statesLabel: [[q.names([d.states.S, d.states.E, d.states.I, d.states.R])]],
          transition: [
            [d.flows.waning, d.states.R, d.states.S, "[200 days]"],
            [d.flows.infection, d.states.S, d.states.E, "[91 per year × I]"],
          ],
        },
        card: {
          coldStart: [[t.activity.seconds(4)], [t.activity.minutes(1.8)]],
          withCoverage: [
            [t.parameters.interventionTypes.vaccine, 80],
            [t.parameters.interventionTypes.treatment, 50],
          ],
          repairs: COUNTS,
          dataSources: COUNTS,
        },
      };
    })(),
    results: (() => {
      const r = t.results;
      const p = r.posterior;
      const f = r.fit;
      const share = t.charts.byAge.share;
      // people per agent: more than one (runScale is empty at one or less), which may round to one
      const perAgent: [[number], ...[number][]] = [[1], [1.5], [2], [5900], [1_000_000]];
      // a run's replicates, two to a hundred (n_replicates: a summary needs two)
      const replicates: [[number], ...[number][]] = [[2], [3], [10], [100]];
      // a fit's band: 95% of 50 to 200 simulations (epichat/sim/replicates.py POSTERIOR_LEVEL and POSTERIOR_LEAST, calibrate.py POSTERIOR_RUNS)
      const plain: [[number, number, string], ...[number, number, string][]] = [
        [95, 200, p.of.r0],
        [95, 50, p.of.r0AndSeed],
      ];
      const held: [[number, number, string, string], ...[number, number, string, string][]] = [
        [95, 200, p.of.r0, p.held.start_day],
        [95, 50, p.of.r0AndSeed, p.held.death_delay],
        [95, 200, p.of.r0AndSeed, p.held.both],
      ];
      const r0 = f.r0Interval(1.81, 1.78, 1.84);
      const percentage = t.quantities.units.percentage;
      const series = t.parameters.calibration.series;
      const periods = t.parameters.periods;
      return {
        range: [["68", "73"], ["31,267", "35,245"], [share("71.4"), share("74.4")]],
        steps: perAgent,
        onDay: [[45], [0]],
        scale: perAgent,
        replicates: {
          mean: replicates,
          median: replicates,
          allDiedOut: replicates,
          oneTookOff: [[1, 2], [2, 3], [99, 100]],
          someDiedOut: [[1, 3, 2], [2, 5, 3], [40, 100, 60]],
        },
        posterior: {
          note: { plain, approximate: plain, held, approximateHeld: held },
          brackets: { plain, approximate: plain, held, approximateHeld: held },
        },
        fit: {
          perPeriod: [[f.series.cases, periods.week], [f.series.deaths, periods.day], [f.series.cases, periods.ofDays(3)]],
          figure: [[f.series.cases, periods.week], [f.series.deaths, periods.ofDays(3)]],
          sentence: [[f.text(r0, 12, periods.weeks, series.cases)], [f.textAlso(f.r0(2.4), 52, periods.days, series.both, [f.also.seed(percentage(0.052)), f.also.start(14)])]],
          r0: [[1.81], [0.92], [12]],
          r0Interval: [[1.81, 1.78, 1.84], [0.92, 0.85, 1.1]],
          text: [
            [r0, 12, periods.weeks, series.cases],
            [f.r0(2.4), 4, periods.days, series.deaths],
            [r0, 52, periods.ofDaysPlural(3), series.both],
          ],
          textAlso: [
            [r0, 12, periods.weeks, series.cases, [f.also.reportingRate(percentage(30))]],
            [r0, 52, periods.weeks, series.cases, [f.also.reportingRate(percentage(30)), f.also.seed(percentage(0.052)), f.also.start(14)]],
            [f.r0(2.4), 20, periods.weeks, series.both, [f.also.start(14), f.also.deathDelay(13.6)]],
          ],
          also: {
            reportingRate: [[percentage(30)], [percentage(4.5)]],
            seed: [[percentage(0.052)], [percentage(1)]],
            start: [[14], [0]],
            deathDelay: VALUES,
          },
        },
      };
    })(),
    report: (() => {
      const r = t.report.results;
      const run = t.common.run;
      const share = t.charts.byAge.share;
      const range = t.results.range;
      const spans = t.interventions.spans;
      const measure = (k: number, from: number, to: number) => t.charts.compare.measureOfRun(k, spans.days(spans.names.vaccine, from, to));
      // runs stored before 7 December 2026, as the language writes the date
      const date = longDate(t.locale, new Date(Date.UTC(2026, 11, 7)));
      // runs named in a list: one, two, three
      const runs: [[string[]], ...[string[]][]] = [[[run(1)]], [[run(1), run(3)]], [[run(2), run(4), run(5)]]];
      // a run and the names in a list of the same sentence are among each other in a report ("Run 1: … for Run 1"); the examples
      // name them apart, as the check that each text given is written once needs
      const measles = t.names.diseases.measles;
      const kenya = t.names.countries.KEN;
      const area = t.quantities.population.areaIn("Example County", kenya);
      const units = t.quantities.units;
      const percentage = units.percentage;
      return {
        // (a list of one is the name alone, in every language)
        list: [[[run(1), run(3)]], [[run(2), run(4), run(5)]]],
        title: {
          in: [[measles, kenya], [measles, area], [t.names.diseases.covid19, t.names.countries.ITA]],
          model: [[measles, "SIR", units.years(1)], [t.report.title.unnamed, "SEIR", units.days(182)]],
          modelIn: [[measles, kenya, "SIR", units.years(1)], [measles, area, "SEIRS", units.years(2)]],
          library: [[t.names.diseases.covid19, units.days(182)]],
          libraryIn: [[t.names.diseases.covid19, t.names.countries.ITA, units.days(182)], [measles, area, units.years(1)]],
        },
        // a report's version, and the day it was written
        subtitle: [[1, longDate(t.locale, new Date(Date.UTC(2026, 9, 9)))], [3, longDate(t.locale, new Date(Date.UTC(2026, 11, 18)))]],
        modelled: {
          approx: [["2.5"], ["14"]],
          ofRun: [[run(1), units.people(500_000)], [run(3), t.report.modelled.notSet]],
          // what was asked for, what the search reached, in its runs: 1 to 8
          fitted: [
            [t.quantities.fit.attack_rate(percentage(40)), percentage(39.6), 1],
            [t.quantities.fit.attack_rate(percentage(40)), percentage(39.6), 2],
            [t.quantities.fit.peak_day("60"), "61", 5],
            [t.quantities.fit.peak_infections(units.people(500)), units.people(512), 8],
          ],
          calibrated: [[t.results.fit.text(t.results.fit.r0(1.81), 12, t.parameters.periods.weeks, t.parameters.calibration.series.cases), run(2)]],
        },
        structure: {
          diagram: [[run(1)], [run(3)]],
          diagramBirths: [[run(1)], [run(3)]],
          table: [[run(1)], [run(3)]],
        },
        appendix: {
          // initial cases that ran as something else: the agents and the people they stand for in each plural class, never the same number twice
          seedRanAs: [
            [units.people(20), 1, 1_170],
            [units.people(3_000), 3, 3_510],
            [units.people(0.4), 0, 2],
            [units.people(7), 2, 1],
            [units.people(50_000_000), 1_000_000, 50_000_021],
            [units.people(40), 21, 1_000_000],
          ],
          version: [["4.0.0", run(1)], ["4.0.1", t.quantities.names([run(2), run(3)])]],
        },
        renderers: {
          figure: [[r.infected.alone], [r.cumulative.caption]],
          diagram: [[t.report.structure.diagram(run(2))], [t.report.structure.diagramBirths(run(1))]],
        },
        results: {
          withRange: [[t.charts.day(42), range("38", "47")], ["950", range("800", "1,100")], [share("41.0"), range(share("39.0"), share("43.0"))]],
          soFar: [[t.charts.day(40)], ["900"], [share("40.0")], [r.withRange("950", range("800", "1,100"))]],
          difference: {
            caption: [[run(1)], [run(5)]],
            captionBare: [[run(1)], [run(5)]],
            // the peak a day or more later or earlier: the same day is sameDay
            later: [[1], [2], [5], [21], [1_000_000]],
            earlier: [[1], [2], [5], [21], [1_000_000]],
            share: [["−2,938", "−19.7"], ["+1,200", "+4.0"], ["+1,995", "+39900.0"]],
            points: [["−151", "−0.3"], ["+2,000", "+4.0"]],
          },
          warningOn: [[run(1), t.report.checks.cfr_out_of_range], [run(6), t.report.checks.sub_person_rebound], [run(2), t.report.checks.early_fadeout.nobody]],
          endedEarly: runs,
          olderRuns: [[[run(1)], date], [[run(1), run(2)], date]],
          posterior: [[run(1), t.results.posterior.brackets.plain(95, 200, t.results.posterior.of.r0)], [run(3), t.results.posterior.brackets.held(95, 50, t.results.posterior.of.r0AndSeed, t.results.posterior.held.start_day)]],
          medians: runs,
          mediansAndMeans: [[[run(2), run(3)], [run(1)], date], [[run(4)], [run(2), run(3)], date]],
          // a run's replicates, three to a hundred, of which one to all but one died out
          diedOut: [[run(1), 1, 5], [run(2), 2, 10], [run(3), 21, 100], [run(4), 99, 100]],
          allDiedOut: [[run(1), 2], [run(2), 5], [run(3), 100]],
          noCurve: [[run(2)]],
          infected: { withShaded: [[r.shaded([measure(2, 20, 60)])], [r.shaded([measure(2, 20, 60), measure(3, 0, 90)])]] },
          band: {
            replicates: [[[r.band.ofRun(run(1), 3)]], [[r.band.ofRun(run(1), 3), r.band.ofRunTookOff(run(2), 2), r.band.ofRunUncounted(run(3))]]],
            replicatesOf: [[[run(1)], [r.band.ofRun(run(2), 3)]], [[run(1), run(3)], [r.band.ofRun(run(2), 3), r.band.ofRunTookOff(run(4), 21)]]],
            ofRun: [[run(1), 2], [run(2), 3], [run(3), 100]],
            ofRunTookOff: [[run(1), 2], [run(2), 21], [run(3), 99]],
            ofRunUncounted: [[run(1)]],
            fit: [[run(1), 200], [run(2), 50]],
            fitUncounted: [[run(1)]],
            fits: [[[run(1), run(2)]], [[run(1), run(3), run(4)]]],
          },
          shaded: [[[measure(2, 20, 60)]], [[measure(2, 20, 60), measure(3, 0, 90)]]],
          calibration: {
            caption: [[run(1), t.parameters.calibration.series.cases], [run(2), t.parameters.calibration.series.deaths]],
            captionBand: [[run(1), t.parameters.calibration.series.cases], [run(2), t.parameters.calibration.series.deaths]],
          },
          byAge: { caption: [[run(1)], [run(3)]], figure: [[run(1)], [run(3)]] },
        },
      };
    })(),
    notes: (() => {
      const n = t.notes;
      const percentage = t.quantities.units.percentage;
      const disease = t.names.diseasesInText;
      // the sources the database gives for these ranges (data/disease_db.json), as the warnings cite them
      const pubmed = "https://pubmed.ncbi.nlm.nih.gov/28757186/";
      const cdc = "https://www.cdc.gov/pertussis/hcp/clinical-overview/index.html";
      const pmc = "https://pmc.ncbi.nlm.nih.gov/articles/PMC8403749/";
      // a count in each plural class, then a run's own numbers; each sentence of a warning is an entry of its own
      const makes4 = (inFirst: string): [[number, string, number, number], ...[number, string, number, number][]] => [[70, inFirst, 1, 2], ...eachCount((c): [number, string, number, number] => [c, inFirst, c, c])];
      const makes3 = (inFirst: string): [[number, string, number], ...[number, string, number][]] => [[30, inFirst, 1], ...eachCount((c): [number, string, number] => [c, inFirst, c])];
      const rise: [[number, string, number], ...[number, string, number][]] = [[15_900, percentage(0.16), 10_000_000], ...eachCount((c): [number, string, number] => [c, percentage(0.021), c])];
      return {
        sentences: [[[n.keptBeta.reference(9, 6.75), n.keptBeta.referenceLost("9"), n.keptBeta.setByReference]], [[n.fitEnded.calibration(t.results.fit.r0(2.4)), n.fitEnded.calibrationAgain]]],
        literature: {
          r0: [["2.5", disease.measles, "12–18", pubmed]],
          infectiousPeriod: [["10", disease.pertussis, "21–35", cdc]],
          incubationPeriod: [["30", disease.pertussis, "4–21", cdc]],
          fatalityPercent: [["5", disease.pertussis, "0.67–0.8", cdc]],
          fatalityShare: [["0.2", disease.measles, "0.005–0.06", pubmed]],
          contacts: [["25", disease.pertussis, "1–19", cdc]],
          immunityDuration: [["100", disease.pertussis, "1460–7300", cdc]],
          asymptomaticPercent: [["0.1", disease.covid19, "20–44", pmc]],
          asymptomaticFraction: [["0.9", disease.mumps, "0.15–0.66", pmc]],
          asymptomaticInUnit: [["0.9", disease.mumps, "15–66", "per 100 infections", pmc]],
        },
        seedAbove: {
          fitted: [[100], ...COUNTS],
          // a period of 2 to 31 days other than a week (CALIBRATION_PERIOD_DAYS)
          inFirst: { days: [[3], [2], [14], [31]] },
          makes: {
            atRate: { first: makes4(n.seedAbove.inFirst.week), aboveZero: makes4(n.seedAbove.inFirst.days(3)) },
            allReported: { first: makes3(n.seedAbove.inFirst.day), aboveZero: makes3(n.seedAbove.inFirst.week) },
            rateFitted: { first: makes3(n.seedAbove.inFirst.days(3)), aboveZero: makes3(n.seedAbove.inFirst.day) },
          },
        },
        turn: {
          rise: { atRate: { someImmune: rise, noneImmune: rise }, allReported: { someImmune: rise, noneImmune: rise } },
          turnsDown: [[percentage(0.16), "1.00", 437], ...eachCount((c): [string, string, number] => [percentage(0.021), "1.00", c])],
          climb: {
            week: [[10, 160, 14], ...eachCount((c): [number, number, number] => [c, c, c])],
            // a period of 8 to 31 days read as it is
            perDays: [[10, 160, 14, 28], ...eachCount((c): [number, number, number, number] => [c, c, 14, c])],
            // 2 to 4 shorter periods added up to 8 to 12 days
            addedUp: [[12, 60, 9, 3, 18], [5, 45, 8, 4, 16], ...eachCount((c): [number, number, number, number, number] => [c, c, 10, 2, c])],
          },
        },
        rate: {
          end: {
            underTwoSpans: [[8], [9], [10], [12]],
            lastTwoWeeks: [[percentage(63)]],
            lastTwoSpans: [[8, percentage(64)], [9, percentage(61)], [12, percentage(0.5)]],
            lastTwo: [[percentage(73)]],
          },
        },
        late: {
          treatment: [[12, 10], [1, 1], [2, 1.5], [365, 180]],
          isolation: [[10, 10], [1, 1], [2, 1.5], [365, 180]],
        },
        keptBeta: {
          reference: [[12, 9.6], [1, 2]],
          web: [[3, 4.29], [2, 1]],
          referenceLost: [["9"]],
          webLost: [["2"]],
        },
        fitEnded: {
          fit: [[t.quantities.fit.attack_rate(percentage(40)), n.fitEnded.levers.beta, 30.2], ...eachCount((c): [string, string, number] => [t.quantities.fit.attack_rate(percentage(25)), n.fitEnded.levers.behavior_response, c])],
          calibration: [[t.results.fit.r0Interval(14.2, 13.6, 14.8)], [t.results.fit.r0(2.4)]],
        },
        areaLarger: [["Banadir and Lower Shabelle", 30_000_000, t.names.countries.SOM, 19_000_000], ...eachCount((c): [string, number, string, number] => ["Example County", c, t.names.countries.KEN, c])],
        noMatrix: { backToDefault: COUNTRIES },
        fit: (() => {
          const f = n.fit;
          const o = f.options;
          const s = f.settings;
          const names = f.edge.names;
          // a share of the mean count away, with the options a fit gives each series: for the cases none, one or two; for the
          // deaths the shares, with a shift in time unless the cases are fitted beside them
          type Far = [[string, string[]], ...[string, string[]][]];
          const farCases: Far = [[percentage(80), [o.seedOrStart, o.reportingRate]], [percentage(70), []], [percentage(210), [o.seedOrStart]], [percentage(64), [o.reportingRate]]];
          const farDeaths: Far = [[percentage(77), [o.deathShares]], [percentage(90), [o.seedOrStart, o.deathShares]]];
          const away: [[string], ...[string][]] = [[percentage(210)], [percentage(2100)]];
          // the first periods left out: one period of 2 to 31 days but 7, or two or more periods
          const leftOut = {
            ofDays: [[3], [2], [14], [31]] as [[number], ...[number][]],
            days: [[2], [3], [21]] as [[number], ...[number][]],
            weeks: [[2], [3]] as [[number], ...[number][]],
            ofDaysPlural: [[2, 3], [3, 14], [4, 31]] as [[number, number], ...[number, number][]],
          };
          // a delay in days to one decimal, in each plural class, with a spread
          const delays: [[number, number], ...[number, number][]] = [[13.6, 6.8], ...eachCount((d): [number, number] => [d, 0.5]), [1.5, 0.8]];
          const settings: [[string[]], ...[string[]][]] = [[[s.infectiousPeriod]], [[s.infectiousPeriod, s.reportingRate]], [[s.infectiousPeriod, s.deathShare]], [[s.infectiousPeriod, s.reportingRate, s.deathShare]]];
          return {
            far: { counts: [...farCases, ...farDeaths], caseCounts: farCases, deathCounts: [farDeaths[0]] },
            away: { counts: away, caseCounts: away, deathCounts: away },
            consider: [[[o.seedOrStart, o.reportingRate]], [[o.deathShares]], [[o.seedOrStart]], [[o.reportingRate]], [[o.seedOrStart, o.deathShares]]],
            leftOut: { cases: leftOut, deaths: leftOut },
            caseDelay: { mean: VALUES, spread: delays },
            deaths: {
              takenReported: { infections: [[percentage(30)], [percentage(4.5)]], symptomatic: [[percentage(30)], [percentage(4.5)]] },
              delayFitted: { mean: VALUES, spread: delays },
              delaySet: { mean: VALUES, spread: delays },
            },
            rateFloor: { besideDeaths: [[percentage(0.1)], [percentage(0.2)]], alone: [[percentage(0.1)], [percentage(0.2)]] },
            r0Top: [[30, 1.5], [12.5, 2.04]],
            edge: { text: [[[names.seed]], [[names.r0, names.reporting_rate]], [[names.r0]], [[names.r0, names.reporting_rate, names.seed]]] },
            startSearchCut: { counted: [[12, 40], [2, 1], [25, 114]], uncounted: [[40], [0]] },
            rateFitted: { withInterval: [[percentage(12), percentage(40)], [percentage(0.3), percentage(1.5)]] },
            immune: { plain: [[2.4, 1.2], [30, 1.5]], withInterval: [[2.4, 1.2, 1.1, 1.3], [15, 0.75, 0.7, 0.8]] },
            seedRaised: [[percentage(0.0021), percentage(0.005)]],
            generation: VALUES,
            normal: { widened: COUNTS, notCovered: settings },
            sampler: { notCovered: settings },
          };
        })(),
      };
    })(),
    profile: {
      memory: {
        // the memories in the list, one to 30 (MEMORY_CAP): the question shows only when there is one
        forgetAll: [[1], [2], [5], [21], [30]],
        addedByAssistant: [[longDate(t.locale, new Date(Date.UTC(2026, 9, 9)))]],
        addedByYou: [[longDate(t.locale, new Date(Date.UTC(2026, 9, 9)))]],
      },
    },
    firstSteps: {
      signedInNotYou: [[email, `[${t.common.signOut}]`]],
      signedInAs: [[email]],
    },
    tutorial: {
      // each card that names a part of the screen, with that part's label in this language, as the tutorial gives it
      // (lib/tutorial/steps.ts); the cast cannot see a card left out, the catalogue test can
      cards: Object.fromEntries(Object.entries(CARD_LABELS).map(([key, labels]) => [key, [labels(t)]])) as unknown as Examples["tutorial"]["cards"],
      band: { step: [[1, TUTORIAL_LAST_STEP], [5, TUTORIAL_LAST_STEP], [TUTORIAL_LAST_STEP - 1, TUTORIAL_LAST_STEP]] },
    },
    signIn: {
      about: [
        [s.openToAnyone, `[${s.privacyNotice}]`, `[${s.termsOfUse}]`],
        [s.openToInstitutions, `[${s.privacyNotice}]`, `[${s.termsOfUse}]`],
      ],
      questions: [[email]],
      ifMistakenWriteTo: [
        [s.unconfirmedAccount, email],
        [s.ineligibleAccount, email],
      ],
      ifMistakenWriteToTeam: [[s.unconfirmedAccount], [s.ineligibleAccount]],
      codeSentTo: [[email]],
      codeSentIfAccount: [[email]],
      codeArrives: [[s.codeSentTo(email)], [s.codeSentIfAccount(email)]],
      resendCodeIn: COUNTS,
      passwordRules: { length: COUNTS },
      useDomain: [["example.org"]],
    },
    problems: {
      // the search service's own codes, as they come (lib/chat/runTurn.ts)
      webError: [["max_uses_exceeded"], ["too_many_requests"], ["url_not_accessible"]],
      limits: { daily: [[40], ...COUNTS] },
      routes: { memoryFull: [[30], ...COUNTS] },
    },
  };
}

/** The English examples. */
export const EXAMPLES: Examples = examplesFor(en);
