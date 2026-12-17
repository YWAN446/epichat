import { commaInt, fmtValue } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

export const quantities: Catalogue["quantities"] = {
  units: {
    days: (n: number) => `${fmtValue(n)} 天`,
    months: (n: number) => `${fmtValue(n)} 个月`,
    years: (n: number) => `${fmtValue(n)} 年`,
    percentage: (n: number) => `${fmtValue(n)}%`,
    people: (n: number) => `${fmtValue(n)} 人`,
    "contacts/day": (n: number) => `每天 ${fmtValue(n)} 次接触`,
    "per year": (n: number) => `每年 ${fmtValue(n)}`,
    // the rate first and its base after it, so that births and deaths can share it: "出生 28.1，死亡 7.9（每年每 1,000 人）"
    "per 1,000 per year": (n: number) => `${fmtValue(n)}（每年每 1,000 人）`,
  },
  // a percentage writes its sign after each number, so that the range cannot be read as a number and a percentage
  ranges: {
    days: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} 天`,
    months: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} 个月`,
    years: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} 年`,
    percentage: (min: number, max: number) => `${fmtValue(min)}%–${fmtValue(max)}%`,
    people: (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)} 人`,
    "contacts/day": (min: number, max: number) => `每天 ${fmtValue(min)}–${fmtValue(max)} 次接触`,
    "per year": (min: number, max: number) => `每年 ${fmtValue(min)}–${fmtValue(max)}`,
    "per 1,000 per year": (min: number, max: number) => `${fmtValue(min)}–${fmtValue(max)}（每年每 1,000 人）`,
  },
  distributions: { gamma: "伽马分布", lognormal: "对数正态分布" },
  distributed: (mean: string, distribution: string, sd: number) => `${mean}，${distribution}（标准差 ${fmtValue(sd)}）`,
  names: (items: string[]) => items.join("、"),
  phrases: (items: string[]) => items.join("，"),
  seedOnDay: (size: string, day: number) => `${size}，于第 ${fmtValue(day)} 天`,
  imports: {
    none: "无",
    perDay: (n: number) => `每天从外部输入 ${fmtValue(n)} 例`,
    oneEvery: (n: number) => `每 ${fmtValue(n)} 天从外部输入 1 例`,
  },
  population: {
    inBrackets: (value: number, place: string, origin: string) => `${commaInt(value)}，${place}（${origin}）`,
    sourced: (value: number, place: string, origin: string) => `${commaInt(value)}，${place}；来源：${origin}`,
    areaIn: (area: string, country: string) => `${area}，${country}`,
  },
  national: {
    agesAndCoverage: (country: string) => `年龄结构和疫苗接种率采用该地区自身的数据；接触模式采用${country}的全国数据。`,
    ages: (country: string) => `年龄结构采用该地区自身的数据；接触模式和疫苗接种率采用${country}的全国数据。`,
    coverage: (country: string) => `疫苗接种率采用该地区自身的数据；年龄结构和接触模式采用${country}的全国数据。`,
    none: (country: string) => `年龄结构、接触模式和疫苗接种率均采用${country}的全国数据。`,
  },
  networks: { random: "随机", age_structured: "年龄结构化", hybrid: "混合（家庭、学校、工作场所、社区）" },
  contactSources: { illustrative: "示例默认值（并非某个国家的数据）", user: "对话中设定" },
  fit: {
    attack_rate: (value: string) => `罹患率 ${value}`,
    peak_day: (value: string) => `高峰日为第 ${value} 天`,
    peak_infections: (value: string) => `高峰感染人数 ${value}`,
  },
  fitTargets: { attack_rate: "罹患率", peak_day: "高峰日", peak_infections: "高峰感染人数" },
  ageBand: (band: string, percent: number) => `${band}：${fmtValue(percent)}%`,
  parameterLabels: {
    past_infection: "既往感染获得的免疫",
    r0: "R₀",
    incubation_days: "潜伏期",
    infectious_days: "传染期",
    fatality_rate: "病死率",
    average_contacts_daily: "每日接触数",
    immunity_duration: "免疫持续时间",
    asymptomatic_fraction: "无症状比例",
  },
};
