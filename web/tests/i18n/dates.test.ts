import { expect, it } from "vitest";
import { longDate } from "@/lib/i18n/dates";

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
