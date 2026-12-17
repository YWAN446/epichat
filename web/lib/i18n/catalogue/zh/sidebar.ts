import type { Catalogue } from "../en";

export const sidebar: Catalogue["sidebar"] = {
  newConversation: "新对话",
  empty: "发送第一条消息后，对话会显示在这里。",
  today: "今天",
  yesterday: "昨天",
  delete: "删除",
  confirmDelete: "确定删除？",
  deleteLabel: (title: string) => `删除对话“${title}”`,
  confirmDeleteLabel: (title: string) => `确认删除对话“${title}”`,
  deleteFailed: "无法删除该对话，请重试。",
  account: {
    label: "账号",
    profile: "个人资料",
    password: "密码",
    tutorial: "教程",
    contactSupport: "联系支持团队",
    usabilityStudy: "可用性研究",
    homepage: "项目主页",
    researcherView: "研究人员视图",
  },
};
