import { describe, expect, it, vi } from "vitest";

import { addMemory, countryIso3For, countryLabel, countryOptions, diseaseLabel, forgetAll, loadMemories, loadProfile, memoryAddedLine, patchProfile, removeMemory, updateMemory } from "@/lib/client/profile";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";
import { longDate } from "@/lib/i18n/dates";
import type { Memory } from "@/lib/profile/about";
import { EMPTY_PROFILE } from "@/lib/profile/schema";

describe("the country suggestion input", () => {
  it("resolves a typed name or code to the ISO3, whatever the case, and nothing else", () => {
    expect(countryIso3For(en, "Kenya")).toBe("KEN");
    expect(countryIso3For(en, "kenya")).toBe("KEN");
    expect(countryIso3For(en, "KEN")).toBe("KEN");
    expect(countryIso3For(en, "ken")).toBe("KEN");
    expect(countryIso3For(en, "  Kenya ")).toBe("KEN");
    expect(countryIso3For(en, "Narnia")).toBeNull();
    expect(countryIso3For(en, "")).toBeNull();
  });

  it("shows the name for a code and lists the countries by name", () => {
    expect(countryLabel(en, "KEN")).toBe("Kenya");
    expect(countryLabel(en, null)).toBe("");
    // a code no country has, as typed, even one an object holds
    for (const typed of ["constructor", "__proto__", "toString"]) expect(countryLabel(en, typed)).toBe(typed);
    const options = countryOptions(en);
    expect(options.length).toBeGreaterThan(150);
    const names = options.map((c) => c.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(options.find((c) => c.iso3 === "KEN")).toEqual({ iso3: "KEN", name: "Kenya" });
  });

  it("shows a stored disease key by its name and unknown text as typed", () => {
    expect(diseaseLabel(en, "measles")).toBe("Measles");
    expect(diseaseLabel(en, "Unicorn pox")).toBe("Unicorn pox");
    expect(diseaseLabel(en, null)).toBe("");
  });
});

describe("the Profile tab's requests", () => {
  const MEMORY: Memory = { id: "m1", kind: "preference", text: "Prefers tables", source: "agent", createdAt: "2026-10-09T18:00:00Z" };
  const answering = (status: number, body?: unknown) =>
    vi.fn(async () => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json" } })) as unknown as typeof fetch;
  const offline = () =>
    vi.fn(async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
  // EpiChat's own failure is in the page's language; a route's message is shown as it came, in English, and marked so.
  const SAVE_FAILED = { text: "Could not save. Please try again.", english: false };
  const fr = catalogueFor("fr");

  it("reads and patches the profile", async () => {
    const get = answering(200, { profile: EMPTY_PROFILE });
    expect(await loadProfile(get)).toEqual({ ok: true, profile: EMPTY_PROFILE });
    expect(get).toHaveBeenCalledWith("/api/profile");
    expect(await loadProfile(answering(500))).toEqual({ ok: false });
    expect(await loadProfile(offline())).toEqual({ ok: false });
    const send = answering(200, { profile: { ...EMPTY_PROFILE, goals: ["exploring"] } });
    expect(await patchProfile(en, { goals: ["exploring"] }, send)).toEqual({ ok: true, profile: { ...EMPTY_PROFILE, goals: ["exploring"] } });
    expect(send).toHaveBeenCalledWith("/api/profile", expect.objectContaining({ method: "PATCH", body: JSON.stringify({ goals: ["exploring"] }) }));
    expect(await patchProfile(en, { goals: ["exploring"] }, answering(500, { code: "service_unavailable" }))).toEqual({ ok: false, problem: SAVE_FAILED });
    expect(await patchProfile(en, { goals: ["exploring"] }, offline())).toEqual({ ok: false, problem: SAVE_FAILED });
    expect(await patchProfile(fr, { goals: ["exploring"] }, offline())).toEqual({ ok: false, problem: { text: "Impossible d'enregistrer. Veuillez réessayer.", english: false } });
    // what is sent is the same in every language
    const sendFr = answering(200, { profile: EMPTY_PROFILE });
    await patchProfile(fr, { goals: ["exploring"] }, sendFr);
    expect(sendFr).toHaveBeenCalledWith("/api/profile", expect.objectContaining({ method: "PATCH", body: JSON.stringify({ goals: ["exploring"] }) }));
  });

  it("lists, adds, edits, removes, and forgets memories, carrying the route's message when it has one", async () => {
    const list = answering(200, { memories: [MEMORY] });
    expect(await loadMemories(list)).toEqual({ ok: true, memories: [MEMORY] });
    expect(list).toHaveBeenCalledWith("/api/memories");
    expect(await loadMemories(offline())).toEqual({ ok: false });
    const add = answering(201, { memory: MEMORY });
    expect(await addMemory(en, "preference", "Prefers tables", add)).toEqual({ ok: true, memory: MEMORY });
    expect(add).toHaveBeenCalledWith("/api/memories", expect.objectContaining({ method: "POST", body: JSON.stringify({ kind: "preference", text: "Prefers tables" }) }));
    const FULL = "Your memory list is full (30). Remove one to add another.";
    expect(await addMemory(en, "preference", "Prefers tables", answering(409, { code: "memory_full", message: FULL }))).toEqual({ ok: false, problem: { text: FULL, english: true } });
    expect(await addMemory(fr, "preference", "Prefers tables", answering(409, { code: "memory_full", message: FULL }))).toEqual({ ok: false, problem: { text: FULL, english: true } });
    expect(await addMemory(en, "preference", "Prefers tables", answering(409))).toEqual({ ok: false, problem: SAVE_FAILED });
    expect(await addMemory(en, "preference", "Prefers tables", answering(500))).toEqual({ ok: false, problem: SAVE_FAILED });
    expect(await addMemory(fr, "preference", "Prefers tables", answering(500))).toEqual({ ok: false, problem: { text: fr.profile.saveFailed, english: false } });
    const addFr = answering(201, { memory: MEMORY });
    await addMemory(fr, "preference", "Prefers tables", addFr);
    expect(addFr).toHaveBeenCalledWith("/api/memories", expect.objectContaining({ method: "POST", body: JSON.stringify({ kind: "preference", text: "Prefers tables" }) }));
    const edit = answering(204);
    expect(await updateMemory(en, "m1", { text: "Prefers charts" }, edit)).toEqual({ ok: true });
    expect(edit).toHaveBeenCalledWith("/api/memories/m1", expect.objectContaining({ method: "PATCH", body: JSON.stringify({ text: "Prefers charts" }) }));
    const GONE = "That memory is no longer there.";
    expect(await updateMemory(fr, "m1", { text: "Prefers charts" }, answering(404, { code: "not_found", message: GONE }))).toEqual({ ok: false, problem: { text: GONE, english: true } });
    expect(await updateMemory(fr, "m1", { text: "Prefers charts" }, offline())).toEqual({ ok: false, problem: { text: fr.profile.saveFailed, english: false } });
    const remove = answering(204);
    expect(await removeMemory(en, "m1", remove)).toEqual({ ok: true });
    expect(remove).toHaveBeenCalledWith("/api/memories/m1", expect.objectContaining({ method: "DELETE" }));
    expect(await removeMemory(en, "m1", answering(404, { code: "not_found", message: GONE }))).toEqual({ ok: true });
    expect(await removeMemory(en, "m1", offline())).toEqual({ ok: false, problem: SAVE_FAILED });
    const forget = answering(200, { count: 2 });
    expect(await forgetAll(en, forget)).toEqual({ ok: true });
    expect(forget).toHaveBeenCalledWith("/api/memories", expect.objectContaining({ method: "DELETE" }));
    expect(await forgetAll(en, answering(500))).toEqual({ ok: false, problem: SAVE_FAILED });
    expect(await forgetAll(fr, answering(500))).toEqual({ ok: false, problem: { text: fr.profile.saveFailed, english: false } });
  });

  it("says who added a memory and when, in the page's language", () => {
    expect(memoryAddedLine(en, MEMORY)).toBe("Added by the assistant on 9 October 2026");
    expect(memoryAddedLine(en, { ...MEMORY, source: "participant" })).toBe("Added by you on 9 October 2026");
    expect(memoryAddedLine(fr, MEMORY)).toBe("Ajouté par l'assistant le 9 octobre 2026");
    expect(memoryAddedLine(catalogueFor("es"), { ...MEMORY, source: "participant" })).toBe("Añadido por ti el 9 de octubre de 2026");
    expect(memoryAddedLine(catalogueFor("zh"), MEMORY)).toBe(`由助手于${longDate("zh", new Date(MEMORY.createdAt))}添加`);
  });
});
