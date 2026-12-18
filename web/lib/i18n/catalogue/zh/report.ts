import { commaInt } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

// A run is named as the Runs section names it ("第 3 次运行", common.run). "runs" for a run's replicates is 次重复; for the
// simulations behind a fit's band, 次模拟 (glossary: run).
const list = (items: string[]) => new Intl.ListFormat("zh-Hans", { type: "conjunction" }).format(items);
/** A caption as a sentence: with its own full stop, or one added. */
const closed = (caption: string) => (/[。.！？!?]$/.test(caption) ? caption : `${caption}。`);

export const report: Catalogue["report"] = {
  list,
  sections: {
    summary: "摘要",
    results: "主要结果",
    meaning: "结果解读",
    modelled: "模拟内容",
    decisions: "所做决定",
    limitations: "局限性与假设",
    next_steps: "建议的后续步骤",
    appendix: "附录",
  },
  // the place in brackets after the disease, as a title reads "麻疹（肯尼亚）"
  title: {
    in: (disease: string, place: string) => `${disease}（${place}）`,
    model: (disease: string, model: string, duration: string) => `${disease}，${model} 模型，${duration}`,
    modelIn: (disease: string, place: string, model: string, duration: string) => `${disease}（${place}），${model} 模型，${duration}`,
    library: (disease: string, duration: string) => `${disease}，Starsim 模型库中的模型，${duration}`,
    libraryIn: (disease: string, place: string, duration: string) => `${disease}（${place}），Starsim 模型库中的模型，${duration}`,
    unnamed: "疫情",
  },
  subtitle: (version: number, date: string) => `EpiChat 报告 · 第 ${version} 版 · ${date}`,
  modelled: {
    notNamed: "未指定",
    notSet: "未设定",
    r0: "R₀",
    approx: (value: string) => `${value}（近似值）`,
    userSet: "由用户设定",
    ofRun: (run: string, value: string) => `${run}：${value}`,
    fitted: (target: string, reached: string, runs: number) => `${target}（经 ${commaInt(runs)} 次模拟达到 ${reached}）`,
    calibrated: (fit: string, run: string) => `${fit}（${run}）`,
    sources: {
      caption: "数据来源",
      columns: { source: "来源", field: "指标", value: "取值", citation: "参考文献" },
      literature: "文献",
      web: "网络来源",
    },
    noData: "未获取任何真实数据；所有取值均为用户设定的值、文献值或假设。",
    noDataWeb: "未获取任何真实数据；所有取值均为用户设定的值、经用户确认的网络来源值、文献值或假设。",
  },
  structure: {
    diagram: (run: string) =>
      `模型图（${run}）：一个人所经历的各个状态，依据 Starsim 自身给出的模型图绘制。虚线表示传播。疫苗接种和治疗等措施作用于这些箭头，图中未画出。`,
    diagramBirths: (run: string) =>
      `模型图（${run}）：一个人所经历的各个状态，依据 Starsim 自身给出的模型图绘制。虚线表示传播。疫苗接种和治疗等措施作用于这些箭头，图中未画出；出生以及每个状态都会发生的其他原因死亡也未画出。`,
    table: (run: string) =>
      `模型结构（${run}）：状态之间的每种转换，以及 Starsim 给出的速率或持续时间。疫苗接种和治疗等措施作用于这些转换，已在上文列出。`,
    columns: { transition: "转换", from: "起始状态", to: "目标状态", rate: "速率或持续时间" },
  },
  appendix: {
    parameters: { caption: "实际参数", parameter: "参数" },
    seedRanAs: (asked: string, agents: number, people: number) => `设定为 ${asked}；实际以 ${commaInt(agents)} 个个体运行，约合 ${commaInt(people)} 人`,
    repairs: { caption: "修正", columns: { run: "运行", attempt: "尝试", error: "错误", changes: "修改" } },
    literature: { caption: "文献参数", status: "状态", source: "共识来源", ok: "共识值" },
    version: (version: string, runs: string) => `${version}（${runs}）`,
    notRecorded: "未记录",
    format: "报告格式",
  },
  decisions: { none: "对话中没有记录任何决定。" },
  renderers: {
    setting: "项目",
    value: "取值",
    figure: (caption: string) => `图：${closed(caption)}图表见本报告的 HTML 和 PDF 版本。`,
    diagram: (caption: string) => `示意图：${closed(caption)}图形见本报告的 HTML、Word 和 PDF 版本。`,
  },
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
      hospital: "高峰住院人数",
      icu: "高峰重症监护人数",
      delivered: {
        vaccine: "接种剂次",
        treatment: "治疗人次",
        testing: "检测次数",
        cured_testing: "检测阳性后治愈人数",
        isolation: "隔离人数",
      },
    },
    withRange: (value: string, range: string) => `${value}（${range}）`,
    soFar: (value: string) => `${value}（迄今）`,
    difference: {
      caption: (run: string) => `与${run}的差异`,
      captionBare: (run: string) => `与${run}（无干预措施）的差异`,
      columns: { run: "运行", peakDay: "高峰日", peakInfected: "高峰感染人数", infections: "感染数", deaths: "因病死亡" },
      sameDay: "同一天",
      later: (shift: number) => `+${commaInt(shift)} 天`,
      earlier: (shift: number) => `−${commaInt(shift)} 天`,
      noChange: "无变化",
      share: (change: string, share: string) => `${change}（${share}%）`,
      points: (change: string, points: string) => `${change}（罹患率 ${points} 个百分点）`,
    },
    warningOn: (run: string, check: string) => `${run}的警告：${check}。`,
    endedEarly: (runs: string[]) => `${list(runs)}在疫情结束前就已停止：标有“迄今”的数字并非最终结果。`,
    olderRuns: (runs: string[], date: string) => `${list(runs)}：高峰和曲线只计传染期感染者（${date}之前的运行）；其他运行计入所有感染者，包括暴露者。`,
    posterior: (run: string, brackets: string) => `${run}：${brackets}。`,
    medians: (runs: string[]) => `${list(runs)}：每个数字是相应运行中出现暴发的各次重复的中位数，括号内为最低值和最高值。图中绘制的是结果居中的那次重复。`,
    mediansAndMeans: (runs: string[], means: string[], date: string) =>
      `${list(runs)}：每个数字是相应运行中出现暴发的各次重复的中位数（${list(means)}保存于${date}之前，为全部重复的均值），括号内为最低值和最高值。图中绘制的是结果居中的那次重复。`,
    diedOut: (run: string, died: number, replicates: number) => `${run}：${commaInt(replicates)} 次重复中有 ${commaInt(died)} 次的暴发过早消亡，${died === 1 ? "这次重复" : "这些重复"}未计入该次运行的数字和曲线。`,
    allDiedOut: (run: string, replicates: number) => `${run}：${commaInt(replicates)} 次重复中 ${commaInt(replicates)} 次的暴发都过早消亡。`,
    noCurve: (run: string) => `${run}的曲线不可用。`,
    day: "天",
    infected: {
      alone: "各次运行的感染人数随时间的变化",
      first: "各次运行的感染人数随时间的变化。",
      withShaded: (shaded: string) => `各次运行的感染人数随时间的变化。${shaded}`,
      axis: "感染人数",
    },
    band: {
      replicates: (whose: string[]) => `阴影带为第 10 至第 90 百分位数范围，依据${list(whose)}得出。`,
      replicatesOf: (runs: string[], whose: string[]) => `${list(runs)}的阴影带为第 10 至第 90 百分位数范围，依据${list(whose)}得出。`,
      ofRun: (run: string, replicates: number) => `${run}的 ${commaInt(replicates)} 次重复`,
      ofRunTookOff: (run: string, replicates: number) => `${run}中出现暴发的 ${commaInt(replicates)} 次重复`,
      ofRunUncounted: (run: string) => `${run}的各次重复`,
      fit: (run: string, runs: number) => `${run}的阴影带：在对计数的拟合所允许的取值下，${commaInt(runs)} 次模拟中 95% 的曲线落在带内，其他所有取值保持不变。`,
      fitUncounted: (run: string) => `${run}的阴影带：在对计数的拟合所允许的取值下，95% 的曲线落在带内，其他所有取值保持不变。`,
      fits: (runs: string[]) => `${list(runs)}的阴影带：在对计数的拟合所允许的取值下，每次运行 95% 的曲线落在各自的带内，其他所有取值保持不变。`,
    },
    cumulative: {
      caption: "各次运行的累计感染。对于人口和模型相同的两次运行，某一天两条线之间的差距就是截至当天避免的感染数。",
      axis: "累计感染",
    },
    rt: {
      caption: "有效再生数随时间的变化（Starsim 的 Rt）：按当天已实施的措施和人群中仍为易感者的比例，一个病例平均会传染的人数。Rt 高于 1 时感染上升，低于 1 时感染下降。",
      missing: "并非每次运行都有 Rt。以下运行没有 Rt：使用只能按个体模拟的接触网络（如家庭、学校和工作场所）的运行；含治疗、检测或隔离的运行；分组众多的模型的长时间运行；以及此图加入之前完成的运行。",
      axis: "有效再生数（Rt）",
      level: "Rt = 1",
    },
    shaded: (spans: string[]) => `阴影为各项措施的实施时段。${spans.join("；")}。`,
    calibration: {
      caption: (run: string, series: string) => `${run}：${series}与拟合模型。`,
      captionBand: (run: string, series: string) => `${run}：${series}与拟合模型，阴影为拟合曲线的 95% 范围（单个计数的散布比该范围更宽）。`,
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
