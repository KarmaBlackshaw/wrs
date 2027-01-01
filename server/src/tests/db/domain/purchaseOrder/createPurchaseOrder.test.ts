import { afterAll, beforeAll, expect, test } from "vitest";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { insertConsumable } from "../../support/insertConsumable.ts";
import { insertSupplier } from "../../support/insertSupplier.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";

const SUPPLIER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000511";
const INACTIVE_SUPPLIER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000512";
const CONSUMABLE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000513";
const UNKNOWN_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000519";

const LINE = { consumableId: CONSUMABLE_ID, qty: 2, unitCost: 300 };

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let ownerId: string;
let cookies: Record<string, string>;

const create = (body: object) => postRpc({ app: seeded.app, cookies, fn: "create_purchase_order", payload: { body } });

const createValid = () => create({ supplierId: SUPPLIER_ID, lines: [LINE] });

const readNumber = (response: Awaited<ReturnType<typeof postRpc>>) => Number(response.json<{ number: string }>().number.slice("PO-".length));

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;
  ownerId = await readEmployeeId({ db, username: "owner" });
  cookies = await logInCookies({ app, username: "owner" });
  await insertSupplier({ db, id: SUPPLIER_ID, name: "Number Supplier" });
  await insertSupplier({ db, id: INACTIVE_SUPPLIER_ID, name: "Closed Supplier", isActive: false });
  await insertConsumable({ db, id: CONSUMABLE_ID, name: "Numbered cap" });
});

afterAll(async () => {
  await seeded.close();
});

test("a refused create does not use up an order number", async () => {
  const first = await createValid();

  const refusals = [
    await create({ supplierId: INACTIVE_SUPPLIER_ID, lines: [LINE] }),
    await create({ supplierId: UNKNOWN_ID, lines: [LINE] }),
    await create({ supplierId: SUPPLIER_ID, lines: [LINE, { ...LINE, consumableId: UNKNOWN_ID }] }),
    await create({ supplierId: SUPPLIER_ID, lines: [{ ...LINE, qty: 0 }] }),
  ];

  const second = await createValid();

  expect(refusals.map(({ statusCode }) => statusCode)).toEqual([422, 422, 422, 400]);
  expect(readNumber(second)).toBe(readNumber(first) + 1);
});

test("two orders created at the same moment get two numbers", async () => {
  const held = await holdTransaction(seeded.db);
  await held.selectFrom("employees").select("id").where("id", "=", ownerId).forUpdate().execute();

  const { areWaiting, responses } = await sendTwoWhileHeld({ db: seeded.db, held, first: createValid, second: createValid });

  const numbers = responses.map(readNumber).toSorted((left, right) => left - right);
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
  expect(numbers).toEqual([numbers[0], (numbers[0] ?? 0) + 1]);
});
