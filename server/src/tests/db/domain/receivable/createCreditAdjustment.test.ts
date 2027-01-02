import { randomUUID } from "node:crypto";
import type { TCreditAdjustmentCreate } from "@wrs/contract/receivable";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createCreditAdjustment } from "../../../../domain/receivable/createCreditAdjustment.ts";
import { insertBuyer } from "../../support/insertBuyer.ts";
import { insertCreditAdjustment } from "../../support/insertCreditAdjustment.ts";
import { openTripDesk } from "../../support/openTripDesk.ts";
import { runHandler } from "../../support/runHandler.ts";

const NOW = new Date("2026-06-15T04:00:00.123Z");
const EARLIER = "2026-06-01T00:00:00.000Z";

let desk: Awaited<ReturnType<typeof openTripDesk>>;

const adjust = (body: TCreditAdjustmentCreate) =>
  runHandler({ db: desk.db, actorId: desk.ids.owner, now: NOW, run: (ctx) => createCreditAdjustment(ctx, { body }) });

const send = (body: object) => desk.send({ as: "owner", fn: "create_credit_adjustment", payload: { body } });

const addCustomer = async ({ owed, isCreditEnabled = false, creditLimit }: { owed: number; isCreditEnabled?: boolean; creditLimit?: number }) => {
  const { db } = desk;
  const id = await insertBuyer({ db, isCreditEnabled, creditLimit });

  if (owed !== 0) {
    await insertCreditAdjustment({ db, customerId: id, amount: owed, createdAt: EARLIER, reason: "Opening balance" });
  }

  return id;
};

const readNewRows = (customerId: string) =>
  desk.db.selectFrom("credit_adjustments").selectAll().where("customer_id", "=", customerId).where("reason", "!=", "Opening balance").execute();

const readNewAmounts = async (customerId: string) => {
  const rows = await readNewRows(customerId);

  return rows.map(({ amount }) => amount).toSorted((a, b) => a - b);
};

const toOverBalance = (details: { customerId: string; amount: number; creditBalance: number }) => ({
  statusCode: 422,
  body: { code: "payment.over_balance", message: "Adjustment is more than the customer owes.", details },
});

beforeAll(async () => {
  desk = await openTripDesk();
  await desk.logIn("owner");
});

afterAll(async () => {
  await desk.close();
});

test.each([
  { name: "a raise", amount: 500 },
  { name: "a lowering", amount: -500 },
])("$name is saved with every column and returned", async ({ amount }) => {
  const customerId = await addCustomer({ owed: 1000 });

  const adjustment = await adjust({ customerId, amount, reason: "Wrong count" });

  const rows = await readNewRows(customerId);

  expect(adjustment).toEqual({
    id: adjustment.id,
    customerId,
    amount,
    reason: "Wrong count",
    createdBy: desk.ids.owner,
    createdAt: NOW.toISOString(),
  });

  expect(rows).toEqual([
    {
      id: adjustment.id,
      customer_id: customerId,
      amount,
      reason: "Wrong count",
      created_by: desk.ids.owner,
      created_at: NOW,
      updated_at: expect.any(Date),
      seq: expect.anything(),
    },
  ]);
});

test("a lowering may reach exactly 0 and not one below", async () => {
  const customerId = await addCustomer({ owed: 1000 });

  await expect(adjust({ customerId, amount: -1001, reason: "Too much" })).rejects.toEqual(
    expect.objectContaining(toOverBalance({ customerId, amount: -1001, creditBalance: 1000 }))
  );

  await adjust({ customerId, amount: -1000, reason: "Paid in goods" });

  await expect(adjust({ customerId: customerId.toUpperCase(), amount: -1, reason: "Too much" })).rejects.toEqual(
    expect.objectContaining(toOverBalance({ customerId, amount: -1, creditBalance: 0 }))
  );

  const amounts = await readNewAmounts(customerId);
  expect(amounts).toEqual([-1000]);
});

test("the balance of another customer does not let a lowering through", async () => {
  const customerId = await addCustomer({ owed: 0 });
  await addCustomer({ owed: 5000 });

  const call = adjust({ customerId, amount: -1, reason: "Wrong customer" });

  await expect(call).rejects.toEqual(expect.objectContaining(toOverBalance({ customerId, amount: -1, creditBalance: 0 })));
  const amounts = await readNewAmounts(customerId);
  expect(amounts).toEqual([]);
});

test.each([
  { name: "credit is off", isCreditEnabled: false, creditLimit: 100 },
  { name: "the limit is already reached", isCreditEnabled: true, creditLimit: 100 },
])("a raise is saved when $name", async ({ isCreditEnabled, creditLimit }) => {
  const customerId = await addCustomer({ owed: 100, isCreditEnabled, creditLimit });

  await adjust({ customerId, amount: 5000, reason: "Old debt" });

  const amounts = await readNewAmounts(customerId);
  expect(amounts).toEqual([5000]);
});

test("a raise is saved for a customer who owes less than nothing", async () => {
  const customerId = await addCustomer({ owed: -500 });

  await adjust({ customerId, amount: 100, reason: "Correction back" });

  await expect(adjust({ customerId, amount: -1, reason: "Too much" })).rejects.toEqual(
    expect.objectContaining(toOverBalance({ customerId, amount: -1, creditBalance: -400 }))
  );

  const amounts = await readNewAmounts(customerId);
  expect(amounts).toEqual([100]);
});

test("the spaces around a reason are not saved", async () => {
  const customerId = await addCustomer({ owed: 0 });

  const response = await send({ customerId, amount: 100, reason: "  Wrong count  " });

  const rows = await readNewRows(customerId);
  expect(response.statusCode).toBe(200);
  expect(response.json()).toMatchObject({ reason: "Wrong count" });
  expect(rows.map(({ reason }) => reason)).toEqual(["Wrong count"]);
});

test("the id of the caller is used, and ids in capitals come back in lower case", async () => {
  const id = randomUUID();
  const customerId = await addCustomer({ owed: 0 });

  const adjustment = await adjust({ id: id.toUpperCase(), customerId: customerId.toUpperCase(), amount: 100, reason: "Wrong count" });

  expect(adjustment).toMatchObject({ id, customerId });
});

test("an unknown customer is refused", async () => {
  const call = adjust({ customerId: randomUUID(), amount: 100, reason: "Nobody" });

  await expect(call).rejects.toEqual(
    expect.objectContaining({
      statusCode: 422,
      body: { code: "reference.not_found", message: "Customer not found.", details: { field: "customerId" } },
    })
  );
});

test("an equal raise without an id is saved again", async () => {
  const customerId = await addCustomer({ owed: 0 });
  const body = { customerId, amount: 100, reason: "Twice" };

  const first = await adjust(body);
  const second = await adjust(body);

  const amounts = await readNewAmounts(customerId);
  expect(second.id).not.toBe(first.id);
  expect(amounts).toEqual([100, 100]);
});

test("an equal lowering without an id is saved again only while the balance covers it", async () => {
  const customerId = await addCustomer({ owed: 1000 });
  const body = { customerId, amount: -400, reason: "Twice" };

  await adjust(body);
  await adjust(body);
  const third = adjust(body);

  await expect(third).rejects.toEqual(expect.objectContaining(toOverBalance({ customerId, amount: -400, creditBalance: 200 })));
  const amounts = await readNewAmounts(customerId);
  expect(amounts).toEqual([-400, -400]);
});

test.each([
  { name: "a raise", amount: 400, statusCode: 409 },
  { name: "a lowering that the rest covers", amount: -400, statusCode: 409 },
  { name: "a lowering that the rest does not cover", amount: -600, statusCode: 422 },
])("the same id twice saves $name once", async ({ amount, statusCode }) => {
  const customerId = await addCustomer({ owed: 1000 });
  const body = { id: randomUUID(), customerId, amount, reason: "Twice" };

  const refusal =
    statusCode === 409
      ? { code: "conflict", message: "This record already exists." }
      : toOverBalance({ customerId, amount, creditBalance: 1000 + amount }).body;

  const first = await send(body);
  const second = await send(body);

  const amounts = await readNewAmounts(customerId);
  expect([first.statusCode, second.statusCode]).toEqual([200, statusCode]);
  expect(second.json()).toEqual(refusal);
  expect(amounts).toEqual([amount]);
});
