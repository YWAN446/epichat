import { expect, it } from "vitest";
import { longDate, shortDate } from "@/lib/i18n/dates";

it("writes a long date in each language, English as today", () => {
  const d = new Date(Date.UTC(2026, 11, 14));
  expect(longDate("en", d)).toBe("14 December 2026");
  expect(longDate("es", d)).toBe("14 de diciembre de 2026");
  expect(longDate("fr", d)).toBe("14 décembre 2026");
  expect(longDate("zh", d)).toBe("2026年12月14日");
});

it("reads the day in UTC, as the English dates do today", () => {
  const lateEvening = new Date(Date.UTC(2026, 11, 14, 23, 30));
  for (const locale of ["en", "es", "fr", "zh"] as const) expect(longDate(locale, lateEvening)).toBe(longDate(locale, new Date(Date.UTC(2026, 11, 14))));
  expect(longDate("en", lateEvening)).toBe(new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(lateEvening));
});

it("writes a short date in the browser's zone, English exactly as the sidebar wrote it, the others by the platform", () => {
  const thisYear = new Date(2026, 8, 30, 23, 30);
  const lastYear = new Date(2025, 11, 25, 0, 15);
  expect([shortDate("en", thisYear, false), shortDate("en", lastYear, true)]).toEqual(["Sep 30", "Dec 25, 2025"]);
  expect([shortDate("es", thisYear, false), shortDate("es", lastYear, true)]).toEqual(["30 sept", "25 dic 2025"]);
  expect([shortDate("fr", thisYear, false), shortDate("fr", lastYear, true)]).toEqual(["30 sept.", "25 déc. 2025"]);
  expect([shortDate("zh", thisYear, false), shortDate("zh", lastYear, true)]).toEqual(["9月30日", "2025年12月25日"]);
});
