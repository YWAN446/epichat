import { commaInt, fmtValue } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

// "runs" for a run's replicates is 次重复; for the simulations behind a fit's band, 次模拟 (glossary: run).
const and = (items: string[]) => new Intl.ListFormat("zh-Hans", { type: "conjunction" }).format(items);
/** A period after 每: a space before one that starts with a number ("每 3 天时段"), none before a word ("每周"). */
const each = (period: string) => (/^[0-9]/.test(period) ? `每 ${period}` : `每${period}`);

export const results: Catalogue["results"] = {
  label: "模拟结果",
  tryNext: "接下来可以试试",
  tiles: {
    peak_day: { label: "高峰日", soFar: "迄今高峰日" },
    peak_infected: { label: "高峰感染人数", soFar: "迄今高峰感染人数" },
    attack_rate: { label: "罹患率", soFar: "迄今罹患率" },
    infections_per_person: { label: "人均感染次数", soFar: "迄今人均感染次数" },
    deaths: { label: "因病死亡", soFar: "迄今因病死亡" },
    peak_hospital: { label: "住院人数高峰", soFar: "迄今住院人数高峰" },
    peak_icu: { label: "重症监护人数高峰", soFar: "迄今重症监护人数高峰" },
  },
  range: (low: string, high: string) => `${low} 至 ${high}`,
  steps: (people: number) => `以 ${fmtValue(people)} 为步长`,
  onDay: (day: number) => `第 ${day} 天`,
  scale: (people: number) => `1 个模拟个体 = ${fmtValue(people)} 人，因此数字以 ${fmtValue(people)} 为步长变化。`,
  unfinished: "本次运行在疫情结束之前就已结束：这些是迄今为止的数字，并非最终结果。",
  replicates: {
    mean: (replicates: number) => `${commaInt(replicates)} 次重复的均值，并附最低值和最高值。图中绘制的是居中的那次重复。`,
    median: (replicates: number) => `${commaInt(replicates)} 次重复的中位数，并附最低值和最高值。图中绘制的是居中的那次重复。`,
    allDiedOut: (replicates: number) => `全部 ${commaInt(replicates)} 次重复都过早消亡：这些数字是它们的中位数，并附最低值和最高值。`,
    oneTookOff: (died: number, replicates: number) => `${commaInt(replicates)} 次重复中有 ${commaInt(died)} 次过早消亡。数字和图表都来自唯一暴发起来的那次重复。`,
    someDiedOut: (died: number, replicates: number, tookOff: number) =>
      `${commaInt(replicates)} 次重复中有 ${commaInt(died)} 次过早消亡。数字是暴发起来的 ${commaInt(tookOff)} 次重复的中位数，并附最低值和最高值；图中绘制的是其中居中的那次。`,
  },
  posterior: {
    of: { r0: "R₀ 值", r0AndSeed: "R₀ 和初始感染的值" },
    held: {
      start_day: "包括拟合得到的起始日",
      death_delay: "包括拟合得到的死亡报告延迟",
      both: "包括拟合得到的起始日和死亡报告延迟",
    },
    note: {
      plain: (level: number, runs: number, of: string) =>
        `各范围和图中的带状区域涵盖 ${commaInt(runs)} 次模拟中的 ${commaInt(level)}%，这些模拟采用拟合所允许的 ${of}。其他各值均保持不变，因此实际的不确定性更大。`,
      approximate: (level: number, runs: number, of: string) =>
        `各范围和图中的带状区域涵盖 ${commaInt(runs)} 次模拟中的 ${commaInt(level)}%，这些模拟采用拟合所允许的 ${of}（近似：拟合的抽样器尚未收敛）。其他各值均保持不变，因此实际的不确定性更大。`,
      held: (level: number, runs: number, of: string, held: string) =>
        `各范围和图中的带状区域涵盖 ${commaInt(runs)} 次模拟中的 ${commaInt(level)}%，这些模拟采用拟合所允许的 ${of}。其他各值均保持不变（${held}），因此实际的不确定性更大。`,
      approximateHeld: (level: number, runs: number, of: string, held: string) =>
        `各范围和图中的带状区域涵盖 ${commaInt(runs)} 次模拟中的 ${commaInt(level)}%，这些模拟采用拟合所允许的 ${of}（近似：拟合的抽样器尚未收敛）。其他各值均保持不变（${held}），因此实际的不确定性更大。`,
    },
    brackets: {
      plain: (level: number, runs: number, of: string) =>
        `括号中的范围和阴影带涵盖 ${commaInt(runs)} 次模拟中的 ${commaInt(level)}%，这些模拟采用对计数的拟合所允许的 ${of}，其他各值均保持不变，因此实际的不确定性更大`,
      approximate: (level: number, runs: number, of: string) =>
        `括号中的范围和阴影带涵盖 ${commaInt(runs)} 次模拟中的 ${commaInt(level)}%，这些模拟采用对计数的拟合所允许的 ${of}（近似：拟合的抽样器尚未收敛），其他各值均保持不变，因此实际的不确定性更大`,
      held: (level: number, runs: number, of: string, held: string) =>
        `括号中的范围和阴影带涵盖 ${commaInt(runs)} 次模拟中的 ${commaInt(level)}%，这些模拟采用对计数的拟合所允许的 ${of}，其他各值均保持不变（${held}），因此实际的不确定性更大`,
      approximateHeld: (level: number, runs: number, of: string, held: string) =>
        `括号中的范围和阴影带涵盖 ${commaInt(runs)} 次模拟中的 ${commaInt(level)}%，这些模拟采用对计数的拟合所允许的 ${of}（近似：拟合的抽样器尚未收敛），其他各值均保持不变（${held}），因此实际的不确定性更大`,
    },
  },
  fit: {
    series: { cases: "报告病例", deaths: "报告死亡" },
    perPeriod: (series: string, period: string) => `${each(period)}${series}`,
    figure: (series: string, period: string) => `${each(period)}${series}与拟合模型`,
    model: "拟合模型",
    band: "拟合曲线的 95% 范围（单个计数的离散程度更大）",
    sentence: (summary: string) => `${summary}。`,
    r0: (r0: number) => `R₀ ${fmtValue(r0)}`,
    r0Interval: (r0: number, low: number, high: number) => `R₀ ${fmtValue(r0)}（95% 区间 ${fmtValue(low)} 至 ${fmtValue(high)}）`,
    text: (r0: string, counts: number, period: string, series: string) => `${r0}，基于 ${commaInt(counts)} ${period}的${series}拟合得出`,
    textAlso: (r0: string, counts: number, period: string, series: string, also: string[]) => `${r0}，基于 ${commaInt(counts)} ${period}的${series}拟合得出；同时拟合了${and(also)}`,
    also: {
      reportingRate: (share: string) => `报告率（${share}）`,
      seed: (share: string) => `第 0 天的感染比例（${share}）`,
      start: (day: number) => `计数起始日（第 ${day} 天）`,
      deathDelay: (days: number) => `死亡报告延迟（传染期结束后平均 ${fmtValue(days)} 天）`,
    },
  },
};
