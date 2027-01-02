import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { addPayEmployee } from "../../support/addPayEmployee.ts";
import { insertCustomer } from "../../support/insertCustomer.ts";
import { insertDelivery } from "../../support/insertDelivery.ts";
import { insertDeliveryLine } from "../../support/insertDeliveryLine.ts";
import { insertProduct } from "../../support/insertProduct.ts";
import { insertTrip } from "../../support/insertTrip.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readFigures } from "../../support/readFigures.ts";
import { resetPayroll } from "../../support/resetPayroll.ts";

type TLine = { qty: number; productId?: string };

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let riderId: string;
let customerId: string;
const roundId = randomUUID();
const slimId = randomUUID();
const bottleId = randomUUID();

const addDelivery = async ({
  tripId,
  lines,
  voidedAt,
  paymentType = "cash",
  createdAt = "2026-06-02T01:00:00Z",
}: {
  createdAt?: string;
  tripId: string;
  lines: TLine[];
  voidedAt?: string;
  paymentType?: "cash" | "credit";
}) => {
  const id = randomUUID();
  await insertDelivery({ db: seeded.db, id, tripId, customerId, amount: 100, createdAt, paymentType, voidedAt });

  for (const { qty, productId = roundId } of lines) {
    await insertDeliveryLine({ db: seeded.db, deliveryId: id, productId, qty });
  }
};

const addTrip = async ({
  loadedAt,
  qty,
  status,
  driverId = riderId,
}: {
  loadedAt: string;
  qty?: number;
  status?: "open" | "returning" | "returned" | "reconciled";
  driverId?: string;
}) => {
  const tripId = await insertTrip({ db: seeded.db, riderId: driverId, loadedAt, status: status ?? "reconciled" });

  if (qty !== undefined) {
    await addDelivery({ tripId, lines: [{ qty }] });
  }

  return tripId;
};

const readDays = async () => {
  const { rider } = await readFigures({ db: seeded.db, employeeId: riderId });

  return rider?.deliveredByDay.toSorted((first, second) => first - second);
};

beforeAll(async () => {
  seeded = await openSeededDb();
  const { db } = seeded;
  await insertProduct({ db, id: roundId, name: "Pay days round", containerType: "round" });
  await insertProduct({ db, id: slimId, name: "Pay days slim", containerType: "slim" });
  await insertProduct({ db, id: bottleId, name: "Pay days bottle" });
});

beforeEach(async () => {
  await resetPayroll(seeded.db);
  riderId = await addPayEmployee({ db: seeded.db, role: "rider" });
  customerId = randomUUID();
  await insertCustomer({ db: seeded.db, id: customerId });
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("a day of the station starts and ends at its own midnight", async () => {
  await addTrip({ loadedAt: "2026-05-31T15:59:59.999Z", qty: 1 });
  await addTrip({ loadedAt: "2026-05-31T16:00:00.000Z", qty: 2 });
  await addTrip({ loadedAt: "2026-06-07T15:59:59.999Z", qty: 4 });
  await addTrip({ loadedAt: "2026-06-07T16:00:00.000Z", qty: 8 });

  const days = await readDays();

  expect(days).toEqual([2, 4]);
});

test("trips of one station day are one day, also across a UTC date", async () => {
  await addTrip({ loadedAt: "2026-06-01T17:00:00Z", qty: 3 });
  await addTrip({ loadedAt: "2026-06-02T15:00:00Z", qty: 5 });
  await addTrip({ loadedAt: "2026-06-02T17:00:00Z", qty: 20 });

  const days = await readDays();

  expect(days).toEqual([8, 20]);
});

test("only reconciled trips of the rider count, and one without deliveries is still a day", async () => {
  const otherId = await addPayEmployee({ db: seeded.db, role: "rider" });
  await addTrip({ loadedAt: "2026-06-01T01:00:00Z", qty: 6 });
  await addTrip({ loadedAt: "2026-06-02T01:00:00Z" });
  await addTrip({ loadedAt: "2026-06-03T01:00:00Z", qty: 100, status: "open" });
  await addTrip({ loadedAt: "2026-06-04T01:00:00Z", qty: 200, status: "returning" });
  await addTrip({ loadedAt: "2026-06-05T01:00:00Z", qty: 300, status: "returned" });
  await addTrip({ loadedAt: "2026-06-06T01:00:00Z", qty: 400, driverId: otherId });

  const days = await readDays();

  expect(days).toEqual([0, 6]);
});

test("the containers are those of deliveries that are not voided, paid in any way", async () => {
  const tripId = await addTrip({ loadedAt: "2026-06-01T01:00:00Z" });

  await addDelivery({
    tripId,
    lines: [{ qty: 2 }, { qty: 3, productId: slimId }, { qty: 50, productId: bottleId }],
  });

  await addDelivery({ tripId, lines: [{ qty: 7 }], paymentType: "credit" });
  await addDelivery({ tripId, lines: [{ qty: 90 }], voidedAt: "2026-06-02T02:00:00Z" });

  const days = await readDays();

  expect(days).toEqual([12]);
});

test("containers delivered after the period count for the day the trip was loaded", async () => {
  const tripId = await addTrip({ loadedAt: "2026-06-07T15:00:00.000Z" });
  await addDelivery({ tripId, lines: [{ qty: 4 }], createdAt: "2026-06-07T17:00:00.000Z" });

  const days = await readDays();

  expect(days).toEqual([4]);
});
