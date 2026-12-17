import { commaInt } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

export const share: Catalogue["share"] = {
  heading: "分享此对话",
  explanation: "任何拥有链接的人都可以阅读此对话的当前内容。您的邮箱不会显示。",
  linkLabel: "分享链接",
  copy: "复制",
  copied: "已复制",
  snapshot: (date: string, turns: number) => `快照时间：${date} · ${commaInt(turns)} 轮对话`,
  update: "更新快照",
  stop: "停止分享",
  create: "创建链接",
  nothingYet: "暂无可分享的内容。",
  failed: "出了点问题，请重试。",
  page: {
    takenOn: (date: string) => `EpiChat 对话快照，由一位用户于${date}分享`,
    viewReport: "查看报告",
    noReport: "尚未撰写报告。",
    footer: "EpiChat 是 Emory University 的研究原型。",
    unavailable: "此分享的对话已不可用。",
  },
};
