import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { insertDrawerSession } from "../../support/insertDrawerSession.ts";
import { insertMovementRow } from "../../support/insertMovementRow.ts";
import { insertProduct } from "../../support/insertProduct.ts";
import { insertSessionSale } from "../../support/insertSessionSale.ts";
import { keepOnlyPermissions } from "../../support/keepOnlyPermissions.ts";
import { openReportDesk } from "../../support/openReportDesk.ts";
import { runRpc } from "../../support/runRpc.ts";
import { toClosingContainer } from "../../support/toClosingContainer.ts";
import { toClosingSession } from "../../support/toClosingSession.ts";
import { toClosingStation } from "../../support/toClosingStation.ts";
import { toPermissionsWithout } from "../../support/toPermissionsWithout.ts";
import { toReportId } from "../../support/toReportId.ts";

const PRODUCT_ID = toReportId(101);
const BEFORE_MIDNIGHT = { now: new Date("2026-03-09T15:59:59.999Z"), date: "2026-03-09", amount: 11, drawerId: toReportId(201) };
const AT_MIDNIGHT = { now: new Date("2026-03-09T16:00:00.000Z"), date: "2026-03-10", amount: 500, drawerId: toReportId(202) };
const REPORTS = ["get_daily_sales_report", "get_daily_closing_report"] as const;

const INVALID = { statusCode: 400, body: { code: "validation", message: "Some fields are invalid.", details: { field: "date" } } };

const NO_DATE: { title: string; rawArgs: unknown }[] = [
  { title: "no query", rawArgs: {} },
  { title: "a null query", rawArgs: { query: null } },
  { title: "an empty query", rawArgs: { query: {} } },
  { title: "a null date", rawArgs: { query: { date: null } } },
  { title: "an empty date", rawArgs: { query: { date: "" } } },
  { title: "a text query", rawArgs: { query: "2026-01-20" } },
  { title: "a number query", rawArgs: { query: 20_260_120 } },
  { title: "a list query", rawArgs: { query: [{ date: "2026-01-20" }] } },
];

const INVALID_DATES: unknown[] = [
  "2026-02-30",
  "2026-02-29",
  "2026-13-01",
  "10/03/2026",
  "2026-3-1",
  "20260310",
  "2026-03-10 ",
  " ",
  "2026-03-10T00:00:00.000Z",
  "0000-01-01",
  "today",
  20_260_310,
  true,
  ["2026-03-10"],
  { day: "2026-03-10" },
];

let desk: Awaited<ReturnType<typeof openReportDesk>>;

const ask = ({
  fn,
  rawArgs,
  now = AT_MIDNIGHT.now,
  actorId = desk.ids.owner,
}: {
  fn: (typeof REPORTS)[number];
  rawArgs: unknown;
  now?: Date;
  actorId?: string;
}) => runRpc({ db: desk.db, fn, rawArgs, actorId, now });

const toSalesReport = ({ date, amount }: { date: string; amount: number }) => ({
  date,
  totals: { transactions: 1, units: 1, amount },
  byChannel: [
    { channel: "walk_in", transactions: 1, units: 1, amount },
    { channel: "delivery", transactions: 0, units: 0, amount: 0 },
  ],
  byPayment: [
    { paymentType: "cash", transactions: 1, amount },
    { paymentType: "e_wallet", transactions: 0, amount: 0 },
    { paymentType: "credit", transactions: 0, amount: 0 },
  ],
  byProduct: [
    {
      productId: PRODUCT_ID,
      parentId: null,
      name: "Water",
      variationLabel: null,
      walkInQty: 1,
      deliveryQty: 0,
      qty: 1,
      walkInAmount: amount,
      deliveryAmount: 0,
      amount,
    },
  ],
  byCashier: [{ employeeId: desk.ids.cora, name: "Cora Reyes", transactions: 1, units: 1, amount }],
  byRider: [],
});

const toClosingReport = ({ date, now, amount, drawerId, held }: typeof AT_MIDNIGHT & { held: number }) => {
  const opening = { openingCash: amount, cashWalkIns: amount, expectedCash: 2 * amount };
  const walkInSales = { count: 1, cash: amount, eWallet: 0, credit: 0, total: amount };
  const times = { openedAt: now.toISOString(), closedAt: now.toISOString() };

  return {
    date,
    sessions: [toClosingSession({ id: drawerId, cashierId: desk.ids.cora, cashierName: "Cora Reyes", ...times, ...opening, walkInSales })],
    station: toClosingStation({ sessions: 1, ...opening, walkInSales }),
    containers: [toClosingContainer("round", { openingFull: held, in: amount, closingFull: held + amount }), toClosingContainer("slim")],
  };
};

beforeAll(async () => {
  desk = await openReportDesk();
  const { db, ids } = desk;
  await insertProduct({ db, id: PRODUCT_ID, name: "Water" });

  for (const { now, amount, drawerId } of [BEFORE_MIDNIGHT, AT_MIDNIGHT]) {
    const createdAt = now.toISOString();
    const stock = { containerType: "round", qty: amount, isFull: true, from: "external", to: "station", createdAt } as const;
    await insertDrawerSession({ db, id: drawerId, cashierId: ids.cora, openedAt: createdAt, closedAt: createdAt, openingCash: amount });
    await insertSessionSale({ db, sessionId: drawerId, amount, createdAt, lines: [{ productId: PRODUCT_ID, qty: 1, unitPrice: amount }] });
    await insertMovementRow({ db, createdBy: ids.owner, type: "purchased", ...stock });
  }
});

afterAll(async () => {
  await desk.db.destroy();
});

describe.each(NO_DATE)("$title asks for the Manila day of now", ({ rawArgs }) => {
  test.each([BEFORE_MIDNIGHT, AT_MIDNIGHT])("the sales report at $now", async ({ now, date, amount }) => {
    const report = await ask({ fn: "get_daily_sales_report", rawArgs, now });

    expect(report).toEqual(toSalesReport({ date, amount }));
  });

  test("the closing report just before and at midnight", async () => {
    const before = await ask({ fn: "get_daily_closing_report", rawArgs, now: BEFORE_MIDNIGHT.now });
    const after = await ask({ fn: "get_daily_closing_report", rawArgs, now: AT_MIDNIGHT.now });

    expect(before).toEqual(toClosingReport({ ...BEFORE_MIDNIGHT, held: 0 }));
    expect(after).toEqual(toClosingReport({ ...AT_MIDNIGHT, held: 11 }));
  });
});

test("a given date wins over now, and unknown keys are ignored", async () => {
  const rawArgs = { query: { date: "2026-03-09", page: 2, other: "x" } };

  const sales = await ask({ fn: "get_daily_sales_report", rawArgs });
  const closing = await ask({ fn: "get_daily_closing_report", rawArgs });

  expect(sales).toEqual(toSalesReport(BEFORE_MIDNIGHT));
  expect(closing).toEqual(toClosingReport({ ...BEFORE_MIDNIGHT, held: 0 }));
});

test.each([
  { title: "a future day", date: "2099-12-31", held: 511 },
  { title: "an empty past day", date: "2024-02-29", held: 0 },
])("$title has zeros, empty lists and every container type", async ({ date, held }) => {
  const sales = await ask({ fn: "get_daily_sales_report", rawArgs: { query: { date } } });
  const closing = await ask({ fn: "get_daily_closing_report", rawArgs: { query: { date } } });

  expect(sales).toEqual({
    date,
    totals: { transactions: 0, units: 0, amount: 0 },
    byChannel: [
      { channel: "walk_in", transactions: 0, units: 0, amount: 0 },
      { channel: "delivery", transactions: 0, units: 0, amount: 0 },
    ],
    byPayment: [
      { paymentType: "cash", transactions: 0, amount: 0 },
      { paymentType: "e_wallet", transactions: 0, amount: 0 },
      { paymentType: "credit", transactions: 0, amount: 0 },
    ],
    byProduct: [],
    byCashier: [],
    byRider: [],
  });

  expect(closing).toEqual({
    date,
    sessions: [],
    station: toClosingStation(),
    containers: [toClosingContainer("round", { openingFull: held, closingFull: held }), toClosingContainer("slim")],
  });
});

describe.each(REPORTS)("%s", (fn) => {
  test.each(INVALID_DATES)("refuses the date %j", async (date) => {
    await expect(ask({ fn, rawArgs: { query: { date } } })).rejects.toMatchObject(INVALID);
  });

  test("refuses the person before it looks at the date", async () => {
    const { db, ids } = desk;
    await keepOnlyPermissions({ db, employeeId: ids.ben, permissions: toPermissionsWithout("reports.view") });

    await expect(ask({ fn, actorId: ids.ben, rawArgs: { query: { date: "2026-02-30" } } })).rejects.toMatchObject({
      statusCode: 403,
      body: { code: "auth.role_forbidden" },
    });
  });
});
