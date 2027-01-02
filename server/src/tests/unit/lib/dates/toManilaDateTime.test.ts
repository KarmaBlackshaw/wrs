import { expect, test } from "vitest";
import { toManilaDateTime } from "../../../../lib/dates/toManilaDateTime.ts";

test.each([
  { at: "2026-06-10T15:59:59.999Z", text: "2026-06-10 23:59" },
  { at: "2026-06-10T16:00:00.000Z", text: "2026-06-11 00:00" },
  { at: "2025-12-31T16:00:00.000Z", text: "2026-01-01 00:00" },
  { at: "2026-06-10T04:05:59.999Z", text: "2026-06-10 12:05" },
])("writes $at as $text", ({ at, text }) => {
  expect(toManilaDateTime(new Date(at))).toBe(text);
});
