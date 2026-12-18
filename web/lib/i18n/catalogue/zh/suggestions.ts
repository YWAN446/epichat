import { commaInt } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

export const suggestions: Catalogue["suggestions"] = {
  introQuestions: {
    what: "EpiChat 是什么？",
    can: "EpiChat 能做什么？",
    how: "模拟是如何运作的？",
    data: "它使用哪些数据？",
  },
  drafts: {
    understand: {
      measles: "模拟肯尼亚的麻疹暴发",
      influenza: "模拟巴西的流感，疫苗接种率为 60%",
      dengue: "登革热的 R₀ 是多少？",
    },
    configure: {
      fetch: "好的，获取数据",
      population: "将人口设为 200 万",
      campaign: "添加接种率为 80% 的集中接种",
    },
    ground: {
      run: "开始运行",
      sources: "使用了哪些数据来源？",
      contacts: "将接触率降低 20%",
    },
    interpret: {
      hospitals: "高峰对医院意味着什么？",
      compare: "与 90% 的疫苗接种率进行比较",
      report: "生成报告",
    },
    report: {
      shorten: "缩短摘要",
      another: "运行另一个情景进行比较",
      restart: "开始新的情景",
    },
  },
  options: {
    campaign: (percent: number, start: number, end: number) => `在第 ${start} 天至第 ${end} 天开展集中接种，接种率 ${commaInt(percent)}%，然后重新运行`,
    closeSchools: (start: number) => `从第 ${start} 天起关闭学校六周，然后重新运行`,
    cutContacts: (percent: number, start: number) => `从第 ${start} 天起将接触减少 ${commaInt(percent)}%，持续八周，然后重新运行`,
    cutCommunityContacts: (percent: number, start: number) => `从第 ${start} 天起将社区接触减少 ${commaInt(percent)}%，持续八周，然后重新运行`,
    masks: (percent: number, start: number) => `从第 ${start} 天起佩戴口罩（传播减少 ${commaInt(percent)}%），持续 90 天，然后重新运行`,
    careful: "假设人们会随着病例增加而更加谨慎，然后重新运行",
  },
  // the parameter in quotation marks: its name may be Latin (R₀), which would otherwise run into the Chinese around it
  reference: {
    use: (disease: string, index: number, parameter: string, value: string, paper: string) => `使用${disease}的第 ${index} 条参考文献设定“${parameter}”：${value}（${paper}）。`,
    useWithoutDisease: (index: number, parameter: string, value: string, paper: string) => `使用第 ${index} 条参考文献设定“${parameter}”：${value}（${paper}）。`,
  },
  counts: {
    fromFile: (name: string, n: number) => `来自文件“${name}”的计数（${commaInt(n)} 行）：`,
    fromPicture: (name: string, n: number) => `从图片“${name}”读取的计数（${commaInt(n)} 行）：`,
    unnamedFile: "未命名",
    unnamedPicture: "未命名",
    column: (n: number) => `第 ${n} 列`,
    span: (first: string, last: string) => `${first} 至 ${last}`,
    line: (name: string, values: string) => `${name}: ${values}`,
    gaps: "（“?”表示空单元格。）",
    odd: "（不是普通数字的单元格按原样写出。）",
  },
};
