import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { drawFull } from "../../../../domain/container/drawFull.ts";
import { fillStation } from "../../support/fillStation.ts";
import { insertBuyer } from "../../support/insertBuyer.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";

const REF_ID = randomUUID();

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;
let customerId: string;

const draw = (qty: number) =>
  runHandler({
    db: seeded.db,
    actorId: ownerId,
    run: (ctx) => drawFull(ctx, { type: "to_customer", containerType: "round", qty, to: "customer", customerId, refType: "walk_in_sale", refId: REF_ID }),
  });

const readDrawn = () =>
  seeded.db
    .selectFrom("container_movements")
    .select(["type", "qty", "full", "from_location", "to_location", "customer_id", "ref_type"])
    .where("ref_id", "=", REF_ID)
    .orderBy("qty")
    .execute();

beforeAll(async () => {
  seeded = await openSeededDb();
  ownerId = await readEmployeeId({ db: seeded.db, username: "owner" });
  customerId = await insertBuyer({ db: seeded.db });
});

beforeEach(async () => {
  const { db } = seeded;
  await db.deleteFrom("container_movements").execute();
  await fillStation({ db, containerType: "round", full: 3, empty: 2 });
  await fillStation({ db, containerType: "slim", full: 50 });
});

afterAll(async () => {
  await seeded.db.destroy();
});

const LOAN = { type: "to_customer", full: true, from_location: "station", to_location: "customer", ref_type: "walk_in_sale" };

test("up to the full ones, one movement", async () => {
  await draw(3);

  const drawn = await readDrawn();
  expect(drawn).toEqual([{ ...LOAN, qty: 3, customer_id: customerId }]);
});

test("the last container fills the empty ones first, without a customer", async () => {
  await draw(5);

  const drawn = await readDrawn();

  expect(drawn).toEqual([
    { type: "filled", qty: 2, full: true, from_location: "station", to_location: "station", customer_id: null, ref_type: "walk_in_sale" },
    { ...LOAN, qty: 5, customer_id: customerId },
  ]);
});

test("one more than the station holds is refused", async () => {
  await expect(draw(6)).rejects.toMatchObject({
    statusCode: 422,
    body: {
      code: "container.station_short",
      message: "Station holds only 5 round container(s).",
      details: { containerType: "round", available: 5 },
    },
  });

  const drawn = await readDrawn();
  expect(drawn).toEqual([]);
});
