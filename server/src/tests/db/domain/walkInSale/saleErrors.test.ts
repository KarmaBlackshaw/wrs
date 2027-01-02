import { randomUUID } from "node:crypto";
import type { TWalkInSaleBody } from "@wrs/contract/sale";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { countCounterRows } from "../../support/countCounterRows.ts";
import { fillStation } from "../../support/fillStation.ts";
import { insertBuyer } from "../../support/insertBuyer.ts";
import { insertPricedProduct } from "../../support/insertPricedProduct.ts";
import { insertProduct } from "../../support/insertProduct.ts";
import { openCounter } from "../../support/openCounter.ts";
import { postRpc } from "../../support/postRpc.ts";
import { resetCounter } from "../../support/resetCounter.ts";
import { toSaleLine } from "../../support/toSaleLine.ts";

const UNKNOWN_ID = "ABCDEF00-0B0D-4C1E-9D3A-5F0000000001";
const UNPRICED_ID = randomUUID();
const TOO_BIG = 2_147_483_648;

let counter: Awaited<ReturnType<typeof openCounter>>;
let customerId: string;
let inactiveId: string;
let costlyId: string;

const send = (fn: "quote_walk_in_sale" | "create_walk_in_sale", body: TWalkInSaleBody) =>
  postRpc({ app: counter.app, cookies: counter.owner.cookies, fn, payload: { body } });

beforeAll(async () => {
  counter = await openCounter();
  const { db } = counter;
  customerId = await insertBuyer({ db, isWaived: true });
  inactiveId = await insertPricedProduct({ db, name: "Counter old", amount: 100 });
  costlyId = await insertPricedProduct({ db, name: "Counter costly", amount: 2_147_483_647 });
  await db.updateTable("products").set({ active: false }).where("id", "=", inactiveId).execute();
  await insertProduct({ db, id: UNPRICED_ID, name: "Counter unpriced", containerType: "round" });
});

beforeEach(async () => {
  await resetCounter(counter);
  await fillStation({ db: counter.db, containerType: "round", full: 2_000_000_000 });
});

afterAll(async () => {
  await counter.close();
});

const CASH = { paymentType: "cash" } as const;

const NEEDS_CUSTOMER = {
  code: "validation",
  message: "Pick a customer for a credit sale, a deposit or containers.",
  details: { field: "customerId" },
};
const PRODUCT_MISSING = { code: "reference.not_found", message: "Product not found." };

test.each<{ name: string; toBody: () => TWalkInSaleBody; toError: () => object }>([
  {
    name: "a product twice comes before a product that does not exist",
    toBody: () => ({ ...CASH, lines: [toSaleLine(UNKNOWN_ID), toSaleLine(UNKNOWN_ID)] }),
    toError: () => ({ code: "validation", message: "Each product can appear only once in a sale.", details: { field: "lines" } }),
  },
  {
    name: "an unknown product answers the id as it was sent",
    toBody: () => ({ ...CASH, lines: [toSaleLine(counter.boxId), toSaleLine(UNKNOWN_ID)] }),
    toError: () => ({ ...PRODUCT_MISSING, details: { field: "productId", productId: UNKNOWN_ID } }),
  },
  {
    name: "an inactive product is not found",
    toBody: () => ({ ...CASH, lines: [toSaleLine(inactiveId)] }),
    toError: () => ({ ...PRODUCT_MISSING, details: { field: "productId", productId: inactiveId } }),
  },
  {
    name: "a product without a container cannot be lent",
    toBody: () => ({ ...CASH, customerId, lines: [toSaleLine(counter.boxId, { borrowed: 1 })] }),
    toError: () => ({ code: "validation", message: "Counter box has no container to lend or return.", details: { field: "lines" } }),
  },
  {
    name: "a product without a container cannot be returned",
    toBody: () => ({ ...CASH, customerId, lines: [toSaleLine(counter.boxId, { returned: 1 })] }),
    toError: () => ({ code: "validation", message: "Counter box has no container to lend or return.", details: { field: "lines" } }),
  },
  {
    name: "more borrowed than sold on line 2 comes before the missing price of line 1",
    toBody: () => ({ ...CASH, customerId, lines: [toSaleLine(UNPRICED_ID), toSaleLine(counter.roundId, { borrowed: 2 })] }),
    toError: () => ({ code: "validation", message: "Borrowed Counter round containers can't exceed the quantity sold.", details: { field: "lines" } }),
  },
  {
    name: "a missing price comes before an unknown customer",
    toBody: () => ({ ...CASH, customerId: UNKNOWN_ID, lines: [toSaleLine(UNPRICED_ID)] }),
    toError: () => ({
      code: "reference.not_found",
      message: "Counter unpriced has no price yet.",
      details: { field: "productId", productId: UNPRICED_ID },
    }),
  },
  {
    name: "an unknown customer comes before credit",
    toBody: () => ({ paymentType: "credit", customerId: UNKNOWN_ID, lines: [toSaleLine(counter.boxId)] }),
    toError: () => ({ code: "reference.not_found", message: "Customer not found.", details: { field: "customerId" } }),
  },
  { name: "credit needs a customer", toBody: () => ({ paymentType: "credit", lines: [toSaleLine(counter.boxId)] }), toError: () => NEEDS_CUSTOMER },
  {
    name: "a deposit needs a customer",
    toBody: () => ({ ...CASH, lines: [toSaleLine(counter.boxId)], deposit: { method: "cash", lines: [{ containerType: "round", qty: 1, amount: 1 }] } }),
    toError: () => NEEDS_CUSTOMER,
  },
  {
    name: "a deposit beside a payment by e-wallet needs a customer",
    toBody: () => ({
      paymentType: "e_wallet",
      lines: [toSaleLine(counter.boxId)],
      deposit: { method: "cash", lines: [{ containerType: "round", qty: 1, amount: 1 }] },
    }),
    toError: () => NEEDS_CUSTOMER,
  },
  { name: "a loan needs a customer", toBody: () => ({ ...CASH, lines: [toSaleLine(counter.roundId, { borrowed: 1 })] }), toError: () => NEEDS_CUSTOMER },
  { name: "a return needs a customer", toBody: () => ({ ...CASH, lines: [toSaleLine(counter.roundId, { returned: 1 })] }), toError: () => NEEDS_CUSTOMER },
])("$name, in the quote and in the save", async ({ toBody, toError }) => {
  const quoted = await send("quote_walk_in_sale", toBody());
  const saved = await send("create_walk_in_sale", toBody());

  expect([quoted.statusCode, saved.statusCode]).toEqual([422, 422]);
  expect(quoted.json()).toEqual(toError());
  expect(saved.json()).toEqual(toError());
});

test("a closed drawer comes before every check of the lines", async () => {
  await counter.db
    .updateTable("drawer_sessions")
    .set({ closed_at: new Date("2026-01-01T00:00:00Z") })
    .where("closed_at", "is", null)
    .execute();

  const response = await send("create_walk_in_sale", { ...CASH, lines: [toSaleLine(UNKNOWN_ID), toSaleLine(UNKNOWN_ID)] });

  expect(response.statusCode).toBe(409);
  expect(response.json()).toMatchObject({ code: "drawer.not_open" });
});

test.each(["qty", "borrowed", "returned"] as const)("a %s outside the integer column fails in the quote and the save and writes nothing", async (field) => {
  const { db, roundId } = counter;
  const before = await countCounterRows(db);
  const body: TWalkInSaleBody = { ...CASH, customerId, lines: [toSaleLine(roundId, { [field]: TOO_BIG })] };

  const quoted = await send("quote_walk_in_sale", body);
  const saved = await send("create_walk_in_sale", body);

  const after = await countCounterRows(db);
  expect([quoted.statusCode, saved.statusCode]).toEqual([500, 500]);
  expect(after).toEqual(before);
});

test.each([
  { name: "a deposit quantity", toBody: () => ({ lines: [toSaleLine(counter.boxId)], deposit: { qty: TOO_BIG, amount: 1 } }) },
  { name: "a cash amount", toBody: () => ({ lines: [toSaleLine(costlyId, { qty: 2 })], deposit: undefined }) },
])("$name above the integer limit fails the save and writes nothing", async ({ toBody }) => {
  const { db } = counter;
  const { lines, deposit } = toBody();
  const before = await countCounterRows(db);

  const response = await send("create_walk_in_sale", {
    ...CASH,
    customerId,
    lines,
    deposit: deposit && { method: "cash", lines: [{ containerType: "round", ...deposit }] },
  });

  const after = await countCounterRows(db);
  expect(response.statusCode).toBe(500);
  expect(after).toEqual(before);
});

test("one product in two letter cases is two lines of a quote and one conflict of a save", async () => {
  const { boxId } = counter;
  const body: TWalkInSaleBody = { ...CASH, lines: [toSaleLine(boxId), toSaleLine(boxId.toUpperCase())] };

  const quoted = await send("quote_walk_in_sale", body);
  const saved = await send("create_walk_in_sale", body);

  expect(quoted.json()).toMatchObject({ amount: 2000, lines: [{ productId: boxId }, { productId: boxId }] });
  expect(saved.statusCode).toBe(409);
  expect(saved.json()).toMatchObject({ code: "conflict", message: "This record already exists." });
});
