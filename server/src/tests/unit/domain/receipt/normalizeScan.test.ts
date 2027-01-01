import { describe, expect, test } from "vitest";
import { normalizeScan as normalizeOldScan } from "../../../../../../supabase/functions/scan-receipt/normalize.ts";
import { normalizeScan } from "../../../../domain/receipt/normalizeScan.ts";

const TODAY = "2026-12-11";

const NOTHING = { merchant: null, date: null, total: null, tax: null };

const CASES = [
  {
    name: "pesos become centavos",
    raw: { merchant: " Jollibee ", date: "2026-03-10", total: 450.5, tax: 48.27 },
    fields: { merchant: "Jollibee", date: "2026-03-10", total: 45050, tax: 4827 },
  },
  { name: "amounts printed as text", raw: { total: "\u20b11,234.50", tax: "0.00" }, fields: { ...NOTHING, total: 123450, tax: 0 } },
  { name: "a tax printed as a word becomes zero", raw: { total: 10, tax: "none" }, fields: { ...NOTHING, total: 1000, tax: 0 } },
  { name: "text with two dots", raw: { total: "1.2.3" }, fields: NOTHING },
  { name: "half a centavo rounds up", raw: { total: 0.005 }, fields: { ...NOTHING, total: 1 } },
  { name: "today", raw: { date: TODAY }, fields: { ...NOTHING, date: TODAY } },
  { name: "tomorrow", raw: { date: "2026-12-12" }, fields: NOTHING },
  { name: "the first day of 2000", raw: { date: "2000-01-01" }, fields: { ...NOTHING, date: "2000-01-01" } },
  { name: "the day before 2000", raw: { date: "1999-12-31" }, fields: NOTHING },
  { name: "a day that does not exist", raw: { date: "2026-02-30" }, fields: NOTHING },
  { name: "a month that does not exist", raw: { date: "2026-13-01" }, fields: NOTHING },
  { name: "a date in another order", raw: { date: "10/03/2026" }, fields: NOTHING },
  { name: "a date with a time", raw: { date: "2026-03-10T00:00:00Z" }, fields: NOTHING },
  { name: "a tax equal to the total", raw: { total: 10, tax: 10 }, fields: { ...NOTHING, total: 1000, tax: 1000 } },
  { name: "a tax above the total", raw: { total: 10, tax: 11 }, fields: { ...NOTHING, total: 1000 } },
  { name: "a total of zero", raw: { merchant: "A", total: 0, tax: 0 }, fields: { ...NOTHING, merchant: "A" } },
  { name: "a tax without a total", raw: { tax: 5 }, fields: NOTHING },
  { name: "a negative total", raw: { total: -1, tax: 0 }, fields: NOTHING },
  { name: "a negative total as text", raw: { total: "-1.00" }, fields: NOTHING },
  { name: "a negative tax", raw: { total: 10, tax: -1 }, fields: { ...NOTHING, total: 1000 } },
  { name: "an endless total", raw: { total: Number.POSITIVE_INFINITY, tax: 1 }, fields: NOTHING },
  { name: "a total that is not a number", raw: { total: Number.NaN }, fields: NOTHING },
  { name: "the largest amounts", raw: { total: 21_474_836.47, tax: 21_474_836.47 }, fields: { ...NOTHING, total: 2_147_483_647, tax: 2_147_483_647 } },
  { name: "one centavo above the largest amount", raw: { total: 21_474_836.48 }, fields: NOTHING },
  { name: "a merchant of 255 characters", raw: { merchant: "a".repeat(255) }, fields: { ...NOTHING, merchant: "a".repeat(255) } },
  { name: "a merchant of 256 characters", raw: { merchant: "a".repeat(256) }, fields: { ...NOTHING, merchant: "a".repeat(255) } },
  { name: "spaces before a long merchant", raw: { merchant: `   ${"a".repeat(255)}` }, fields: { ...NOTHING, merchant: "a".repeat(255) } },
  { name: "a merchant cut inside an emoji", raw: { merchant: `${"a".repeat(254)}\u{1f600}` }, fields: { ...NOTHING, merchant: `${"a".repeat(254)}\ud83d` } },
  { name: "a merchant of only spaces", raw: { merchant: "   " }, fields: NOTHING },
  { name: "nested objects", raw: { merchant: { name: "A" }, date: ["2026-03-10"], total: { value: 5 }, tax: [1] }, fields: NOTHING },
  { name: "booleans", raw: { merchant: true, date: true, total: true, tax: false }, fields: NOTHING },
  { name: "unknown keys", raw: { merchant: "A", note: "x", role: "owner" }, fields: { ...NOTHING, merchant: "A" } },
  { name: "a text", raw: "nope", fields: NOTHING },
  { name: "a number", raw: 5, fields: NOTHING },
  { name: "a list", raw: [{ merchant: "A" }], fields: NOTHING },
  { name: "nothing", raw: null, fields: NOTHING },
];

describe("normalizeScan", () => {
  test.each(CASES)("$name", ({ raw, fields }) => {
    const result = normalizeScan(raw, TODAY);
    const oldResult = normalizeOldScan(raw, TODAY);

    expect(result).toStrictEqual(fields);
    expect(result).toStrictEqual(oldResult);
  });
});
