import type { Catalogue } from "../en";

export const common: Catalogue["common"] = {
  run: (n: number) => `第 ${n} 次运行`,
  save: "保存",
  cancel: "取消",
  retry: "重试",
  opensInNewTab: "（在新标签页中打开）",
  loadingCurve: "正在加载曲线……",
};
