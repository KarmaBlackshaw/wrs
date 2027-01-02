import { afterAll, beforeAll, expect, test } from "vitest";
import { insertDrawerParts } from "../../support/insertDrawerParts.ts";
import { insertDrawerSession } from "../../support/insertDrawerSession.ts";
import { openReports, type TReports } from "../../support/openReports.ts";
import { REPORT_EDGES } from "../../support/reportEdges.ts";
import { toExpectedColumns } from "../../support/toExpectedColumns.ts";
import { toReportId } from "../../support/toReportId.ts";

const { from, to, before, first, noon, last, after } = REPORT_EDGES;

let desk: TReports;

beforeAll(async () => {
  desk = await openReports();
});

afterAll(async () => {
  await desk.db.destroy();
});

test("every session opened in the range shows its cash, newest first and then by id", async () => {
  const { db, ids } = desk;
  const openId = toReportId(802);
  const closed = { db, closedAt: after };

  await insertDrawerSession({
    ...closed,
    id: toReportId(801),
    cashierId: ids.cora,
    openedAt: first,
    createdAt: before,
    openingCash: 1000,
    expectedCash: 2000,
    countedCash: 2500,
    variance: 500,
  });

  await insertDrawerSession({ db, id: openId, cashierId: ids.ben, openedAt: last, openingCash: 2_000_000_000 });

  await insertDrawerParts({
    desk,
    sessionId: openId,
    createdAt: last,
    parts: {
      sales: [
        { amount: 2_000_000_000, paymentType: "cash" },
        { amount: 2_000_000_000, paymentType: "cash" },
        { amount: 7, paymentType: "e_wallet" },
      ],
      payments: [{ amount: 11, method: "cash" }],
      expenses: [3],
    },
  });

  await insertDrawerSession({
    ...closed,
    id: toReportId(803),
    cashierId: ids.cora,
    openedAt: noon,
    openingCash: 3000,
    expectedCash: 3100,
    countedCash: 3050,
    variance: -50,
  });

  await insertDrawerSession({
    ...closed,
    id: toReportId(804),
    cashierId: ids.ben,
    openedAt: noon,
    openingCash: 4000,
    expectedCash: 4200,
    countedCash: 4100,
    variance: -100,
  });

  await insertDrawerSession({ ...closed, id: toReportId(805), cashierId: ids.cora, openedAt: before, createdAt: noon });
  await insertDrawerSession({ ...closed, id: toReportId(806), cashierId: ids.cora, openedAt: after, createdAt: noon });

  const report = await desk.read({ slug: "cashier-variance", query: { from, to } });

  expect(report).toEqual({
    columns: toExpectedColumns([
      ["opened", "Opened", "datetime"],
      ["cashier", "Cashier", "text"],
      ["opening", "Opening", "money"],
      ["expected", "Expected", "money"],
      ["counted", "Counted", "money"],
      ["variance", "Variance", "money"],
    ]),
    rows: [
      { opened: last, cashier: "Ben Uy", opening: 2_000_000_000, expected: 6_000_000_008, counted: null, variance: null },
      { opened: noon, cashier: "Ben Uy", opening: 4000, expected: 4200, counted: 4100, variance: -100 },
      { opened: noon, cashier: "Cora Reyes", opening: 3000, expected: 3100, counted: 3050, variance: -50 },
      { opened: first, cashier: "Cora Reyes", opening: 1000, expected: 2000, counted: 2500, variance: 500 },
    ],
  });
});
