import { expect, it } from "vitest";
import { toReportDay } from "../../../../domain/dailyReport/toReportDay.ts";

it.each([
  { name: "the day just before midnight in Manila", now: "2026-03-09T15:59:59.999Z", date: undefined, expected: "2026-03-09" },
  { name: "the next day at midnight in Manila", now: "2026-03-09T16:00:00.000Z", date: undefined, expected: "2026-03-10" },
  { name: "the date that was asked for", now: "2026-03-09T16:00:00.000Z", date: "2026-01-31", expected: "2026-01-31" },
])("reports $name", ({ now, date, expected }) => {
  expect(toReportDay({ date, now: new Date(now) }).date).toBe(expected);
});
