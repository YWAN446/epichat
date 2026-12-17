import type { Catalogue } from "../en";

export const firstSteps: Catalogue["firstSteps"] = {
  heading: "开始之前",
  signedInNotYou: (email: string, signOut: string) => `当前登录账号：${email}。不是您本人，或者现在不方便？${signOut}`,
  signedInAs: (email: string) => `当前登录账号：${email}。`,
  studyHeading: "可用性研究",
  backToChat: "返回对话",
  tutorialInEnglish: "教程目前只有英文版。",
};
