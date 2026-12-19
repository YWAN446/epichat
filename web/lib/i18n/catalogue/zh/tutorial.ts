import { commaInt } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

// 练习 is the practice run (the glossary's term), never 运行, which is a run of the model. A part of the screen is named by
// its label, passed in, between “ and ”: a section before 部分, the Profile tab before 标签页; the Dashboard as a name, bare.
export const tutorial: Catalogue["tutorial"] = {
  cards: {
    start: "5 分钟的练习。您将设置一次小规模的疫情暴发，运行模拟并查看结果。这里的任何内容都不会被发送或保存。",
    list: "您的对话都列在这里。每个对话都保存着各自的情景、运行和报告。",
    listFolded: "这个按钮后面是您的对话列表。每个对话都保存着各自的情景、运行和报告。",
    conversation: "您在这里与助手交谈：用日常语言提问，或点击一条建议回复。",
    dashboard: (dashboard: string, profile: string) => `${dashboard}记录着这个对话的全部内容：情景、数据、每次运行和报告。“${profile}”标签页中是您自己的设置。`,
    dashboardFolded: (dashboard: string, profile: string) => `这个按钮后面是${dashboard}，它记录着这个对话的全部内容：情景、数据、每次运行和报告。“${profile}”标签页中是您自己的设置。`,
    example: "先从提问开始。像这样的示例可以帮您快速上手；之后您可以输入任何内容。",
    proposal: "助手提出了一套设置，并在继续之前先征求您的意见。建议回复位于回答下方。",
    openScenario: (dashboard: string, scenario: string) => `您在对话中提问，${dashboard}则保存记录。打开“${scenario}”部分，查看助手刚刚提出的设置。`,
    scenario: "目前的设置：疾病、地点，以及将要模拟的内容。",
    dataReply: "助手在查找任何资料之前都会先询问您。点击这条回复，获取肯尼亚的真实数据。",
    dataFetched: "助手已获取数据，并说明了它找到的内容。",
    openData: (data: string) => `每个数字都有来源。打开“${data}”部分，查看人口、出生率和疫苗接种率的出处。`,
    data: "每个数值及其来源和年份。",
    runReply: "建议回复可以省去打字。点击这一条来运行模拟。",
    runDone: "运行已完成。回答中给出了主要数字。",
    openRuns: (dashboard: string, runs: string) => `这次运行也会显示在${dashboard}中。打开“${runs}”部分。`,
    runs: "每次运行的关键数字，以及疫情暴发的图表。",
    incidence: (incidence: string) => `同一次运行，换个角度来看。将图表切换到“${incidence}”。`,
    chart: "每日新发感染。其他按钮从不同角度展示同一次运行。",
    option: "试试另一种设想。这会加入一次集中接种，然后重新运行。",
    bothRuns: "现在两次运行都在这里，上下排列，便于您比较。",
    openParameters: (parameters: string) => `打开“${parameters}”部分，查看这些运行所用的确切数值。`,
    parameters: "这些运行所用的确切数值都在这里，并注明了每个数值的来源。",
    reportReply: "完成后，请助手生成一份报告。",
    reportWritten: "助手已写好报告。",
    // the report is named once: the section's label is the other
    openReport: (dashboard: string, report: string) => `刚写好的内容及其下载文件都在${dashboard}中。打开“${report}”部分。`,
    downloads: (next: string) => `如有需要，可以用 HTML 或 Markdown 格式打开练习报告，然后点击“${next}”。`,
    // the profile is named once: the tab's label is the other
    openProfile: (profile: string) => `您的资料会影响助手的回答方式。打开“${profile}”标签页。`,
    profile: "这些是您注册时填写的答案。在这里修改，助手就会随之调整。",
    finish: (dashboard: string) => `教程到此结束。随着您的使用，${dashboard}会逐步充实起来。`,
    openDashboard: (dashboard: string) => `点击“${dashboard}”将其打开。`,
    question: "助手会先询问，而不是自行假设。点击这条回复来回答。",
  },
  band: {
    practice: "练习",
    step: (step: number, last: number) => `第 ${step} 步，共 ${commaInt(last)} 步`,
    finished: "完成",
  },
  buttons: {
    start: "开始",
    next: "下一步",
    skipStep: "跳过此步",
    end: "退出教程",
    skipTutorial: "跳过教程",
    ownConversation: "开始我自己的对话",
  },
  answering: "助手正在回答……",
  name: "教程",
  list: {
    title: "练习",
    note: "这是一段录制的示例。您自己的对话将列在这里。",
  },
  placeholder: "练习中无法输入。",
  noReportYet: "向助手请求报告后，报告及其下载链接会显示在这里。",
  practiceReport: "在您自己的对话中可以下载 Word 和 PDF 格式。",
  reportNotFound: "练习报告只提供 HTML 或 Markdown 格式。",
  profile: {
    note: "您可以在自己的对话中编辑个人资料。",
    experience: "建模经验",
    goals: "目标",
    notSet: "未设置",
  },
  conversationInEnglish: "练习对话目前只有英文版。",
};
