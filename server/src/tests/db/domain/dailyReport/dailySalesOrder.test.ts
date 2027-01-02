import { dailySalesReportSchema } from "@wrs/contract/dailyReport";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { BUILTIN_ROLE_IDS } from "../../support/builtinRoleIds.ts";
import { clearReportRows } from "../../support/clearReportRows.ts";
import { insertDrawerSession } from "../../support/insertDrawerSession.ts";
import { insertEmployee } from "../../support/insertEmployee.ts";
import { insertProduct } from "../../support/insertProduct.ts";
import { insertSessionSale } from "../../support/insertSessionSale.ts";
import { insertTrip } from "../../support/insertTrip.ts";
import { insertTripDelivery } from "../../support/insertTripDelivery.ts";
import { openReportDesk } from "../../support/openReportDesk.ts";
import { toReportId } from "../../support/toReportId.ts";

const DATE = "2026-03-10";
const AT = "2026-03-10T02:00:00.000Z";
const DRAWER_ID = toReportId(201);
const TRIP_ID = toReportId(301);

const PEOPLE = [
  { slot: 403, firstName: "Ben", lastName: "Lim", qty: 1, amount: 900 },
  { slot: 409, firstName: "Zoe", lastName: "Abad", qty: 1, amount: 1000 },
  { slot: 405, firstName: "Ben", lastName: "Lim", qty: 1, amount: 900 },
  { slot: 406, firstName: "Ana", lastName: "Zoe", qty: 1, amount: 900 },
  { slot: 407, firstName: "Ana Maria", lastName: "Zed", qty: 1, amount: 900 },
  { slot: 401, firstName: "Aaron", lastName: "Aba", qty: 50, amount: 50 },
  { slot: 408, firstName: "ana", lastName: "Cruz", qty: 1, amount: 900 },
];

const PEOPLE_IN_ORDER = [409, 408, 407, 406, 403, 405, 401].map(toReportId);

let desk: Awaited<ReturnType<typeof openReportDesk>>;

const sellProduct = async ({ productId, walkIn, delivery }: { productId: string; walkIn?: number; delivery?: number }) => {
  const { db, ids } = desk;

  if (walkIn !== undefined) {
    await insertSessionSale({ db, sessionId: DRAWER_ID, amount: walkIn, createdAt: AT, lines: [{ productId, qty: 1, unitPrice: walkIn }] });
  }

  if (delivery !== undefined) {
    const lines = [{ productId, qty: 1, unitPrice: delivery }];
    await insertTripDelivery({ db, tripId: TRIP_ID, customerId: ids.customer, amount: delivery, createdAt: AT, lines });
  }
};

const readReport = async () => {
  const report = await desk.readSales({ date: DATE });

  return dailySalesReportSchema.parse(report);
};

const readProductIds = async () => {
  const { byProduct } = await readReport();

  return byProduct.map(({ productId }) => productId);
};

beforeAll(async () => {
  desk = await openReportDesk();
  const { db } = desk;

  for (const { slot, firstName, lastName } of PEOPLE) {
    await insertEmployee({ db, id: toReportId(slot), roleId: BUILTIN_ROLE_IDS.cashier, firstName, lastName });
  }
});

beforeEach(async () => {
  const { db, ids } = desk;
  await clearReportRows(db);
  await insertDrawerSession({ db, id: DRAWER_ID, cashierId: ids.cora, openedAt: AT });
  await insertTrip({ db, id: TRIP_ID, riderId: ids.rico, loadedAt: AT });
});

afterAll(async () => {
  await desk.db.destroy();
});

describe("products", () => {
  test("families come by their combined amount of both channels, parent first and then the labels", async () => {
    const { db } = desk;
    const lowest = toReportId(501);
    const single = toReportId(502);
    const firstLabel = toReportId(505);
    const secondLabel = toReportId(504);
    const thirdLabel = toReportId(503);
    const parent = toReportId(506);

    await insertProduct({ db, id: lowest, name: "Lowest" });
    await insertProduct({ db, id: single, name: "Aaa single" });
    await insertProduct({ db, id: parent, name: "Zzz family" });
    await insertProduct({ db, id: thirdLabel, name: "Third", variationOf: { parentId: parent, label: "Cap" } });
    await insertProduct({ db, id: secondLabel, name: "Second", variationOf: { parentId: parent, label: "Big" } });
    await insertProduct({ db, id: firstLabel, name: "First", variationOf: { parentId: parent, label: "apple" } });

    await sellProduct({ productId: lowest, delivery: 900 });
    await sellProduct({ productId: single, walkIn: 950, delivery: 20 });
    await sellProduct({ productId: thirdLabel, walkIn: 400 });
    await sellProduct({ productId: secondLabel, delivery: 300 });
    await sellProduct({ productId: firstLabel, delivery: 200 });
    await sellProduct({ productId: parent, walkIn: 100 });

    const productIds = await readProductIds();

    expect(productIds).toEqual([parent, firstLabel, secondLabel, thirdLabel, single, lowest]);
  });

  test("families of one amount come by the name of the family, not of the variation", async () => {
    const { db } = desk;
    const cherryParent = toReportId(511);
    const cherryVariation = toReportId(512);
    const banana = toReportId(513);
    const apple = toReportId(514);

    await insertProduct({ db, id: cherryParent, name: "Cherry" });
    await insertProduct({ db, id: cherryVariation, name: "Aaa", variationOf: { parentId: cherryParent, label: "Aaa" } });
    await insertProduct({ db, id: banana, name: "Banana" });
    await insertProduct({ db, id: apple, name: "apple" });

    for (const productId of [cherryVariation, banana, apple]) {
      await sellProduct({ productId, walkIn: 500 });
    }

    const productIds = await readProductIds();

    expect(productIds).toEqual([apple, banana, cherryVariation]);
  });

  test("families of one amount and one name come by the id of the family and stay together", async () => {
    const { db } = desk;
    const firstParent = toReportId(521);
    const secondParent = toReportId(522);
    const secondVariation = toReportId(523);
    const firstVariation = toReportId(524);
    const single = toReportId(525);
    const lastParent = toReportId(526);
    const lastVariation = toReportId(520);

    await insertProduct({ db, id: lastParent, name: "Same" });
    await insertProduct({ db, id: lastVariation, name: "Same", variationOf: { parentId: lastParent, label: "Aaa" } });
    await insertProduct({ db, id: single, name: "Same" });
    await insertProduct({ db, id: secondParent, name: "Same" });
    await insertProduct({ db, id: secondVariation, name: "Same", variationOf: { parentId: secondParent, label: "Aaa" } });
    await insertProduct({ db, id: firstParent, name: "Same" });
    await insertProduct({ db, id: firstVariation, name: "Same", variationOf: { parentId: firstParent, label: "Bbb" } });

    await sellProduct({ productId: lastVariation, walkIn: 800 });
    await sellProduct({ productId: single, walkIn: 800 });
    await sellProduct({ productId: secondVariation, walkIn: 500 });
    await sellProduct({ productId: secondParent, walkIn: 300 });
    await sellProduct({ productId: firstVariation, walkIn: 500 });
    await sellProduct({ productId: firstParent, walkIn: 300 });

    const productIds = await readProductIds();

    expect(productIds).toEqual([firstParent, firstVariation, secondParent, secondVariation, single, lastVariation]);
  });
});

describe("people come by amount, then full name, then id", () => {
  const toLines = ({ productId, qty, amount }: { productId: string; qty: number; amount: number }) => [{ productId, qty, unitPrice: amount / qty }];

  const productId = toReportId(601);

  beforeAll(async () => {
    await insertProduct({ db: desk.db, id: productId, name: "People" });
  });

  test("cashiers", async () => {
    const { db } = desk;

    for (const { slot, qty, amount } of PEOPLE) {
      const sessionId = toReportId(slot + 300);
      await insertDrawerSession({ db, id: sessionId, cashierId: toReportId(slot), openedAt: AT });
      await insertSessionSale({ db, sessionId, amount, createdAt: AT, lines: toLines({ productId, qty, amount }) });
    }

    const { byCashier, byRider } = await readReport();

    expect(byCashier.map(({ employeeId }) => employeeId)).toEqual(PEOPLE_IN_ORDER);
    expect(byRider).toEqual([]);
  });

  test("riders", async () => {
    const { db, ids } = desk;

    for (const { slot, qty, amount } of PEOPLE) {
      const tripId = await insertTrip({ db, riderId: toReportId(slot), loadedAt: AT });
      await insertTripDelivery({ db, tripId, customerId: ids.customer, amount, createdAt: AT, lines: toLines({ productId, qty, amount }) });
    }

    const { byCashier, byRider } = await readReport();

    expect(byCashier).toEqual([]);
    expect(byRider.map(({ employeeId }) => employeeId)).toEqual(PEOPLE_IN_ORDER);
  });
});
