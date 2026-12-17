import { commaInt } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

export const chat: Catalogue["chat"] = {
  stages: {
    understand: "理解",
    configure: "配置",
    ground: "结合数据",
    run: "运行",
    interpret: "解读",
    report: "报告",
  },
  stageHints: {
    understand: "请描述您想建模的疫情暴发：疾病、地点，以及您想了解的问题。",
    configure: "请检查配置。确认无误后，结合真实数据。",
    ground: "已应用真实数据。准备好后即可运行模拟。",
    run: "模拟正在运行，通常需要一到两分钟。",
    interpret: "查看结果，修改设置后再次运行，或请求生成报告。",
    report: "报告已生成。可在仪表板的“报告”部分下载，或提出修改要求。",
  },
  stagesLabel: "工作流程阶段",

  welcome: {
    heading: "您今天想探索哪种传染病情景？",
    tutorialOffer: "第一次来，还是想温习一下？花 5 分钟快速了解。",
    takeTutorial: "开始教程",
    notNow: "以后再说",
    tryAnExample: "或试试示例",
    questions: (address: string) => `关于 EpiChat 的问题：${address}。`,
    profileHint: "您的个人资料会影响回答。可在仪表板的“个人资料”标签页中编辑。",
  },

  recap: {
    label: "目前的决定",
    more: (n: number) => `还有 ${commaInt(n)} 项`,
  },
  suggestedReplies: "建议回复",

  composer: {
    label: "消息",
    placeholder: "给 EpiChat 发消息",
    working: "处理中……",
    send: "发送",
    stop: "停止",
    stopping: "正在停止……",
    stopReply: "停止回复",
    stoppingReply: "正在停止回复",
    tooLong: (max: number) => `消息过长。请保持在 ${max} 个字符以内。`,
  },

  reply: {
    interrupted: "回复已中断，请重试。",
    stopFailed: "无法停止回复，回复将继续直到结束。",
    stopSlow: "已请求停止回复，但没有响应。请重新加载页面，查看保留了哪些内容。",
    stoppedNothing: "在执行任何操作之前已停止。",
    backInTheBox: (stopped: string) => `${stopped}您的消息已放回输入框。`,
  },

  attach: {
    label: "附加计数：CSV 或文本文件，或表格图片",
    reading: "正在读取附件",
    readingPicture: "正在读取图片，可能需要半分钟。",
    addedFromFile: (rows: number, name: string) => `已从 ${name} 添加 ${commaInt(rows)} 行。请说明这些数据是什么（病例还是死亡、地点、按日还是按周），然后发送。`,
    readFromPicture: (rows: number, name: string) => `已从 ${name} 读取 ${commaInt(rows)} 行。读取结果可能有误：发送前请对照图片核对每个数字。`,
    readFromUnnamedPicture: (rows: number) => `已从图片中读取 ${commaInt(rows)} 行。读取结果可能有误：发送前请对照图片核对每个数字。`,
    unsupported: "EpiChat 可以从 CSV 或文本文件、或表格图片（PNG 或 JPEG）中读取计数。请先将电子表格另存为 CSV。",
    pictureFailed: "暂时无法读取图片。请稍后重试，或直接输入或粘贴计数。",
    pictureTooNarrow: "图片太长太窄，无法一次读取。请将其切分为每部分约 50 行，再逐一附加。",
    signedOut: "您的登录已失效。请重新加载页面并再次登录。",
    pictureUnopened: "无法打开图片。请尝试 PNG 或 JPEG 文件。",
    fileUnopened: (name: string) => `无法打开 ${name}。请重新选择文件。`,
    pictureTooLarge: (name: string) => `${name} 太大。请使用小于 12 MB 的图片。`,
    fileUnreadable: (name: string) => `无法读取 ${name}。请重试，或直接输入或粘贴计数。`,
    unnamedFileUnreadable: "无法读取该文件。请重试，或直接输入或粘贴计数。",
    raggedLine: (line: number, name: string) =>
      `${name} 的第 ${line} 行与其他行无法对齐，因此无法确定其中数字的位置。请使用每行列数相同的 CSV 文件（像 1,234 这样的数字需要加引号，或去掉逗号）。`,
    tooManyColumns: (name: string, max: number) => `${name} 超过 ${commaInt(max)} 列。请只保留日期和计数，然后重新附加。`,
    tooLargeForTable: (name: string, max: number) => `${name} 太大，不可能是计数表。一次拟合最多使用 ${commaInt(max)} 个计数。`,
    notATable: (name: string) => `无法将 ${name} 读取为表格。请使用每天或每周一行的 CSV 文件。`,
    noNumbers: (name: string) => `在 ${name} 中没有找到数字列。`,
    tooManyRows: (name: string, rows: number, max: number) =>
      `${name} 有 ${rows} 行。一次拟合最多使用 ${commaInt(max)} 个计数：请缩短表格，或将每日数据汇总为每周数据，然后重新附加。`,
    unnamedPictureNoNumbers: "在图片中没有找到数字列。",
    unnamedPictureTooManyRows: (rows: number, max: number) =>
      `图片有 ${rows} 行。一次拟合最多使用 ${commaInt(max)} 个计数：请缩短表格，或将每日数据汇总为每周数据，然后重新附加。`,
    countsTooLong: (length: number, max: number) =>
      `加入这些计数后，消息长度为 ${length} 个字符，而一条消息最多 ${max} 个字符。请缩短表格或已输入的内容，然后重新附加。`,
  },

  shell: {
    resizeConversations: "调整对话列表栏的宽度",
    resizeDashboard: "调整仪表板栏的宽度",
  },
};
