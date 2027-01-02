import type { TTripStatus } from "@wrs/contract/trip";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { insertTripDelivery } from "../../support/insertTripDelivery.ts";
import { openVoidDesk } from "../../support/openVoidDesk.ts";
import { readVoidRows } from "../../support/readVoidRows.ts";

let desk: Awaited<ReturnType<typeof openVoidDesk>>;

beforeAll(async () => {
  desk = await openVoidDesk();
});

beforeEach(async () => {
  await desk.reset();
});

afterAll(async () => {
  await desk.close();
});

const toCommon = () => ({ reason: null, created_by: desk.ids.cashier, created_at: desk.now });

const countOriginals = async (refId: string) => {
  const rows = await desk.db.selectFrom("container_movements").select("id").where("ref_id", "=", refId).execute();

  return rows.length;
};

test("a walk-in turns every movement around except the filled one", async () => {
  const { db } = desk;
  const drawerId = await desk.addDrawer();
  const customerId = await desk.addCustomer();
  const saleId = await desk.addSale({ drawerId, customerId, amount: 100 });
  const otherId = await desk.addSale({ drawerId, customerId, amount: 101 });
  const source = { refType: "walk_in_sale" as const, refId: saleId, customerId };
  await desk.addMovement({ ...source, type: "to_customer", from: "station", to: "customer", qty: 3, isFull: true });
  await desk.addMovement({ ...source, type: "returned", from: "customer", to: "station", qty: 2, containerType: "slim" });
  await desk.addMovement({ ...source, type: "filled", from: "station", to: "station", qty: 4, isFull: true });
  await desk.addMovement({ refType: "walk_in_sale", refId: otherId, customerId, type: "to_customer", from: "station", to: "customer", qty: 9 });

  const result = await desk.request({ refType: "walk_in_sale", refId: saleId });

  const { movements } = await readVoidRows({ db, voidId: result.id });
  const originals = await countOriginals(saleId);
  const common = { ...toCommon(), customer_id: customerId, rider_id: null };

  expect(movements).toEqual([
    { ...common, type: "to_customer", container_type: "round", qty: 3, full: true, from_location: "customer", to_location: "station" },
    { ...common, type: "returned", container_type: "slim", qty: 2, full: false, from_location: "station", to_location: "customer" },
  ]);

  expect(originals).toBe(3);
});

test.each<{ status: TTripStatus; place: "rider" | "station" }>([
  { status: "open", place: "rider" },
  { status: "returning", place: "rider" },
  { status: "returned", place: "station" },
  { status: "reconciled", place: "station" },
])("a delivery of a trip that is $status puts the containers back with the $place", async ({ status, place }) => {
  const { db, ids } = desk;
  const customerId = await desk.addCustomer();
  const tripId = await desk.addTrip({ status });
  const deliveryId = await insertTripDelivery({ db, tripId, customerId, amount: 100 });
  const source = { refType: "delivery" as const, refId: deliveryId, customerId, riderId: ids.rider1 };
  await desk.addMovement({ ...source, type: "to_customer", from: "rider", to: "customer", qty: 3, isFull: true });
  await desk.addMovement({ ...source, type: "collected", from: "customer", to: "rider", qty: 2, containerType: "slim" });

  const result = await desk.request({ refType: "delivery", refId: deliveryId });

  const { movements } = await readVoidRows({ db, voidId: result.id });
  const common = { ...toCommon(), customer_id: customerId, rider_id: place === "rider" ? ids.rider1 : null };

  expect(movements).toEqual([
    { ...common, type: "to_customer", container_type: "round", qty: 3, full: true, from_location: "customer", to_location: place },
    { ...common, type: "collected", container_type: "slim", qty: 2, full: false, from_location: place, to_location: "customer" },
  ]);
});
