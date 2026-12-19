// Register: 您 where a pronoun is needed; Simplified characters, mainland terms; full-width punctuation, no space between
// Chinese words, a space between Chinese and a Latin word or a number.
import { commaInt } from "../../sim/pyformat";
import type { Catalogue } from "./en";
import { activity } from "./zh/activity";
import { charts } from "./zh/charts";
import { results } from "./zh/results";
import { report } from "./zh/report";
import { profile } from "./zh/profile";
import { firstSteps } from "./zh/firstSteps";
import { tutorial } from "./zh/tutorial";
import { chat } from "./zh/chat";
import { suggestions } from "./zh/suggestions";
import { data } from "./zh/data";
import { common } from "./zh/common";
import { dashboard } from "./zh/dashboard";
import { interventions } from "./zh/interventions";
import { parameters } from "./zh/parameters";
import { quantities } from "./zh/quantities";
import { share } from "./zh/share";
import { sidebar } from "./zh/sidebar";
import { names } from "./zh/names";
import { notes } from "./zh/notes";
import { problems } from "./zh/problems";

export const zh: Catalogue = {
  locale: "zh",
  common,
  languageMenu: {
    label: "语言",
    unsavedProfile: "更改语言会刷新页面，您在个人资料中未保存的更改将会丢失。仍要更改吗？",
  },
  header: {
    conversations: "对话列表",
    chat: "对话",
    share: "分享",
    dashboard: "仪表板",
    dashboardShort: "仪表板",
  },
  chat,
  suggestions,
  sidebar,
  share,
  dashboard,
  activity,
  quantities,
  interventions,
  parameters,
  data,
  charts,
  results,
  report,
  notes,
  problems,
  profile,
  firstSteps,
  tutorial,
  signIn: {
    tagline: "用日常语言提出流行病学问题，获得经过验证、基于真实数据的 Starsim 模拟。这是 Emory University 的研究原型。",
    googleDidNotFinish: "Google 登录未完成。请重试，或使用您的邮箱地址。",
    aboutHeading: "关于 EpiChat 及其研究",
    openToAnyone: "EpiChat 免费向所有年满 18 岁的人开放。",
    openToInstitutions: "EpiChat 免费向年满 18 岁、拥有参与机构邮箱地址的人开放。",
    about: (who: string, privacy: string, terms: string) =>
      `${who}您的对话以及您使用本应用的记录会被保存，并用于改进 EpiChat，详见《${privacy}》。EpiChat 也是一项可用性研究的对象。是否参与研究由您决定：首次登录后，您需要同意《${terms}》，并选择是否加入研究。`,
    privacyNotice: "隐私声明",
    termsOfUse: "使用条款",
    questions: (address: string) => `如有疑问，请联系：${address}`,

    unconfirmedAccount: "此账号的邮箱地址尚未确认，因此系统已将您退出登录。请使用发送到该地址的验证码登录，以确认该地址。",
    ineligibleAccount: "此账号无法使用 EpiChat，因此系统已将您退出登录。EpiChat 仅向参与机构的邮箱地址开放。",
    ifMistakenWriteTo: (reason: string, address: string) => `${reason}如果您认为有误，请发送邮件至 ${address}。`,
    ifMistakenWriteToTeam: (reason: string) => `${reason}如果您认为有误，请联系 EpiChat 团队。`,

    signInHeading: "登录",
    signUpHeading: "注册账号",
    resetHeading: "设置或重置密码",
    codeHeading: "输入登录验证码",
    confirmHeading: "确认您的邮箱地址",
    continueWithGoogle: "使用 Google 账号继续",
    or: "或",
    emailLabel: "邮箱地址",
    passwordsDiffer: "两次输入的密码不一致。",
    codeAccepted: "验证码已通过，您已登录。请设置密码。",
    codeSentTo: (email: string) => `我们已将八位验证码发送至 ${email}。`,
    codeSentIfAccount: (email: string) => `如果 ${email} 已注册账号，我们已向该地址发送八位验证码。`,
    codeArrives: (sent: string) => `${sent}邮件可能需要一分钟左右才能送达，也请查看垃圾邮件文件夹。`,
    signInCodeLabel: "登录验证码",
    emailCodeLabel: "邮件中的验证码",
    codePlaceholder: "8 位数字",
    checking: "正在验证……",
    signInButton: "登录",
    confirmAndSignIn: "确认并登录",
    savePasswordAndSignIn: "保存密码并登录",
    continueWithoutPassword: "暂不设置新密码，直接继续",
    resendCode: "重新发送验证码",
    resendCodeIn: (seconds: number) => `重新发送验证码（${commaInt(seconds)} 秒后）`,
    differentAddress: "使用其他邮箱地址",
    creating: "正在注册……",
    createAccount: "注册",
    haveAccount: "已有账号？登录",
    resetExplained: "我们会通过邮件向您发送验证码，您可以用它设置新密码。如果您此前只用邮件验证码登录，也可以用这种方式设置第一个密码。",
    sending: "正在发送……",
    emailMeCode: "发送验证码到我的邮箱",
    backToSignIn: "返回登录",
    signingIn: "正在登录……",
    emailMeSignInCode: "改用邮件验证码登录",
    forgotPassword: "忘记密码？",
    newHere: "新用户？注册账号",
    show: "显示",
    hide: "隐藏",
    passwordFields: {
      password: { label: "密码", show: "显示密码", hide: "隐藏密码" },
      newPassword: { label: "新密码", show: "显示新密码", hide: "隐藏新密码" },
      again: { label: "再次输入密码", show: "显示再次输入的密码", hide: "隐藏再次输入的密码" },
    },
    passwordRules: {
      label: "密码要求",
      length: (min: number) => `至少 ${commaInt(min)} 个字符`,
      letter: "一个字母（a 到 z）",
      digit: "一个数字",
      special: "一个特殊字符，例如 ! @ # -",
      met: "（已满足）",
      notMet: "（尚未满足）",
    },
    humanCheckAsking: "请在下方的框中确认您是真人。",

    enterAddress: "请先输入您的邮箱地址。",
    fullAddress: "请输入完整的邮箱地址，例如 name@example.org。",
    useDomain: (domain: string) => `请使用您的 @${domain} 邮箱地址。`,
    notConfirmedNewCode: "此邮箱地址尚未确认。我们已发送新的验证码，用于确认该地址。",
    notConfirmedOldCode: "此邮箱地址尚未确认。请输入您注册时我们发送的验证码，或一分钟后重新获取。",
    problems: {
      tooMany: "尝试次数过多。请等待一分钟后重试。",
      unreachable: "无法连接登录服务。请检查网络连接后重试。",
      codeExpired: "该验证码无效或已过期。请检查后重新输入，或重新获取。",
      weakPassword: "该密码未被接受。请换一个更长或不那么常见、且符合要求的密码。",
      samePassword: "这是您当前使用的密码。请选择其他密码。",
      alreadyAnAccount: "该邮箱地址已有账号，请直接登录。如果您此前只用邮件验证码登录，可以通过“忘记密码？”设置密码。",
      signupClosed: "目前暂不开放注册新账号。",
      addressRefused: "该邮箱地址未被接受。请检查是否有输入错误。",
      cannotEmailAddress: "目前无法向该地址发送邮件。",
      accountOff: "此账号已被停用。如果您认为有误，请联系团队。",
      googleNotSetUp: "Google 登录尚未设置。请使用您的邮箱地址。",
      humanCheckFailed: "无法确认填写此表单的是真人。请刷新页面后重试。内容拦截插件可能会阻止验证：请在此页面上允许验证。",
      noPasswordYet: "该邮箱地址和密码与任何账号都不匹配。如果您此前只用邮件验证码登录，您还没有密码：请选择“改用邮件验证码登录”，或通过“忘记密码？”设置密码。",
      signInFailed: "登录失败。请重试。",
      createFailed: "无法创建账号。请重试。",
      cannotConfirm: "目前无法确认新账号。请联系团队。",
      sendFailed: "验证码发送失败。请等待一分钟后重试。",
      saveFailed: "无法保存密码。请重试。",
      googleDidNotStart: "无法启动 Google 登录。请重试，或使用您的邮箱地址。",
    },
  },
  legal: {
    englishOnly: "此部分为英文。",
  },
  names,
};
