import { commaInt, fmtValue } from "../../../sim/pyformat";
import type { Catalogue } from "../en";
import { quantities } from "./quantities";

// The parameters by the names the screen gives them.
const label = quantities.parameterLabels;
// the source in the brackets, so that the sentence closes after its address
const outside = (named: string, disease: string, range: string, source: string) => `${named}，超出文献范围（${disease}：${range}；来源：${source}）。`;
const seedMakes = (made: number, inFirst: string) => `这些初始感染在暴发增长之前，${inFirst}就会造成约 ${commaInt(made)} 例感染`;
const startsAbove = "因此模型一开始就高于计数：拟合可能会把计数起始日停在第 0 天，或给出偏低的 R₀";
const poor = "因此拟合只能跟上上升或下降其中之一，无法兼顾，拟合效果会很差";
const notDown = "报告率是拟合得到的，但计数在结束时并未远低于高峰";
const sameCounts = "只有在暴发因易感者不足而回落时，计数才能反映报告的比例：在此之前，以低报告率报告的大暴发和以高报告率报告的小暴发会给出相同的计数";
const noMatrix = "此地没有接触矩阵";

// A fit's notes (notes.fit): the options to consider, one or two whole items, the second after 或者 since the first may hold
// a 或 of its own; a list of names joined by 、 and 和, with a space between R₀ and the word after it; and the sentences that
// differ only by the counts or series they name.
const either = (options: string[]) => options.join("，或者");
const and = (items: string[]) => new Intl.ListFormat("zh-Hans", { type: "conjunction" }).format(items).replace(/R₀(?=\p{Script=Han})/gu, "R₀ ");
const farFrom = (counts: string) => (share: string, options: string[]) =>
  `拟合曲线与${counts}相差很远（平均偏离计数均值的 ${share}），因此这个 R₀ 不能很好地描述它们${options.length > 0 ? `：您可以考虑${either(options)}` : ""}。`;
const away = (counts: string) => (share: string) =>
  `拟合曲线与${counts}的平均距离为计数均值的 ${share}：比它们自身的均值还远，而跟随计数的曲线不会这样。请将这个 R₀ 视为没有拟合成功。`;
const scatter = (counts: string) =>
  `拟合给${counts}设定了搜索允许的最大离散程度，这正是拟合曲线不跟随计数时会出现的情况：请将这个 R₀ 视为没有拟合成功。`;
const leftOut = (series: string) => {
  const one = (first: string) =>
    `${first}的${series}计数未纳入拟合：由于存在延迟，那时报告的${series}来自运行开始之前的感染，而模型中没有这些感染。如需使用该计数，请拟合计数起始日。`;
  const some = (first: string) =>
    `${first}的${series}计数未纳入拟合：由于存在延迟，那时报告的${series}来自运行开始之前的感染，而模型中没有这些感染。如需使用这些计数，请拟合计数起始日。`;
  return {
    day: one("第一天"),
    week: one("第一周"),
    ofDays: (days: number) => one(`第一个 ${fmtValue(days)} 天时段`),
    days: (n: number) => some(`前 ${commaInt(n)} 天`),
    weeks: (n: number) => some(`前 ${commaInt(n)} 周`),
    ofDaysPlural: (n: number, days: number) => some(`前 ${commaInt(n)} 个 ${fmtValue(days)} 天时段`),
  };
};
const immune = (r0: number, rStart: number, interval: string) =>
  `按照设定的开始时免疫比例，拟合得到的 R₀ 为 ${fmtValue(r0)}，相当于开始时的有效再生数为 ${fmtValue(rStart)}${interval}：即 R₀ 乘以仍为易感者的比例。计数对这个有效再生数的约束远比对 R₀ 本身更强，因为同样的计数在另一个免疫比例下会给出另一个 R₀，所以 R₀ 的可靠程度取决于免疫比例。`;
const near = (counts: string) =>
  `${counts}几乎落在拟合曲线上，因此区间很窄。它唯一的不确定性来自计数与曲线之间的距离：疫情本身的随机性（谁恰好感染了谁）不在其中，而对于如此平滑的计数，这部分才是更大的不确定性。在用模拟暴发的计数所做的测试中，这样的区间大约只有一半的时候包含真实的 R₀，因此请认为 R₀ 比区间所示的更不确定。`;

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
      perDays: (from: number, peak: number, step: number, days: number) => `计数在 ${days} 天内从 ${fmtValue(from)} 升至 ${fmtValue(peak)}（按每 ${commaInt(step)} 天计），${poor}。`,
      addedUp: (from: number, peak: number, step: number, counts: number, days: number) =>
        `计数在 ${days} 天内从 ${fmtValue(from)} 升至 ${fmtValue(peak)}（按每 ${commaInt(step)} 天计，${commaInt(counts)} 个计数相加），${poor}。`,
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
    anywhere: "因此，拟合得到的报告率可能是任何值，也可能是搜索允许的最低值，而此时大部分人口都已被感染。",
    giveRate: "请给定一个报告率（1 表示每例感染都已报告）并且不拟合它；只有当计数涵盖了高峰之后的下降阶段时，才拟合报告率。",
  },
  diseaseDeathsOnly: "此次运行中的死亡只计因病死亡；全因死亡（包括因该病死亡）不在任何图表中显示。",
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
    fit: (fit: string, lever: string, value: number) => `对干预措施的这一更改终止了拟合（${fit}），并保留了拟合值（${lever}：${fmtValue(value)}），因此下一次运行将相对于拟合后的基线显示这一更改。`,
    fitAgain: "如需在更改后重新拟合，请再次要求拟合。",
    calibration: (found: string) => `对干预措施的这一更改终止了校准，并保留了校准结果（${found}），因此下一次运行将相对于校准后的基线显示这一更改。`,
    calibrationAgain: "如需在更改后重新拟合，请再次要求校准（如果计数病例期间该措施已经实施，就应这样做）。",
    levers: { beta: "传播率", network_beta: "网络传播乘数", rel_sus_cv: "易感性差异", behavior_response: "行为反应" },
  },
  areaLarger: (area: string, population: number, country: string, countryPopulation: number) =>
    // the area as the person named it, often in Latin letters: in brackets, so that no Chinese word runs into it
    `该地区的人口（${area}：${commaInt(population)}）多于该国的人口（${country}：${commaInt(countryPopulation)}）；请核对这一数字。`,
  noMatrix: {
    backToDefault: (country: string) => `${noMatrix}，因此按年龄划分的接触已恢复为示例默认值（此前使用的是${country}的数据），并使用此地自己的年龄结构。`,
    keptByHand: `${noMatrix}：按年龄划分的接触仍为对话中设定的值，并使用此地自己的年龄结构。`,
    keptDefault: `${noMatrix}：按年龄划分的接触仍为示例默认值，并使用此地自己的年龄结构。`,
  },
  heldForChoice: "尚未运行：初始感染少于一个个体所代表的人数，因此 EpiChat 会询问您如何运行。",
  fit: {
    far: { counts: farFrom("计数"), caseCounts: farFrom("病例计数"), deathCounts: farFrom("死亡计数") },
    away: { counts: away("计数"), caseCounts: away("病例计数"), deathCounts: away("死亡计数") },
    noInterval: "未为它计算区间。",
    intervalSaysNothing: "无论它的区间多窄，都说明不了什么。",
    consider: (options: string[]) => `您可以考虑${either(options)}。`,
    options: {
      seedOrStart: "拟合初始感染或计数起始日",
      reportingRate: "检查报告率",
      deathShares: "检查感染者的死亡比例和死亡的报告比例",
    },
    scatter: { counts: scatter("计数"), caseCounts: scatter("病例计数"), deathCounts: scatter("死亡计数") },
    leftOut: { cases: leftOut("病例"), deaths: leftOut("死亡") },
    caseDelay: {
      mean: (days: number) => `按照设定，报告的病例被视为在感染后 ${fmtValue(days)} 天出现；此次运行自身的曲线在感染发生当天就计入感染，因此比报告的病例早这么多。`,
      spread: (days: number, sd: number) =>
        `按照设定，报告的病例被视为在感染后平均 ${fmtValue(days)} 天（标准差 ${fmtValue(sd)}）出现；此次运行自身的曲线在感染发生当天就计入感染，因此比报告的病例早这么多。`,
    },
    deaths: {
      taken: {
        infections: "拟合死亡时，感染者的死亡比例按设定取值：死亡计数无法区分是疫情更大还是疾病更致命，因此这一比例的误差会改变拟合得到的 R₀。",
        symptomatic: "拟合死亡时，有症状感染者的死亡比例按设定取值：死亡计数无法区分是疫情更大还是疾病更致命，因此这一比例的误差会改变拟合得到的 R₀。",
      },
      takenReported: {
        infections: (share: string) => `拟合死亡时，感染者的死亡比例按设定取值，并将 ${share} 的死亡视为已报告：死亡计数无法区分是疫情更大还是疾病更致命，因此感染者死亡比例的误差会改变拟合得到的 R₀。`,
        symptomatic: (share: string) => `拟合死亡时，有症状感染者的死亡比例按设定取值，并将 ${share} 的死亡视为已报告：死亡计数无法区分是疫情更大还是疾病更致命，因此有症状感染者死亡比例的误差会改变拟合得到的 R₀。`,
      },
      delayFitted: {
        mean: (days: number) => `在模型中，死亡发生在传染期结束时，而从那时到报告死亡的时间是根据病例与死亡之间的间隔与 R₀ 一起拟合的：${fmtValue(days)} 天，其离散程度按均值的一定比例设定，未经拟合。`,
        spread: (days: number, sd: number) =>
          `在模型中，死亡发生在传染期结束时，而从那时到报告死亡的时间是根据病例与死亡之间的间隔与 R₀ 一起拟合的：平均 ${fmtValue(days)} 天（标准差 ${fmtValue(sd)}），其离散程度按均值的一定比例设定，未经拟合。`,
      },
      best: "这是拟合最好的值，没有区间。",
      bestR0Interval: "这是拟合最好的值，没有区间；R₀ 的区间是在这个延迟下计算的。",
      firstDeaths: "它也是从最初的死亡推得的，因此只有在计数从暴发开始时才成立：对于较晚开始的计数，请同时拟合计数起始日，否则得到的延迟会过短。",
      noSuchDelay: "此次运行自身的死亡曲线没有这样的延迟，因此比报告的曲线早这么多。",
      delaySet: {
        mean: (days: number) => `在模型中，死亡发生在传染期结束时，而按照设定，报告的死亡被视为在那之后 ${fmtValue(days)} 天出现；此次运行自身的死亡曲线没有这样的延迟，因此比报告的曲线早这么多。`,
        spread: (days: number, sd: number) =>
          `在模型中，死亡发生在传染期结束时，而按照设定，报告的死亡被视为在那之后平均 ${fmtValue(days)} 天（标准差 ${fmtValue(sd)}）出现；此次运行自身的死亡曲线没有这样的延迟，因此比报告的曲线早这么多。`,
      },
      gapFixed: "在模型中，死亡发生在传染期结束时，因此模型固定了病例与死亡之间的间隔；如果实际死亡来得更晚，死亡就会拟合得不好：请给定死亡延迟，或让它参与拟合。",
      seedAbsorbs: "在模型中，死亡发生在传染期结束时；如果实际死亡来得更晚，拟合得到的初始感染会吸收这一延迟（此时它小于真实值）。",
      r0TooLow: "在模型中，死亡发生在传染期结束时；如果实际死亡来得更晚，拟合得到的 R₀ 会偏低，除非给定死亡延迟，或同时拟合初始感染，由它吸收这一延迟。",
    },
    deathDelayEdge: {
      shortest:
        "拟合得到的死亡延迟是搜索允许的最短值（一天）：报告的死亡与模型自身的死亡来得一样早，甚至更早，因此计数给不出延迟。请检查病例和死亡是否属于相同的时段，并检查传染期，因为模型中的死亡发生在传染期结束时。",
      longest: "拟合得到的死亡延迟是搜索允许的最长值：报告的死亡比模型所能安排的更晚，因此请检查病例和死亡是否属于相同的时段。",
    },
    rateFloor: {
      besideDeaths: (share: string) =>
        `拟合得到的报告率是搜索允许的最低值（${share}）：死亡通过感染者的死亡比例决定了暴发的规模，相比之下，病例在暴发中所占的部分小得不合常理。请不要采信这次拟合得到的报告率；请检查感染者的死亡比例（设得过低会使暴发过大），并检查病例和死亡是否属于同一次暴发和相同的时段。`,
      alone: (share: string) =>
        `拟合得到的报告率是搜索允许的最低值（${share}）：拟合把暴发设得尽可能大。在该模型中，要让一条趋于平稳的曲线弯下来，唯一的办法是让易感者不足，因此请不要采信这次拟合得到的报告率、暴发规模或 R₀。请给定一个报告率，或去掉计数趋于平稳的时段。`,
    },
    r0Top: (r0: number, rStart: number) =>
      `拟合得到的 R₀ 是搜索允许的最高值（${fmtValue(r0)}）。按照设定的开始时免疫比例，这相当于开始时的有效再生数为 ${fmtValue(rStart)}，而计数至少需要这么高，因此在这一免疫比例下，R₀ 还会更高。请检查开始时的免疫比例：较低的比例会以较低的 R₀ 得到相同的开始时有效再生数。`,
    edge: {
      text: (names: string[]) =>
        `拟合值（${and(names)}）处于搜索范围的边界：在其他设置不变的情况下，计数无法确定${names.length > 1 ? "它们" : "它"}。`,
      names: { r0: "R₀", reporting_rate: "报告率", seed: "初始感染" },
    },
    startDay: {
      earliest:
        "拟合得到的计数起始日是第 0 天，即最早的一天：模型从计数开始的地方开始。要么计数从暴发本身开始，要么初始感染多于暴发当时的规模：较少的初始感染（暴发的最初病例）能让拟合把计数放在更晚的位置。",
      latestFalling:
        "拟合得到的计数起始日是运行时长允许的最晚一天，且拟合得到的 R₀ 低于 1：模型只能从初始感染向计数下降，因此初始感染多于计数开始时暴发的规模。请将初始感染设为暴发的最初病例，然后重新拟合。",
      latest: "拟合得到的计数起始日是运行时长允许的最晚一天：到那时，模型还没有从初始感染增长到最初的计数，因此拟合得到的 R₀ 被推高。更长的运行能给拟合提供所需的天数。",
    },
    unsettled: "搜索没有收敛到唯一的最佳值，因此拟合得到的数值可能不是最佳拟合。",
    startSearchCut: {
      counted: (tries: number, day: number) => `计数起始日的搜索因时间限制在 ${commaInt(tries)} 次尝试后停止，因此第 ${day} 天可能偏差几天。`,
      uncounted: (day: number) => `计数起始日的搜索因时间限制在若干次尝试后停止，因此第 ${day} 天可能偏差几天。`,
    },
    withoutInterval: {
      skipped: "没有区间：此情景的模型每次运行都很慢，而区间需要数千次模拟。",
      at_bound: "没有区间：有一个拟合值处于搜索范围的边界，在那里无法读出区间。",
      too_few: "没有区间：计数并不比拟合的值多，因此曲线可以穿过每一个计数，没有剩下的计数可用来评判它。",
      flat: "没有区间：在最佳拟合附近，计数对拟合值的约束不足以读出区间，或者搜索在到达最佳拟合之前就停止了。",
    },
    rateFitted: {
      plain: "报告率与 R₀ 一起拟合。",
      withInterval: (low: string, high: string) => `报告率与 R₀ 一起拟合（95% 区间 ${low} 至 ${high}）。`,
      besideDeaths: "死亡决定了疫情的规模，因此报告率的可靠程度取决于感染者的死亡比例：如果这一比例是真实值的一半，拟合得到的报告率也会是一半。",
      alone: "单一波次的计数对报告率说明不了多少，因此请把它看作只是粗略确定的值；已知的报告率能让 R₀ 更可靠。",
    },
    immune: {
      plain: (r0: number, rStart: number) => immune(r0, rStart, ""),
      withInterval: (r0: number, rStart: number, low: number, high: number) => immune(r0, rStart, `（95% 区间 ${fmtValue(low)} 至 ${fmtValue(high)}）`),
    },
    seedRaised: (seed: string, raisedTo: string) =>
      `拟合得到的第 0 天感染比例（${seed}）不足一个个体，因此运行从一个个体（${raisedTo}）开始：使用更多个体或以仓室模型运行时，会从拟合得到的比例开始。`,
    standIn: {
      wellMixed:
        "拟合是在相同 R₀ 下、接触均匀混合的仓室模型上进行的，因为拟合需要数千次模拟；运行本身则是在情景自己的接触网络上、以拟合得到的 R₀ 进行的基于个体的模拟，因此其曲线可能与拟合曲线有所不同。",
      lasting: "当接触持续数天时，一次运行的传播会少于其 R₀ 所示，因此预计运行结果会低于计数。",
      compartmental: "拟合是将情景作为仓室模型进行的，因为拟合需要数千次模拟；运行本身则是以拟合得到的 R₀ 进行的基于个体的模拟。",
    },
    generation: (days: number) =>
      `R₀ 是根据计数变化的快慢以及从一次感染到下一次感染的时间推得的，在该模型中这一时间平均约为 ${fmtValue(days)} 天。如果已知该疾病的序列间隔与此不同，R₀ 也会随之不同：对于增长的计数，时间越短，R₀ 越低。`,
    near: { counts: near("计数"), caseCounts: near("病例计数"), deathCounts: near("死亡计数") },
    normal: {
      plain: "该区间是最佳拟合附近的正态近似。它涵盖计数在该模型周围的离散，离散程度按拟合值取定。",
      widened: (df: number) => `该区间是最佳拟合附近的正态近似，并按学生 t 分布作了放宽（计数比拟合的值多 ${commaInt(df)} 个）。它涵盖计数在该模型周围的离散，离散程度按拟合值取定。`,
      notCovered: (settings: string[]) => `它不涵盖疫情本身的随机性、对模型的疑问、${settings.join("、")}或其他设置。`,
    },
    settings: { infectiousPeriod: "传染期", reportingRate: "报告率", deathShare: "感染者的死亡比例" },
    sampler: {
      covers: {
        plain: "该区间涵盖计数在该模型周围的离散。",
        fewerDraws: "该区间涵盖计数在该模型周围的离散，且为近似值（由于此情景的模型每次运行都很慢，抽样次数较少）。",
        unsettled: "该区间涵盖计数在该模型周围的离散，且为近似值（其抽样器尚未完全收敛）。",
      },
      coversHeld: {
        plain: "该区间涵盖计数在该模型周围的离散，离散程度按拟合值取定。",
        fewerDraws: "该区间涵盖计数在该模型周围的离散，离散程度按拟合值取定，且为近似值（由于此情景的模型每次运行都很慢，抽样次数较少）。",
        unsettled: "该区间涵盖计数在该模型周围的离散，离散程度按拟合值取定，且为近似值（其抽样器尚未完全收敛）。",
      },
      notCovered: (settings: string[]) => `它不涵盖对模型本身的疑问、${settings.join("、")}或其他设置。`,
    },
  },
};
