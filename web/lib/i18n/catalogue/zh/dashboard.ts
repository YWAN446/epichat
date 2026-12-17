import { commaInt } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

export const dashboard: Catalogue["dashboard"] = {
  tabs: {
    details: "当前对话",
    profile: "个人资料",
  },
  intro: "本次对话已设置和生成的内容：情景、数据、每次运行和报告。",
  sections: {
    scenario: "情景",
    data: "数据",
    parameters: "参数",
    runs: "运行记录",
    report: "报告",
    activity: "操作记录",
  },
  showFewer: "收起",
  activityEmpty: "助手每执行一步，都会在这里列出。",
  report: {
    empty: "请助手撰写报告，报告及其下载链接将显示在这里。",
    facts: (version: number, sections: number, words: number) => `第 ${version} 版 · ${commaInt(sections)} 个部分 · 叙述部分约 ${words} 词`,
    readyLabel: "报告已就绪：",
    ready: (ready: string, title: string, version: number) => `${ready}${title}，第 ${version} 版`,
    lineLabel: "报告",
  },
  downloads: {
    open: "打开",
    starsimCode: "下载 Starsim 代码",
    starsimCodeBusy: "Starsim 代码……",
    starsimCodeAbout: "一个在 Starsim 中重新运行此次模拟的 Python 脚本。",
    failed: "下载失败，请重试。",
  },
};
