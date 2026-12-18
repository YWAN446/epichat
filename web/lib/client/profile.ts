/** The questionnaire's and the Profile tab's browser-side helpers (profile spec, sections 3 and 11). */
import { ownProblem, type Problem } from "@/lib/client/problem";
import type { MemoryKind } from "@/lib/enums";
import { en, type Catalogue } from "@/lib/i18n/catalogue/en";
import { longDate } from "@/lib/i18n/dates";
import type { Memory } from "@/lib/profile/about";
import { countryOptionsOf, foldName } from "@/lib/profile/homeCountry";
import type { ProfileFields, ProfilePatchArgs } from "@/lib/profile/schema";

/** Every country, area and group of countries for the suggestion list, by its name in `t`'s language, in that language's order. */
export function countryOptions(t: Catalogue): { iso3: string; name: string }[] {
  return countryOptionsOf(t, Object.keys(en.names.countries));
}

/** The ISO3 for a typed code, or a name on the page or in English, whatever the capitals and accents; null when none. */
export function countryIso3For(t: Catalogue, text: string): string | null {
  const typed = text.trim();
  if (typed.length === 0) return null;
  const code = typed.toUpperCase();
  if (Object.hasOwn(en.names.countries, code)) return code;
  const wanted = foldName(typed);
  const named = (names: Record<string, string>) => Object.keys(en.names.countries).find((iso3) => foldName(names[iso3] ?? "") === wanted);
  return named(t.names.countries) ?? named(en.names.countries) ?? null;
}

export { homeCountryIso3For, homeCountryOptions } from "@/lib/profile/homeCountry";
export { diseaseKeyFor, diseaseLabel, diseaseOptions } from "@/lib/profile/options";

/** A stored code by its name in `t`'s language; "" for none. */
export function countryLabel(t: Catalogue, iso3: string | null): string {
  if (!iso3) return "";
  return Object.hasOwn(t.names.countries, iso3) ? t.names.countries[iso3] : iso3;
}

/*
 * The tab's requests (profile spec, section 12). Every failure is a problem for the tab, never a throw: EpiChat's own
 * (t.profile.saveFailed), or the route's message, which it writes in the person's language: each in the page's language.
 */

type Done = { ok: true } | { ok: false; problem: Problem };
const JSON_HEADERS = { "Content-Type": "application/json" };
const saveFailed = (t: Catalogue) => ownProblem(t.profile.saveFailed);

/** The route's message when it sent one, else EpiChat's own. */
async function problemOf(t: Catalogue, response: Response): Promise<Problem> {
  const body = (await response.json().catch(() => null)) as { message?: unknown } | null;
  return body && typeof body.message === "string" && body.message.length > 0 ? ownProblem(body.message) : saveFailed(t);
}

export async function loadProfile(send: typeof fetch = fetch): Promise<{ ok: true; profile: ProfileFields } | { ok: false }> {
  try {
    const response = await send("/api/profile");
    const body = (await response.json().catch(() => null)) as { profile?: ProfileFields } | null;
    return response.ok && body?.profile ? { ok: true, profile: body.profile } : { ok: false };
  } catch {
    return { ok: false };
  }
}

export async function patchProfile(t: Catalogue, patch: ProfilePatchArgs, send: typeof fetch = fetch): Promise<{ ok: true; profile: ProfileFields } | { ok: false; problem: Problem }> {
  try {
    const response = await send("/api/profile", { method: "PATCH", headers: JSON_HEADERS, body: JSON.stringify(patch) });
    const body = (await response.json().catch(() => null)) as { profile?: ProfileFields } | null;
    return response.ok && body?.profile ? { ok: true, profile: body.profile } : { ok: false, problem: saveFailed(t) };
  } catch {
    return { ok: false, problem: saveFailed(t) };
  }
}

export async function loadMemories(send: typeof fetch = fetch): Promise<{ ok: true; memories: Memory[] } | { ok: false }> {
  try {
    const response = await send("/api/memories");
    const body = (await response.json().catch(() => null)) as { memories?: Memory[] } | null;
    return response.ok && Array.isArray(body?.memories) ? { ok: true, memories: body.memories } : { ok: false };
  } catch {
    return { ok: false };
  }
}

/** Add one of the participant's own; the cap's refusal carries the route's message. */
export async function addMemory(t: Catalogue, kind: MemoryKind, text: string, send: typeof fetch = fetch): Promise<{ ok: true; memory: Memory } | { ok: false; problem: Problem }> {
  try {
    const response = await send("/api/memories", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ kind, text }) });
    if (response.status === 409) return { ok: false, problem: await problemOf(t, response) };
    const body = (await response.json().catch(() => null)) as { memory?: Memory } | null;
    return response.ok && body?.memory ? { ok: true, memory: body.memory } : { ok: false, problem: saveFailed(t) };
  } catch {
    return { ok: false, problem: saveFailed(t) };
  }
}

export async function updateMemory(t: Catalogue, id: string, patch: { kind?: MemoryKind; text?: string }, send: typeof fetch = fetch): Promise<Done> {
  try {
    const response = await send(`/api/memories/${id}`, { method: "PATCH", headers: JSON_HEADERS, body: JSON.stringify(patch) });
    return response.ok ? { ok: true } : { ok: false, problem: await problemOf(t, response) };
  } catch {
    return { ok: false, problem: saveFailed(t) };
  }
}

/** Remove one; a memory already gone counts as removed. */
export async function removeMemory(t: Catalogue, id: string, send: typeof fetch = fetch): Promise<Done> {
  try {
    const response = await send(`/api/memories/${id}`, { method: "DELETE" });
    return response.ok || response.status === 404 ? { ok: true } : { ok: false, problem: await problemOf(t, response) };
  } catch {
    return { ok: false, problem: saveFailed(t) };
  }
}

export async function forgetAll(t: Catalogue, send: typeof fetch = fetch): Promise<Done> {
  try {
    const response = await send("/api/memories", { method: "DELETE" });
    return response.ok ? { ok: true } : { ok: false, problem: await problemOf(t, response) };
  } catch {
    return { ok: false, problem: saveFailed(t) };
  }
}

/** "Added by the assistant on 9 October 2026" / "Added by you on 9 October 2026", in the page's language. */
export function memoryAddedLine(t: Catalogue, memory: Memory): string {
  const date = longDate(t.locale, new Date(memory.createdAt));
  return memory.source === "agent" ? t.profile.memory.addedByAssistant(date) : t.profile.memory.addedByYou(date);
}
