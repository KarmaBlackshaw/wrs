import { afterAll, beforeAll, expect, test } from "vitest";
import { readSalesTotals } from "../../../../domain/report/readSalesTotals.ts";
import { toDateRange } from "../../../../domain/report/toDateRange.ts";
import { insertProfitRows } from "../../support/insertProfitRows.ts";
import { openReports, type TReports } from "../../support/openReports.ts";

let desk: TReports;

const readTotals = (range: { from: string; to: string }) => desk.db.transaction().execute((trx) => readSalesTotals(trx, toDateRange(range)));

beforeAll(async () => {
  desk = await openReports();
  await insertProfitRows(desk);
});

afterAll(async () => {
  await desk.db.destroy();
});

test("sums and counts the sales of the range without the voided ones", async () => {
  const totals = await readTotals({ from: "2026-06-01", to: "2026-06-10" });

  expect(totals).toEqual({ value: 411, count: 2 });
});

test("gives zero for a range without sales", async () => {
  const totals = await readTotals({ from: "2026-04-01", to: "2026-04-30" });

  expect(totals).toEqual({ value: 0, count: 0 });
});
