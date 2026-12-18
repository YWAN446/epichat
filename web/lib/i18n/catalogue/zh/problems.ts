import { commaInt } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

export const problems: Catalogue["problems"] = {
  notices: {
    stopped: "此回复在完成前已停止。到此为止已完成的内容已保留。",
    time_limit: "此回复超时，已被截断：一次回复最多可用五分钟。到此为止已完成的内容已保留。请让我继续。",
  },
  cutOff: "此回复已达到长度上限，已被截断。请让我继续。",
  webError: (code: string) => `网络搜索或阅读网页出错：${code}`,
  discards: {
    refusal: "我无法协助处理该请求。我们回到疫情模拟上来吧：您想模拟什么？",
    paused: "该搜索耗时过长，超出了我在一次回复中能继续的范围。请再问我一次，我会接着进行。",
    tool_limit: "这需要的步骤超出了一条消息所允许的数量。请尝试提出更具体的问题。",
    max_tokens: "该回复在完成前超出了长度上限。请尝试一次少问一些。",
    empty: "没有收到回复，请重试。",
  },
  timeLimitNothing: "所用时间超过了一次回复的上限（五分钟），且未能保留任何内容。请尝试更小的一步，例如更短或规模更小的运行。",
  chat: {
    unreadable: "无法读取该请求，请刷新页面。",
    empty: "请先输入消息。",
    unavailable: "处理时出错（这是技术错误，并非您的请求有问题）。请重试，对话内容完好无损。",
    conversationInvalid: "此对话已无法继续，请开始新的对话。",
    conversationNotFound: "该对话已不可用，请开始新的对话。",
  },
  limits: {
    daily: (messages: number) => `您已达到今天 ${commaInt(messages)} 条消息的上限。上限将在美国东部时间午夜重置。`,
    monthlyBudget: "EpiChat 本月的预算已用完，下月 1 日将恢复可用。",
  },
  refusals: {
    sign_in: "请登录。",
    forbidden: "此账户无权使用 EpiChat。",
    consent: "请先完成“开始之前”页面上的步骤，再继续。",
    profile: "请先介绍一下您自己，再继续。",
  },
  picture: {
    unreadable: "无法读取图片。请使用小于 3 MB 的 PNG 或 JPEG 文件。",
    noTable: "图片中没有找到计数表。EpiChat 读取的是数字表格，而不是图表：请改为输入或粘贴计数。",
    notRead: "无法将图片读取为表格。请尝试只含该表格的更清晰的图片，或直接输入或粘贴计数。",
    unavailable: "暂时无法读取图片。请稍后重试，或直接输入或粘贴计数。",
  },
  routes: {
    failed: "出了点问题，请重试。",
    tryAgain: "请重试。",
    noSuchDisease: "没有这种疾病。",
    memoryFull: (cap: number) => `您的记忆列表已满（${commaInt(cap)} 条）。请删除一条后再添加。`,
    memoryGone: "该条记忆已不存在。",
    badFormat: "format 必须是 md、html、docx 或 pdf。",
    reportGone: "该报告已不可用。",
    exportsUnavailable: "Word 和 PDF 导出暂时不可用。Markdown 和 HTML 仍可使用。",
    runGone: "该次运行已不可用。",
    scriptUnsupported: "此次运行的保存形式已无法再生成其 Starsim 代码。请重新运行该情景以下载其代码。",
    scriptUnavailable: "此次运行的 Starsim 代码暂时不可用，请重试。",
    conversationRequired: "必须提供 conversationId。",
    conversationGone: "该对话已不可用。",
    nothingToShare: "暂无可分享的内容。",
    noSuchReply: "没有这条回复。",
    notStopped: "无法停止回复。",
  },
  technicalDetail: "技术细节",
};
