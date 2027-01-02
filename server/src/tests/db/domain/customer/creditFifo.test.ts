import { sql } from "kysely";
import { afterAll, beforeAll, expect, test } from "vitest";
import { creditFifo } from "../../../../domain/customer/creditFifo.ts";
import { insertCreditAdjustment } from "../../support/insertCreditAdjustment.ts";
import { insertCustomer } from "../../support/insertCustomer.ts";
import { insertDelivery } from "../../support/insertDelivery.ts";
import { insertPayment } from "../../support/insertPayment.ts";
import { insertWalkInSale } from "../../support/insertWalkInSale.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";

const AT = "2026-06-01T02:00:00Z";
const LATER = "2026-06-02T02:00:00Z";
const LAST = "2026-06-03T02:00:00Z";
const LOW_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000001101";
const HIGH_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000001102";

let seeded: Awaited<ReturnType<typeof openSeededDb>>;

const toTestId = (suffix: number) => `7a1e0c52-0b0d-4c1e-9d3a-5f000000${suffix}`;

const addCustomer = async (suffix: number) => {
  const id = toTestId(suffix);
  await insertCustomer({ db: seeded.db, id });

  return id;
};

const readUnpaid = async (...customerIds: string[]) => {
  const rows = await seeded.db
    .selectFrom(creditFifo().as("f"))
    .select(["f.refId", "f.unpaid"])
    .where((eb) => eb.or([eb("f.customerId", "in", customerIds), eb("f.customerId", "is", null)]))
    .execute();

  return Object.fromEntries(rows.map(({ refId, unpaid }) => [refId, unpaid]));
};

beforeAll(async () => {
  seeded = await openSeededDb();
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("pays a delivery before an adjustment of the same time", async () => {
  const { db } = seeded;
  const customerId = await addCustomer(1201);
  await insertDelivery({ db, customerId, id: HIGH_ID, amount: 500, createdAt: AT });
  await insertCreditAdjustment({ db, customerId, id: LOW_ID, amount: 300, createdAt: AT });
  await insertPayment({ db, customerId, amount: 500, createdAt: LATER });

  const unpaid = await readUnpaid(customerId);

  expect(unpaid).toEqual({ [HIGH_ID]: 0, [LOW_ID]: 300 });
});

test("pays the adjustment that was saved first of two with the same time", async () => {
  const { db } = seeded;
  const customerId = await addCustomer(1202);
  const [savedFirst, savedSecond] = [toTestId(1112), toTestId(1111)];
  await insertCreditAdjustment({ db, customerId, id: savedFirst, amount: 400, createdAt: AT });
  await insertCreditAdjustment({ db, customerId, id: savedSecond, amount: 200, createdAt: AT });
  await insertPayment({ db, customerId, amount: 400, createdAt: LATER });

  const unpaid = await readUnpaid(customerId);

  expect(unpaid).toEqual({ [savedFirst]: 0, [savedSecond]: 200 });
});

test("pays the lower id of a delivery and a sale of the same time, delivery lower", async () => {
  const { db } = seeded;
  const customerId = await addCustomer(1203);
  const [deliveryId, saleId] = [toTestId(1121), toTestId(1122)];
  await insertDelivery({ db, customerId, id: deliveryId, amount: 500, createdAt: AT });
  await insertWalkInSale({ db, customerId, id: saleId, amount: 300, createdAt: AT });
  await insertPayment({ db, customerId, amount: 500, createdAt: LATER });

  const unpaid = await readUnpaid(customerId);

  expect(unpaid).toEqual({ [deliveryId]: 0, [saleId]: 300 });
});

test("pays the lower id of a delivery and a sale of the same time, sale lower", async () => {
  const { db } = seeded;
  const customerId = await addCustomer(1204);
  const [saleId, deliveryId] = [toTestId(1131), toTestId(1132)];
  await insertDelivery({ db, customerId, id: deliveryId, amount: 500, createdAt: AT });
  await insertWalkInSale({ db, customerId, id: saleId, amount: 300, createdAt: AT });
  await insertPayment({ db, customerId, amount: 300, createdAt: LATER });

  const unpaid = await readUnpaid(customerId);

  expect(unpaid).toEqual({ [saleId]: 0, [deliveryId]: 500 });
});

test("pays the oldest charges first, also with a payment older than them", async () => {
  const { db } = seeded;
  const customerId = await addCustomer(1205);
  const [oldest, middle, newest] = [toTestId(1143), toTestId(1142), toTestId(1141)];
  await insertDelivery({ db, customerId, id: newest, amount: 900, createdAt: LAST });
  await insertDelivery({ db, customerId, id: oldest, amount: 500, createdAt: LATER });
  await insertDelivery({ db, customerId, id: middle, amount: 700, createdAt: "2026-06-02T03:00:00Z" });
  await insertPayment({ db, customerId, amount: 600, createdAt: AT });

  const unpaid = await readUnpaid(customerId);

  expect(unpaid).toEqual({ [oldest]: 0, [middle]: 600, [newest]: 900 });
});

test("leaves out voided, cash and unowned rows", async () => {
  const { db } = seeded;
  const customerId = await addCustomer(1206);
  const [deliveryId, saleId] = [toTestId(1151), toTestId(1152)];
  const voidedAt = LAST;
  await insertDelivery({ db, customerId, id: deliveryId, amount: 500, createdAt: AT });
  await insertDelivery({ db, customerId, amount: 1000, createdAt: AT, voidedAt });
  await insertDelivery({ db, customerId, amount: 2000, createdAt: AT, paymentType: "cash" });
  await insertWalkInSale({ db, customerId, id: saleId, amount: 300, createdAt: LATER });
  await insertWalkInSale({ db, customerId, amount: 4000, createdAt: AT, voidedAt });
  await insertWalkInSale({ db, customerId, amount: 8000, createdAt: AT, paymentType: "cash" });
  await insertWalkInSale({ db, amount: 16_000, createdAt: AT });
  await insertPayment({ db, customerId, amount: 100, createdAt: LATER });
  await insertPayment({ db, customerId, amount: 250, createdAt: LATER, voidedAt });

  const unpaid = await readUnpaid(customerId);

  expect(unpaid).toEqual({ [deliveryId]: 400, [saleId]: 300 });
});

test("pays charges with a negative adjustment, which is no charge itself", async () => {
  const { db } = seeded;
  const customerId = await addCustomer(1207);
  const [first, second] = [toTestId(1161), toTestId(1162)];
  await insertDelivery({ db, customerId, id: first, amount: 500, createdAt: AT });
  await insertDelivery({ db, customerId, id: second, amount: 300, createdAt: LATER });
  await insertCreditAdjustment({ db, customerId, amount: -600, createdAt: LAST });

  const unpaid = await readUnpaid(customerId);

  expect(unpaid).toEqual({ [first]: 0, [second]: 200 });
});

test("counts each customer apart", async () => {
  const { db } = seeded;
  const anaId = await addCustomer(1208);
  const benId = await addCustomer(1209);
  const [anaCharge, benCharge] = [toTestId(1171), toTestId(1172)];
  await insertDelivery({ db, customerId: anaId, id: anaCharge, amount: 500, createdAt: AT });
  await insertDelivery({ db, customerId: benId, id: benCharge, amount: 300, createdAt: LATER });
  await insertPayment({ db, customerId: anaId, amount: 100, createdAt: LAST });
  await insertPayment({ db, customerId: benId, amount: 200, createdAt: LAST });

  const unpaid = await readUnpaid(anaId, benId);

  expect(unpaid).toEqual({ [anaCharge]: 400, [benCharge]: 100 });
});

test("counts a row of each source made at the moment asked for, and none made after it", async () => {
  const { db } = seeded;
  const customerId = await addCustomer(1210);
  const moment = "2026-06-02T02:00:00.000Z";
  const after = "2026-06-02T02:00:00.001Z";
  const [oldId, deliveryId, saleId, raiseId] = [toTestId(1181), toTestId(1182), toTestId(1183), toTestId(1184)];
  await insertDelivery({ db, customerId, id: oldId, amount: 10_000, createdAt: AT });
  await insertDelivery({ db, customerId, id: deliveryId, amount: 100, createdAt: moment });
  await insertDelivery({ db, customerId, amount: 200, createdAt: after });
  await insertWalkInSale({ db, customerId, id: saleId, amount: 300, createdAt: moment });
  await insertWalkInSale({ db, customerId, amount: 400, createdAt: after });
  await insertCreditAdjustment({ db, customerId, id: raiseId, amount: 500, createdAt: moment });
  await insertCreditAdjustment({ db, customerId, amount: 600, createdAt: after });
  await insertPayment({ db, customerId, amount: 1, createdAt: moment });
  await insertPayment({ db, customerId, amount: 2, createdAt: after });
  await insertCreditAdjustment({ db, customerId, amount: -4, createdAt: moment });
  await insertCreditAdjustment({ db, customerId, amount: -8, createdAt: after });

  const rows = await db
    .selectFrom(creditFifo(sql.val(new Date(moment))).as("f"))
    .select(["f.refId", "f.unpaid"])
    .where("f.customerId", "=", customerId)
    .execute();

  const unpaid = Object.fromEntries(rows.map(({ refId, unpaid: amount }) => [refId, amount]));
  expect(unpaid).toEqual({ [oldId]: 9995, [deliveryId]: 100, [saleId]: 300, [raiseId]: 500 });
});
