import { commaInt } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

// A run is named as the Runs section names it ("第 3 次运行", common.run). "runs" for a run's replicates is 次重复; for the
// simulations behind a fit's band, 次模拟 (glossary: run).
const list = (items: string[]) => new Intl.ListFormat("zh-Hans", { type: "conjunction" }).format(items);

export const report: Catalogue["report"] = {
  list,
  results: {
    caption: "各次运行的结果",
    columns: {
      run: "运行",
      peakDay: "高峰日",
      peakInfected: "高峰感染人数",
      attackRate: "罹患率",
      perPerson: "人均感染次数",
      someAgain: "罹患率（可再次感染时为人均感染次数）",
      deaths: "因病死亡",
      hospital: "住院人数高峰",
      icu: "重症监护人数高峰",
      delivered: {
        vaccine: "接种剂次",
        treatment: "治疗人次",
        testing: "检测次数",
        cured_testing: "检测阳性后治愈",
        isolation: "隔离人数",
      },
    },
    withRange: (value: string, range: string) => `${value}（${range}）`,
    soFar: (value: string) => `${value}（迄今）`,
    difference: {
      caption: (run: string) => `与${run}的差异`,
      captionBare: (run: string) => `与${run}（无干预措施）的差异`,
      columns: { run: "运行", peakDay: "高峰日", peakInfected: "高峰感染人数", infections: "感染人数", deaths: "因病死亡" },
      sameDay: "同一天",
      later: (shift: number) => `+${commaInt(shift)} 天`,
      earlier: (shift: number) => `−${commaInt(shift)} 天`,
      noChange: "无变化",
      share: (change: string, share: string) => `${change}（${share}%）`,
      points: (change: string, points: string) => `${change}（罹患率 ${points} 个百分点）`,
    },
    warningOn: (run: string, check: string) => `${run}的警告：${check}。`,
    endedEarly: (runs: string[]) => `${list(runs)}在疫情结束之前就已结束：标有“迄今”的数字并非最终结果。`,
    olderRuns: (runs: string[], date: string) => `${list(runs)}：高峰和曲线只计传染期感染者（${date}之前的运行）；其他运行计入所有感染者，包括暴露者。`,
    posterior: (run: string, brackets: string) => `${run}：${brackets}。`,
    medians: (runs: string[]) => `${list(runs)}：每个数字是该次运行中暴发起来的各次重复的中位数，括号内为最低值和最高值。图中绘制的是居中的那次重复。`,
    mediansAndMeans: (runs: string[], means: string[], date: string) =>
      `${list(runs)}：每个数字是该次运行中暴发起来的各次重复的中位数（${list(means)}保存于${date}之前，为全部重复的均值），括号内为最低值和最高值。图中绘制的是居中的那次重复。`,
    diedOut: (run: string, died: number, replicates: number) => `${run}：${commaInt(replicates)} 次重复中有 ${commaInt(died)} 次过早消亡，未计入其数字和曲线。`,
    allDiedOut: (run: string, replicates: number) => `${run}：${commaInt(replicates)} 次重复中 ${commaInt(replicates)} 次都过早消亡。`,
    noCurve: (run: string) => `${run}的曲线不可用。`,
    day: "天",
    infected: {
      alone: "各次运行的感染人数随时间的变化",
      first: "各次运行的感染人数随时间的变化。",
      withShaded: (shaded: string) => `各次运行的感染人数随时间的变化。${shaded}`,
      axis: "感染人数",
    },
    band: {
      replicates: (whose: string[]) => `阴影带为${list(whose)}的第 10 至第 90 百分位数。`,
      replicatesOf: (runs: string[], whose: string[]) => `${list(runs)}的阴影带为${list(whose)}的第 10 至第 90 百分位数。`,
      ofRun: (run: string, replicates: number) => `${run}的 ${commaInt(replicates)} 次重复`,
      ofRunTookOff: (run: string, replicates: number) => `${run}中暴发起来的 ${commaInt(replicates)} 次重复`,
      ofRunUncounted: (run: string) => `${run}的各次重复`,
      fit: (run: string, runs: number) => `${run}的阴影带包含在拟合计数所允许的取值下 95% 的曲线（${commaInt(runs)} 次模拟），其他所有取值保持不变。`,
      fitUncounted: (run: string) => `${run}的阴影带包含在拟合计数所允许的取值下 95% 的曲线，其他所有取值保持不变。`,
      fits: (runs: string[]) => `${list(runs)}的阴影带包含每次运行在拟合计数所允许的取值下 95% 的曲线，其他所有取值保持不变。`,
    },
    cumulative: {
      caption: "各次运行的累计感染。对于人口和模型相同的两次运行，某一天两条线之间的差距就是截至当天避免的感染数。",
      axis: "累计感染",
    },
    rt: {
      caption: "有效再生数随时间的变化（Starsim 的 Rt）：在当时的措施和仍为易感者的人口比例下，一个病例在当天传染的人数。Rt 高于 1 时感染上升，低于 1 时感染下降。",
      missing: "并非每次运行都有：接触只能以个体方式模拟的运行（包括家庭、学校和工作场所）、有治疗、检测或隔离的运行、分组众多的模型的长时间运行，以及在加入此图之前完成的运行都没有 Rt。",
      axis: "有效再生数（Rt）",
      level: "Rt = 1",
    },
    shaded: (spans: string[]) => `阴影：${spans.join("；")}。`,
    calibration: {
      caption: (run: string, series: string) => `${run}：${series}与拟合模型。`,
      captionBand: (run: string, series: string) => `${run}：${series}与拟合模型，阴影为拟合曲线的 95% 范围（单个计数的离散程度更大）。`,
    },
    byAge: {
      caption: (run: string) => `${run}按年龄组的结果。`,
      figure: (run: string) => `${run}：各年龄组每天的新发感染。`,
      axis: "每天新发感染",
    },
  },
  checks: {
    early_fadeout: { nobody: "没有产生任何初始感染", diedOut: "暴发过早消亡" },
    instant_peak: "高峰就是初始感染本身",
    sub_person_rebound: "感染人数降到一人以下后又回升",
    cfr_out_of_range: "病死率超出文献范围",
  },
};
