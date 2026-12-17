import type { Catalogue } from "../en";

export const common: Catalogue["common"] = {
  run: (n: number) => `第 ${n} 次运行`,
  days: "天数",
  loadingCurve: "正在加载曲线……",
  signOut: "退出登录",
  close: "关闭",
  working: "处理中……",
};
