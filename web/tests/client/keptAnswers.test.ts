import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { dropAnswers, keepAnswers, restoreAnswers, takeAnswers, type Answers } from "@/lib/client/keptAnswers";
import { reloadLeaving } from "@/lib/client/staleTab";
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
    keepAnswers(ANN, HALF, tab);
    expect(tab.length).toBe(1);
    expect(takeAnswers(ANN, FIRST, tab)).toEqual(HALF);
    expect(tab.length).toBe(0);
    expect(takeAnswers(ANN, FIRST, tab)).toBeNull();
  });

  it("are never given to another account, and are gone", () => {
    const tab = new TabStorage();
    keepAnswers(ANN, HALF, tab);
    expect(takeAnswers(BEN, FIRST, tab)).toBeNull();
    expect(tab.length).toBe(0);
    expect(takeAnswers(ANN, FIRST, tab)).toBeNull();
  });

  it("keep the account's opaque id with them, and nothing else of the account", () => {
    const tab = new TabStorage();
    keepAnswers(ANN, HALF, tab);
    expect(JSON.parse(tab.getItem("epichat.answers")!)).toEqual({ answers: HALF, account: ANN });
  });

  it("are gone after a save", () => {
    const tab = new TabStorage();
    keepAnswers(ANN, HALF, tab);
    dropAnswers(tab);
    expect(tab.length).toBe(0);
    expect(takeAnswers(ANN, FIRST, tab)).toBeNull();
  });

  it("give the page's own value for a code the form does not know, or a value of the wrong kind", () => {
    const tab = new TabStorage();
    const saved: Answers = { ...HALF, role: "student", experience: "none", goals: ["exploring"], resultsPref: "all", reportFormat: "docx" };
    leave(tab, {
      account: ANN,
      answers: { role: "astronaut", experience: 3, goals: ["learning", "flying"], disease: null, country: ["Kenya"], decisions: 7, affiliation: {}, homeCountry: true, language: undefined, resultsPref: "everything", reportFormat: "txt" },
    });
    expect(takeAnswers(ANN, saved, tab)).toEqual(saved);
    leave(tab, { account: ANN, answers: { ...HALF, goals: ["learning", "learning"] } });
    expect(takeAnswers(ANN, saved, tab)).toEqual({ ...HALF, goals: saved.goals });
    leave(tab, { account: ANN, answers: { ...HALF, goals: "learning" } });
    expect(takeAnswers(ANN, saved, tab)).toEqual({ ...HALF, goals: saved.goals });
    // a field missing, the rest kept
    const rest: Partial<Answers> = { ...HALF };
    delete rest.country;
    leave(tab, { account: ANN, answers: rest });
    expect(takeAnswers(ANN, saved, tab)).toEqual({ ...HALF, country: saved.country });
  });

  it("keep an empty choice as empty: a role or an experience not chosen yet", () => {
    const tab = new TabStorage();
    keepAnswers(ANN, { ...HALF, role: "", experience: "" }, tab);
    expect(takeAnswers(ANN, { ...HALF, role: "student", experience: "a_lot" }, tab)).toEqual({ ...HALF, role: "", experience: "" });
  });

  it("give nothing, and never throw, for what this page did not write", () => {
    const tab = new TabStorage();
    for (const raw of ["not json", "null", "[]", '"answers"', "{}", JSON.stringify({ answers: HALF }), JSON.stringify({ account: ANN }), JSON.stringify({ account: ANN, answers: null }), JSON.stringify({ account: ANN, answers: [HALF] })]) {
      tab.setItem("epichat.answers", raw);
      expect(() => takeAnswers(ANN, FIRST, tab), raw).not.toThrow();
      tab.setItem("epichat.answers", raw);
      expect(takeAnswers(ANN, FIRST, tab), raw).toBeNull();
      expect(tab.length).toBe(0);
    }
  });

  it("are lost, and nothing else, when the tab cannot keep anything (a private window)", () => {
    expect(() => keepAnswers(ANN, HALF, blockedStorage)).not.toThrow();
    expect(takeAnswers(ANN, FIRST, blockedStorage)).toBeNull();
    expect(() => dropAnswers(blockedStorage)).not.toThrow();
    expect(takeAnswers(ANN, FIRST, null)).toBeNull();
  });

  it("are kept when the page goes after the menu's choice, with what was typed until then, and only then", () => {
    const tab = new TabStorage();
    const win = new EventTarget();
    let form = HALF;
    const leaving = reloadLeaving(win, { keep: () => keepAnswers(ANN, form, tab), drop: () => dropAnswers(tab), stay: () => {} });
    win.dispatchEvent(new Event("pagehide"));
    expect(tab.length).toBe(0);
    leaving.start();
    form = { ...HALF, decisions: "School closures and masks" };
    win.dispatchEvent(new Event("pagehide"));
    leaving.stop();
    expect(takeAnswers(ANN, FIRST, tab)).toEqual({ ...HALF, decisions: "School closures and masks" });
  });

  it("go into the form of the page that comes, once, also when React runs the mount effect twice (StrictMode)", () => {
    const tab = new TabStorage();
    keepAnswers(ANN, HALF, tab);
    const put: Answers[] = [];
    restoreAnswers(ANN, FIRST, (answers) => void put.push(answers), tab);
    restoreAnswers(ANN, FIRST, (answers) => void put.push(answers), tab);
    expect(put).toEqual([HALF]);
  });

  it("are the questionnaire's: brought back after mounting, kept when the page goes for the menu's reload, dropped by a save", () => {
    const form = readFileSync("components/ProfileSetup.tsx", "utf8");
    expect(form).toContain("restoreAnswers(accountId, start, (kept) => {");
    for (const name of Object.keys(FIRST)) expect(form, name).toContain(`set${name[0].toUpperCase()}${name.slice(1)}(kept.${name});`);
    expect(form).toContain("const keepAtExit = useEffectEvent(() => keepAnswers(accountId, { role, experience, goals, disease, country, decisions, affiliation, homeCountry, language, resultsPref, reportFormat }));");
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
    keepAnswers(ANN, HALF, tab);
    const put: Answers[] = [];
    restoreAnswers(BEN, FIRST, (answers) => void put.push(answers), tab);
    expect(put).toEqual([]);
    expect(tab.length).toBe(0);
  });
});
