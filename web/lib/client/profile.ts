/** The questionnaire's and the Profile tab's browser-side helpers (profile spec, sections 3 and 11). */
import names from "@/data/country_names.json";
import { ownProblem, problemAsItCame, type Problem } from "@/lib/client/problem";
import type { MemoryKind } from "@/lib/enums";
import type { Catalogue } from "@/lib/i18n/catalogue/en";
import { longDate } from "@/lib/i18n/dates";
import type { Memory } from "@/lib/profile/about";
import type { DiseaseOption } from "@/lib/profile/options";
import type { ProfileFields, ProfilePatchArgs } from "@/lib/profile/schema";

export const COUNTRY_NAMES = names as Record<string, string>;

/** Every country for the suggestion list, by name. */
export const COUNTRY_OPTIONS: { iso3: string; name: string }[] = Object.entries(COUNTRY_NAMES)
  .map(([iso3, name]) => ({ iso3, name }))
  .sort((a, b) => a.name.localeCompare(b.name));

/** The ISO3 for a typed name or code (case-insensitive), or null. */
export function countryIso3For(text: string): string | null {
  const typed = text.trim();
  if (typed.length === 0) return null;
  const code = typed.toUpperCase();
  if (Object.hasOwn(COUNTRY_NAMES, code)) return code;
  const wanted = typed.toLowerCase();
  return COUNTRY_OPTIONS.find((country) => country.name.toLowerCase() === wanted)?.iso3 ?? null;
}

export { HOME_COUNTRY_OPTIONS, homeCountryIso3For } from "@/lib/profile/homeCountry";

/** The name for a stored code; "" for none. */
export function countryLabel(iso3: string | null): string {
  return iso3 ? (COUNTRY_NAMES[iso3] ?? iso3) : "";
}

/** The display name for a stored disease key, else the text as typed; "" for none. */
export function diseaseLabel(value: string | null, diseases: DiseaseOption[]): string {
  if (!value) return "";
  return diseases.find((disease) => disease.key === value)?.name ?? value;
}

/*
 * The tab's requests (profile spec, section 12). Every failure is a problem for the tab, never a throw: EpiChat's own
 * (t.profile.saveFailed) in the page's language, or the route's message as it came, in English.
 */

type Done = { ok: true } | { ok: false; problem: Problem };
const JSON_HEADERS = { "Content-Type": "application/json" };
const saveFailed = (t: Catalogue) => ownProblem(t.profile.saveFailed);

/** The route's message when it sent one, else EpiChat's own. */
async function problemOf(t: Catalogue, response: Response): Promise<Problem> {
  const body = (await response.json().catch(() => null)) as { message?: unknown } | null;
  return body && typeof body.message === "string" && body.message.length > 0 ? problemAsItCame(body.message) : saveFailed(t);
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
