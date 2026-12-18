/**
 * epichat/disease_db.py check_params, with the range text pre-rendered by
 * Python (so "12–18" and "1.0–103.0" come out as the file says) and the
 * value formatting done by the Python-parity helpers. Written in `t`'s
 * language (t.notes.literature): English names the disease by its database
 * key, as Python did; another language by its name, the parameter by the
 * screen's name. The source stays as the database gives it.
 */
import { diseaseNameInText } from "@/lib/client/format";
import type { Catalogue } from "@/lib/i18n/catalogue/en";
import { f1, g4 } from "@/lib/sim/pyformat";
import { lookup, type FlatParam } from "./db";

const DAYS_PER_UNIT: Record<string, number> = { days: 1, weeks: 7, months: 30.44, years: 365.25 };

type Range = { lo: number; hi: number; text: string; data: FlatParam };

function rangeOf(flat: Record<string, FlatParam | null>, param: string): Range | null {
  const data = flat[param];
  if (!data || data.min === null || data.max === null || data.range_text === null) return null;
  return { lo: data.min, hi: data.max, text: data.range_text, data };
}

export function checkParams(
  t: Catalogue,
  disease: string,
  r0: number,
  durInf: number,
  durExp: number | null,
  opts: { pDeath?: number | null; nContacts?: number | null; durImmune?: number | null; pAsymp?: number | null } = {},
): string[] {
  const entry = lookup(disease);
  if (!entry) return [];
  const out: string[] = [];
  const outside = (r: Range, v: number) => !(r.lo <= v && v <= r.hi);
  const said = t.notes.literature;
  const named = t.locale === "en" ? disease : diseaseNameInText(t, disease, entry.display_name);

  let r = rangeOf(entry.flat, "r0");
  if (r && outside(r, r0)) out.push(said.r0(f1(r0), named, r.text, r.data.source));

  r = rangeOf(entry.flat, "infectious_days");
  if (r && outside(r, durInf)) out.push(said.infectiousPeriod(g4(durInf), named, r.text, r.data.source));

  if (durExp !== null && durExp !== undefined) {
    r = rangeOf(entry.flat, "incubation_days");
    if (r && outside(r, durExp)) out.push(said.incubationPeriod(g4(durExp), named, r.text, r.data.source));
  }

  const { pDeath, nContacts, durImmune, pAsymp } = opts;
  if (pDeath !== null && pDeath !== undefined) {
    r = rangeOf(entry.flat, "fatality_rate");
    if (r) {
      const percent = r.data.unit === "percentage";
      const value = percent ? pDeath * 100 : pDeath;
      if (outside(r, value)) out.push((percent ? said.fatalityPercent : said.fatalityShare)(g4(value), named, r.text, r.data.source));
    }
  }

  if (nContacts !== null && nContacts !== undefined) {
    r = rangeOf(entry.flat, "average_contacts_daily");
    if (r && outside(r, nContacts)) out.push(said.contacts(g4(nContacts), named, r.text, r.data.source));
  }

  if (durImmune !== null && durImmune !== undefined) {
    r = rangeOf(entry.flat, "immunity_duration");
    if (r) {
      const factor = DAYS_PER_UNIT[r.data.unit ?? "days"] ?? 1;
      const lo = r.lo * factor;
      const hi = r.hi * factor;
      if (!(lo <= durImmune && durImmune <= hi)) out.push(said.immunityDuration(g4(durImmune), named, `${g4(lo)}–${g4(hi)}`, r.data.source));
    }
  }

  if (pAsymp !== null && pAsymp !== undefined) {
    r = rangeOf(entry.flat, "asymptomatic_fraction");
    if (r) {
      const value = r.data.unit === "percentage" ? pAsymp * 100 : pAsymp;
      if (outside(r, value)) {
        const unit = r.data.unit ?? "";
        const text = g4(pAsymp);
        out.push(unit === "percentage" ? said.asymptomaticPercent(text, named, r.text, r.data.source) : unit === "fraction" ? said.asymptomaticFraction(text, named, r.text, r.data.source) : said.asymptomaticInUnit(text, named, r.text, unit, r.data.source));
      }
    }
  }
  return out;
}
