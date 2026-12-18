import { commaInt, fmtValue } from "../../../sim/pyformat";
import type { Catalogue } from "../en";
import { quantities } from "./quantities";

// The parameters by the names the screen gives them.
const label = quantities.parameterLabels;
// the source in the brackets, so that the sentence closes after its address
const outside = (named: string, disease: string, range: string, source: string) => `${named}，超出文献范围（${disease}：${range}；来源：${source}）。`;
const seedMakes = (made: number, inFirst: string) => `这些初始感染在暴发增长之前，${inFirst}就会造成约 ${commaInt(made)} 例感染`;
const startsAbove = "因此模型一开始就高于计数：拟合可能会把起始日停在第 0 天，或给出偏低的 R₀";
const poor = "因此拟合只能跟上上升或下降其中之一，无法兼顾，拟合效果会很差";
const notDown = "报告率是拟合得到的，但计数在结束时并未远低于高峰";
const sameCounts = "只有在暴发因易感者不足而回落时，计数才能反映报告的比例：在此之前，以低报告率报告的大暴发和以高报告率报告的小暴发会给出相同的计数";
const noMatrix = "此地没有接触矩阵";

export const notes: Catalogue["notes"] = {
  sentences: (items: string[]) => items.join(""),
  literature: {
    r0: (value: string, disease: string, range: string, source: string) => outside(`${label.r0} ≈ ${value}`, disease, range, source),
    infectiousPeriod: (value: string, disease: string, range: string, source: string) => outside(`${label.infectious_days} ${value} 天`, disease, `${range} 天`, source),
    incubationPeriod: (value: string, disease: string, range: string, source: string) => outside(`${label.incubation_days} ${value} 天`, disease, `${range} 天`, source),
    fatalityPercent: (value: string, disease: string, range: string, source: string) => outside(`${label.fatality_rate} ${value}%`, disease, `${range}%`, source),
    fatalityShare: (value: string, disease: string, range: string, source: string) => outside(`${label.fatality_rate} ${value}`, disease, range, source),
    contacts: (value: string, disease: string, range: string, source: string) => outside(`${label.average_contacts_daily} ${value}`, disease, range, source),
    immunityDuration: (value: string, disease: string, range: string, source: string) => outside(`${label.immunity_duration} ${value} 天`, disease, `${range} 天`, source),
    asymptomaticPercent: (value: string, disease: string, range: string, source: string) => outside(`${label.asymptomatic_fraction} ${value}`, disease, `${range}%`, source),
    asymptomaticFraction: (value: string, disease: string, range: string, source: string) => outside(`${label.asymptomatic_fraction} ${value}`, disease, range, source),
    asymptomaticInUnit: (value: string, disease: string, range: string, unit: string, source: string) => outside(`${label.asymptomatic_fraction} ${value}`, disease, `${range} ${unit}`, source),
  },
  seedAbove: {
    fitted: (people: number) => `计数起始日是拟合得到的，因此运行从初始感染（${commaInt(people)} 人）开始，拟合再把计数放在之后的某一天。`,
    inFirst: { day: "在第一天内", week: "在第一周内", days: (days: number) => `在最初 ${commaInt(days)} 天内` },
    makes: {
      atRate: {
        first: (made: number, inFirst: string, count: number, infections: number) =>
          `${seedMakes(made, inFirst)}，而第一个计数是 ${fmtValue(count)}，按给定的报告率约相当于 ${commaInt(infections)} 例感染，${startsAbove}。`,
        aboveZero: (made: number, inFirst: string, count: number, infections: number) =>
          `${seedMakes(made, inFirst)}，而第一个大于零的计数是 ${fmtValue(count)}，按给定的报告率约相当于 ${commaInt(infections)} 例感染，${startsAbove}。`,
      },
      allReported: {
        first: (made: number, inFirst: string, count: number) => `${seedMakes(made, inFirst)}，而第一个计数是 ${fmtValue(count)}，${startsAbove}。`,
        aboveZero: (made: number, inFirst: string, count: number) => `${seedMakes(made, inFirst)}，而第一个大于零的计数是 ${fmtValue(count)}，${startsAbove}。`,
      },
      rateFitted: {
        first: (made: number, inFirst: string, count: number) => `${seedMakes(made, inFirst)}，而第一个计数是 ${fmtValue(count)}，${startsAbove} 或偏低的报告率。`,
        aboveZero: (made: number, inFirst: string, count: number) => `${seedMakes(made, inFirst)}，而第一个大于零的计数是 ${fmtValue(count)}，${startsAbove} 或偏低的报告率。`,
      },
    },
    setSeed: "请将初始感染设为此次暴发的最初病例数（如不清楚，则设为 1）。",
  },
  turn: {
    rise: {
      atRate: {
        someImmune: (infections: number, share: string, people: number) =>
          `计数先升至高峰再回落；按给定的报告率，到高峰为止共计 ${commaInt(infections)} 例感染，占开始时为易感者的 ${commaInt(people)} 人的 ${share}。`,
        noneImmune: (infections: number, share: string, people: number) =>
          `计数先升至高峰再回落；按给定的报告率，到高峰为止共计 ${commaInt(infections)} 例感染，占 ${commaInt(people)} 人的 ${share}，这些人开始时都是易感者。`,
      },
      allReported: {
        someImmune: (infections: number, share: string, people: number) =>
          `计数先升至高峰再回落；若每例感染都计为已报告，到高峰为止共计 ${commaInt(infections)} 例感染，占开始时为易感者的 ${commaInt(people)} 人的 ${share}。`,
        noneImmune: (infections: number, share: string, people: number) =>
          `计数先升至高峰再回落；若每例感染都计为已报告，到高峰为止共计 ${commaInt(infections)} 例感染，占 ${commaInt(people)} 人的 ${share}，这些人开始时都是易感者。`,
      },
    },
    turnsDown: (share: string, r: string, days: number) =>
      `计数期间此情景中没有任何变化，因此模型中的暴发只有在易感者不足时才会回落；而在 ${share} 的易感者被感染时就回落的暴发，其开始时的有效再生数约为 ${r}，需要 ${commaInt(days)} 天或更长时间才能翻倍。`,
    climb: {
      week: (from: number, peak: number, days: number) => `计数在 ${days} 天内从每周 ${fmtValue(from)} 升至每周 ${fmtValue(peak)}，${poor}。`,
      perDays: (from: number, peak: number, step: number, days: number) => `计数在 ${days} 天内从每 ${commaInt(step)} 天 ${fmtValue(from)} 升至 ${fmtValue(peak)}，${poor}。`,
      addedUp: (from: number, peak: number, step: number, counts: number, days: number) =>
        `计数在 ${days} 天内从每 ${commaInt(step)} 天 ${fmtValue(from)} 升至 ${fmtValue(peak)}（${commaInt(counts)} 个计数相加），${poor}。`,
    },
    missing: {
      atRate: "可能缺少的是：开始时已免疫的人（因既往感染或接种疫苗），低于给定值的报告率，或使暴发回落的措施（带开始日的干预措施）。",
      allReported: "可能缺少的是：开始时已免疫的人（因既往感染或接种疫苗），低于 1 的报告率，或使暴发回落的措施（带开始日的干预措施）。",
    },
    riseAlone: "如只想得到上升阶段的 R₀，请只使用到高峰为止的计数。",
  },
  rate: {
    end: {
      underTwoWeeks: `${notDown}（计数覆盖不到两周）。`,
      underTwoSpans: (days: number) => `${notDown}（计数覆盖不到两个 ${commaInt(days)} 天的时段）。`,
      underTwo: `${notDown}（计数不足两个）。`,
      lastTwoWeeks: (share: string) => `${notDown}（最后两周的平均值为高峰的 ${share}）。`,
      lastTwoSpans: (days: number, share: string) => `${notDown}（最后两个 ${commaInt(days)} 天时段的平均值为高峰的 ${share}）。`,
      lastTwo: (share: string) => `${notDown}（最后两个计数的平均值为高峰的 ${share}）。`,
    },
    matched: {
      seed: `${sameCounts}，而初始感染会被拟合得与之吻合。`,
      start: `${sameCounts}，而计数起始日会被拟合得与之吻合。`,
    },
    anywhere: "因此，拟合得到的报告率可能落在任何值，也可能落在搜索允许的最低值，同时大部分人口被感染。",
    giveRate: "请给定一个报告率（1 表示每例感染都已报告）并且不拟合它，只用涵盖下降阶段的计数来拟合报告率。",
  },
  diseaseDeathsOnly: "此次运行中的死亡只计因病死亡；所有原因的死亡（包括该病）不在任何图表中显示。",
  late: {
    treatment: (delay: number, infectious: number) =>
      `治疗在感染者具有传染性 ${delay} 天后才开始，但传染期平均只有 ${infectious} 天：大多数人会先康复，因此作用很小。缩短延迟可以让它发挥作用。`,
    isolation: (delay: number, infectious: number) =>
      `隔离在感染者具有传染性 ${delay} 天后才开始，但传染期平均只有 ${infectious} 天：大多数人会先康复，因此作用很小。缩短延迟可以让它发挥作用。`,
  },
  keptBeta: {
    reference: (from: number, to: number) => `应用此参考文献时保持了传播率（β）不变，因此 R₀ 从 ${from} 变为 ${to}。`,
    web: (from: number, to: number) => `应用这些网上找到的数值时保持了传播率（β）不变，因此 R₀ 从 ${from} 变为 ${to}。`,
    referenceLost: (r0: string) => `之前选择的 R₀ 参考文献（${r0}）不再适用。`,
    webLost: (r0: string) => `之前确认的网上来源中的 R₀（${r0}）不再适用。`,
    setByReference: "如需设定，请给出 R₀，或重新选择一条 R₀ 参考文献。",
    setByWeb: "如需设定，请给出 R₀，或再次提供网上数值中的 R₀。",
  },
  fitEnded: {
    fit: (fit: string, lever: string, value: number) => `对干预措施的这一更改结束了拟合（${fit}），并保留了拟合值（${lever}：${fmtValue(value)}），因此下一次运行将相对于拟合后的基线显示这一更改。`,
    fitAgain: "如需在更改后重新拟合，请再次要求拟合。",
    calibration: (found: string) => `对干预措施的这一更改结束了校准，并保留了校准结果（${found}），因此下一次运行将相对于校准后的基线显示这一更改。`,
    calibrationAgain: "如需在更改后重新拟合，请再次要求校准（如果计数病例期间该措施已经实施，就应这样做）。",
    levers: { beta: "传播率", network_beta: "网络传播乘数", rel_sus_cv: "易感性差异", behavior_response: "行为反应" },
  },
  areaLarger: (area: string, population: number, country: string, countryPopulation: number) =>
    // the area as the person named it, often in Latin letters: in brackets, so that no Chinese word runs into it
    `该地区的人口（${area}：${commaInt(population)}）多于该国的人口（${country}：${commaInt(countryPopulation)}）；请核对这一数字。`,
  noMatrix: {
    backToDefault: (country: string) => `${noMatrix}，因此按年龄的接触已恢复为示例默认值（此前为另一国家${country}的数据），并使用此地自己的年龄结构。`,
    keptByHand: `${noMatrix}：按年龄的接触仍为对话中设定的值，并使用此地自己的年龄结构。`,
    keptDefault: `${noMatrix}：按年龄的接触仍为示例默认值，并使用此地自己的年龄结构。`,
  },
  heldForChoice: "尚未运行：初始病例少于一个个体所代表的人数，因此 EpiChat 会询问您如何运行。",
};
