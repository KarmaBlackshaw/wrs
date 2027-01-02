import type { TWalkInSaleBody } from "@wrs/contract/sale";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { countCounterRows } from "../../support/countCounterRows.ts";
import { fillStation } from "../../support/fillStation.ts";
import { insertBuyer } from "../../support/insertBuyer.ts";
import { insertPricedProduct } from "../../support/insertPricedProduct.ts";
import { openCounter } from "../../support/openCounter.ts";
import { postRpc } from "../../support/postRpc.ts";
import { resetCounter } from "../../support/resetCounter.ts";
import { toSaleLine } from "../../support/toSaleLine.ts";

let counter: Awaited<ReturnType<typeof openCounter>>;
let customerId: string;
let otherRoundId: string;

const sell = (lines: TWalkInSaleBody["lines"]) =>
  postRpc({
    app: counter.app,
    cookies: counter.owner.cookies,
    fn: "create_walk_in_sale",
    payload: { body: { customerId, paymentType: "cash", lines } },
  });

const readMovements = () =>
  counter.db
    .selectFrom("container_movements")
    .select(["type", "container_type as containerType", "qty"])
    .where("ref_type", "=", "walk_in_sale")
    .orderBy("type")
    .orderBy("container_type")
    .orderBy("qty")
    .execute();

beforeAll(async () => {
  counter = await openCounter();
  customerId = await insertBuyer({ db: counter.db, isWaived: true });
  otherRoundId = await insertPricedProduct({ db: counter.db, name: "Counter round twin", amount: 100, containerType: "round" });
});

beforeEach(async () => {
  await resetCounter(counter);
});

afterAll(async () => {
  await counter.close();
});

test.each([
  { name: "enough full ones", station: { full: 3 }, filled: [] },
  { name: "full and empty ones together", station: { full: 1, empty: 2 }, filled: [2] },
  { name: "only empty ones", station: { empty: 3 }, filled: [3] },
])("a loan of 3 from $name is saved", async ({ station, filled }) => {
  const { db, roundId } = counter;
  await fillStation({ db, containerType: "round", ...station });

  const response = await sell([toSaleLine(roundId, { qty: 3, borrowed: 3 })]);

  const movements = await readMovements();
  expect(response.statusCode).toBe(200);
  expect(movements.filter(({ type }) => type === "filled").map(({ qty }) => qty)).toEqual(filled);
  expect(movements.filter(({ type }) => type === "to_customer").map(({ qty }) => qty)).toEqual([3]);
});

test("a loan of one more than the station holds is refused and writes nothing", async () => {
  const { db, roundId } = counter;
  await fillStation({ db, containerType: "round", full: 1, empty: 1 });
  const before = await countCounterRows(db);

  const response = await sell([toSaleLine(roundId, { qty: 3, borrowed: 3 })]);

  const after = await countCounterRows(db);
  expect(response.statusCode).toBe(422);

  expect(response.json()).toEqual({
    code: "container.station_short",
    message: "Station holds only 2 round container(s).",
    details: { containerType: "round", available: 2 },
  });

  expect(after).toEqual(before);
});

test("containers returned on the line make its loan possible", async () => {
  const { roundId } = counter;

  const response = await sell([toSaleLine(roundId, { qty: 2, borrowed: 2, returned: 2 })]);

  const movements = await readMovements();
  expect(response.statusCode).toBe(200);
  expect(movements.map(({ type, qty }) => `${type} ${qty}`).toSorted()).toEqual(["filled 2", "returned 2", "to_customer 2"]);
});

test("the second line of a type sees what the first one took", async () => {
  const { db, roundId } = counter;
  await fillStation({ db, containerType: "round", full: 3 });

  const response = await sell([toSaleLine(roundId, { qty: 2, borrowed: 2 }), toSaleLine(otherRoundId, { qty: 2, borrowed: 2 })]);

  expect(response.json()).toMatchObject({ code: "container.station_short", details: { containerType: "round", available: 1 } });
});

test("two short types name the one that comes first by code, not by line", async () => {
  const { roundId, slimId } = counter;

  const response = await sell([toSaleLine(slimId, { borrowed: 1 }), toSaleLine(roundId, { borrowed: 1 })]);

  expect(response.json()).toMatchObject({ code: "container.station_short", details: { containerType: "round", available: 0 } });
});

test("each type moves its own count, and more may come back than the customer holds", async () => {
  const { db, roundId, slimId } = counter;
  await fillStation({ db, containerType: "slim", full: 2 });

  const response = await sell([toSaleLine(slimId, { qty: 2, borrowed: 2 }), toSaleLine(roundId, { returned: 4 })]);

  const movements = await readMovements();
  expect(response.statusCode).toBe(200);
  expect(movements).toHaveLength(2);

  expect(movements).toEqual(
    expect.arrayContaining([
      { type: "returned", containerType: "round", qty: 4 },
      { type: "to_customer", containerType: "slim", qty: 2 },
    ])
  );
});
