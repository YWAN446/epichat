import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { dropAnswers, keepAnswers, restoreAnswers, takeAnswers, type Answers } from "@/lib/client/keptAnswers";
import { reloadLeaving } from "@/lib/client/staleTab";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";
import { TabStorage, blockedStorage } from "../helpers/storage";

const ANN = "5f0c6a1e-9a43-4c1b-8f0e-2b7d3c4a1e01";
const BEN = "a7d2e9b4-1c58-4f3a-9e6d-0c8b5a2f7d02";

/** The form as the page opens it for someone with nothing saved yet. */
const FIRST: Answers = {
  role: "", experience: "", goals: [], disease: "", country: "", decisions: "", affiliation: "", homeCountry: "", language: "", resultsPref: "summary", reportFormat: "md",
};
/** Half filled, with names from the English lists and one typed that no list has. */
const HALF: Answers = {
  role: "epidemiologist", experience: "some", goals: ["learning", "deciding"], disease: "Measles", country: "Kenya", decisions: "School closures, à 95 %",
  affiliation: "Emory University", homeCountry: "Narnia", language: "Swahili", resultsPref: "charts", reportFormat: "pdf",
};

/** Writes what a page might have left under the answers' key. */
const leave = (tab: Storage, value: unknown) => tab.setItem("epichat.answers", JSON.stringify(value));

describe("the questionnaire's answers, across a change of language", () => {
  it("come back to the same account, as the form held them, and only once", () => {
    const tab = new TabStorage();
    keepAnswers(en, ANN, HALF, tab);
    expect(tab.length).toBe(1);
    expect(takeAnswers(en, ANN, FIRST, tab)).toEqual(HALF);
    expect(tab.length).toBe(0);
    expect(takeAnswers(en, ANN, FIRST, tab)).toBeNull();
  });

  it("are never given to another account, and are gone", () => {
    const tab = new TabStorage();
    keepAnswers(en, ANN, HALF, tab);
    expect(takeAnswers(en, BEN, FIRST, tab)).toBeNull();
    expect(tab.length).toBe(0);
    expect(takeAnswers(en, ANN, FIRST, tab)).toBeNull();
  });

  it("keep the account's opaque id with them, and nothing else of the account", () => {
    const tab = new TabStorage();
    keepAnswers(en, ANN, HALF, tab);
    // a disease and a country by their code (the next page names them), the rest as the form held it
    expect(JSON.parse(tab.getItem("epichat.answers")!)).toEqual({ answers: { ...HALF, disease: "measles", country: "KEN" }, account: ANN });
  });

  it("are gone after a save", () => {
    const tab = new TabStorage();
    keepAnswers(en, ANN, HALF, tab);
    dropAnswers(tab);
    expect(tab.length).toBe(0);
    expect(takeAnswers(en, ANN, FIRST, tab)).toBeNull();
  });

  it("give the page's own value for a code the form does not know, or a value of the wrong kind", () => {
    const tab = new TabStorage();
    const saved: Answers = { ...HALF, role: "student", experience: "none", goals: ["exploring"], resultsPref: "all", reportFormat: "docx" };
    leave(tab, {
      account: ANN,
      answers: { role: "astronaut", experience: 3, goals: ["learning", "flying"], disease: null, country: ["Kenya"], decisions: 7, affiliation: {}, homeCountry: true, language: undefined, resultsPref: "everything", reportFormat: "txt" },
    });
    expect(takeAnswers(en, ANN, saved, tab)).toEqual(saved);
    leave(tab, { account: ANN, answers: { ...HALF, goals: ["learning", "learning"] } });
    expect(takeAnswers(en, ANN, saved, tab)).toEqual({ ...HALF, goals: saved.goals });
    leave(tab, { account: ANN, answers: { ...HALF, goals: "learning" } });
    expect(takeAnswers(en, ANN, saved, tab)).toEqual({ ...HALF, goals: saved.goals });
    // a field missing, the rest kept
    const rest: Partial<Answers> = { ...HALF };
    delete rest.country;
    leave(tab, { account: ANN, answers: rest });
    expect(takeAnswers(en, ANN, saved, tab)).toEqual({ ...HALF, country: saved.country });
  });

  it("keep a disease and a country by their code, which the next page names in its own language; what no list has as typed", () => {
    const tab = new TabStorage();
    const fr = catalogueFor("fr");
    const zh = catalogueFor("zh");
    keepAnswers(fr, ANN, { ...HALF, disease: "Rougeole", country: "États-Unis", homeCountry: "Côte d\u2019Ivoire" }, tab);
    expect(JSON.parse(tab.getItem("epichat.answers") ?? "{}").answers).toMatchObject({ disease: "measles", country: "USA", homeCountry: "CIV" });
    expect(takeAnswers(zh, ANN, FIRST, tab)).toEqual({ ...HALF, disease: "麻疹", country: "美国", homeCountry: "科特迪瓦" });
    // typed in another form the lists know, or not known at all
    keepAnswers(fr, ANN, { ...HALF, disease: "measles", country: "ken", homeCountry: "Narnia" }, tab);
    expect(takeAnswers(zh, ANN, FIRST, tab)).toEqual({ ...HALF, disease: "麻疹", country: "肯尼亚", homeCountry: "Narnia" });
    keepAnswers(fr, ANN, { ...HALF, disease: "Fièvre de Lassa", country: "" }, tab);
    expect(takeAnswers(zh, ANN, FIRST, tab)).toEqual({ ...HALF, disease: "Fièvre de Lassa", country: "" });
  });

  it("keep an empty choice as empty: a role or an experience not chosen yet", () => {
    const tab = new TabStorage();
    keepAnswers(en, ANN, { ...HALF, role: "", experience: "" }, tab);
    expect(takeAnswers(en, ANN, { ...HALF, role: "student", experience: "a_lot" }, tab)).toEqual({ ...HALF, role: "", experience: "" });
  });

  it("give nothing, and never throw, for what this page did not write", () => {
    const tab = new TabStorage();
    for (const raw of ["not json", "null", "[]", '"answers"', "{}", JSON.stringify({ answers: HALF }), JSON.stringify({ account: ANN }), JSON.stringify({ account: ANN, answers: null }), JSON.stringify({ account: ANN, answers: [HALF] })]) {
      tab.setItem("epichat.answers", raw);
      expect(() => takeAnswers(en, ANN, FIRST, tab), raw).not.toThrow();
      tab.setItem("epichat.answers", raw);
      expect(takeAnswers(en, ANN, FIRST, tab), raw).toBeNull();
      expect(tab.length).toBe(0);
    }
  });

  it("are lost, and nothing else, when the tab cannot keep anything (a private window)", () => {
    expect(() => keepAnswers(en, ANN, HALF, blockedStorage)).not.toThrow();
    expect(takeAnswers(en, ANN, FIRST, blockedStorage)).toBeNull();
    expect(() => dropAnswers(blockedStorage)).not.toThrow();
    expect(takeAnswers(en, ANN, FIRST, null)).toBeNull();
  });

  it("are kept when the page goes after the menu's choice, with what was typed until then, and only then", () => {
    const tab = new TabStorage();
    const win = new EventTarget();
    let form = HALF;
    const leaving = reloadLeaving(win, { keep: () => keepAnswers(en, ANN, form, tab), drop: () => dropAnswers(tab), stay: () => {} });
    win.dispatchEvent(new Event("pagehide"));
    expect(tab.length).toBe(0);
    leaving.start();
    form = { ...HALF, decisions: "School closures and masks" };
    win.dispatchEvent(new Event("pagehide"));
    leaving.stop();
    expect(takeAnswers(en, ANN, FIRST, tab)).toEqual({ ...HALF, decisions: "School closures and masks" });
  });

  it("go into the form of the page that comes, once, also when React runs the mount effect twice (StrictMode)", () => {
    const tab = new TabStorage();
    keepAnswers(en, ANN, HALF, tab);
    const put: Answers[] = [];
    restoreAnswers(en, ANN, FIRST, (answers) => void put.push(answers), tab);
    restoreAnswers(en, ANN, FIRST, (answers) => void put.push(answers), tab);
    expect(put).toEqual([HALF]);
  });

  it("are the questionnaire's: brought back after mounting, kept when the page goes for the menu's reload, dropped by a save", () => {
    const form = readFileSync("components/ProfileSetup.tsx", "utf8");
    expect(form).toContain("restoreAnswers(texts, accountId, start, (kept) => {");
    for (const name of Object.keys(FIRST)) expect(form, name).toContain(`set${name[0].toUpperCase()}${name.slice(1)}(kept.${name});`);
    expect(form).toContain("const keepAtExit = useEffectEvent(() => keepAnswers(texts, accountId, { role, experience, goals, disease, country, decisions, affiliation, homeCountry, language, resultsPref, reportFormat }));");
    expect(form).toContain("reloadLeaving(window, { keep: () => keepAtExit(), drop: () => dropAnswers(), stay: () => {} });");
    // the menu starts the page's leaving, and waits while a save is on its way
    expect(form).toContain("useEffect(() => tellMenu?.({ saving: busy, leave: () => leaving.current?.start() }), [tellMenu, busy]);");
    expect(form).toContain("<LanguageMenu offered={languages} disabled={menu.saving} onBeforeReload={menu.leave} />");
    expect(form).toMatch(/if \(response\?\.status === 204\) \{\s+\/\/[^\n]*\n\s+leaving\.current\?\.stop\(\);\s+dropAnswers\(\);/);
    const page = readFileSync("app/profile/page.tsx", "utf8");
    expect(page).toContain("<QuestionnaireLanguages languages={languages}>");
    expect(page).toContain('accountId={participant.user?.id ?? ""}');
    expect(page).not.toContain("<LanguageMenu");
  });

  it("do not go into the form of another account that signed in meanwhile", () => {
    const tab = new TabStorage();
    keepAnswers(en, ANN, HALF, tab);
    const put: Answers[] = [];
    restoreAnswers(en, BEN, FIRST, (answers) => void put.push(answers), tab);
    expect(put).toEqual([]);
    expect(tab.length).toBe(0);
  });
});
