import { randomUUID } from "node:crypto";
import type { TPayFrequency } from "@wrs/contract/employee";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { addPayEmployee } from "../../support/addPayEmployee.ts";
import { insertCreditAdjustment } from "../../support/insertCreditAdjustment.ts";
import { insertCustomer } from "../../support/insertCustomer.ts";
import { insertDelivery } from "../../support/insertDelivery.ts";
import { insertPayLine } from "../../support/insertPayLine.ts";
import { insertPayment } from "../../support/insertPayment.ts";
import { insertPayRun } from "../../support/insertPayRun.ts";
import { insertTrip } from "../../support/insertTrip.ts";
import { insertWalkInSale } from "../../support/insertWalkInSale.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readFigures } from "../../support/readFigures.ts";
import { resetPayroll } from "../../support/resetPayroll.ts";

const ENDS_AT = "2026-06-07T15:59:59.999Z";
const AFTER_END = "2026-06-07T16:00:00.000Z";

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let riderId: string;
let otherId: string;

const addCustomer = async () => {
  const id = randomUUID();
  await insertCustomer({ db: seeded.db, id });

  return id;
};

const addDelivery = async ({
  amount,
  createdAt,
  customerId,
  driverId = riderId,
  paymentType,
  voidedAt,
  loadedAt = createdAt,
}: {
  amount: number;
  createdAt: string;
  loadedAt?: string;
  customerId?: string;
  driverId?: string;
  paymentType?: "cash" | "credit";
  voidedAt?: string;
}) => {
  const tripId = await insertTrip({ db: seeded.db, riderId: driverId, loadedAt, status: "open" });
  const debtorId = customerId ?? (await addCustomer());
  await insertDelivery({ db: seeded.db, tripId, customerId: debtorId, amount, createdAt, paymentType, voidedAt });
};

const readCredit = async (runId?: string) => {
  const { rider } = await readFigures({ db: seeded.db, employeeId: riderId, runId });

  return rider?.credit;
};

beforeAll(async () => {
  seeded = await openSeededDb();
});

beforeEach(async () => {
  await resetPayroll(seeded.db);
  riderId = await addPayEmployee({ db: seeded.db, role: "rider" });
  otherId = await addPayEmployee({ db: seeded.db, role: "rider" });
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("what is outstanding is the unpaid credit of the rider's deliveries up to the end of the last day", async () => {
  await addDelivery({ amount: 1, createdAt: "2026-03-01T01:00:00Z" });
  await addDelivery({ amount: 20, createdAt: ENDS_AT });
  await addDelivery({ amount: 400, createdAt: AFTER_END });
  await addDelivery({ amount: 8000, createdAt: "2026-03-02T01:00:00Z", paymentType: "cash" });
  await addDelivery({ amount: 16_000, createdAt: "2026-03-02T01:00:00Z", voidedAt: "2026-03-03T01:00:00Z" });
  await addDelivery({ amount: 32_000, createdAt: "2026-03-02T01:00:00Z", driverId: otherId });

  const credit = await readCredit();

  expect(credit?.outstanding).toBe(21);
});

test("payments up to the end of the last day lower it, oldest charge first", async () => {
  const { db } = seeded;
  const customerId = await addCustomer();
  await insertWalkInSale({ db, customerId, amount: 300, createdAt: "2026-05-01T01:00:00Z" });
  await addDelivery({ customerId, amount: 1000, createdAt: "2026-05-02T01:00:00Z" });
  await insertCreditAdjustment({ db, customerId, amount: 700, createdAt: "2026-05-03T01:00:00Z" });
  await insertPayment({ db, customerId, amount: 500, createdAt: ENDS_AT });
  await insertPayment({ db, customerId, amount: 600, createdAt: AFTER_END });
  await insertCreditAdjustment({ db, customerId, amount: -50, createdAt: "2026-06-07T01:00:00Z" });
  await insertCreditAdjustment({ db, customerId, amount: -60, createdAt: AFTER_END });

  const credit = await readCredit();

  expect(credit?.outstanding).toBe(750);
});

test("what was given is every credit delivery of the period, also one already paid", async () => {
  const { db } = seeded;
  const customerId = await addCustomer();
  await addDelivery({ amount: 1, createdAt: "2026-05-31T15:59:59.999Z" });
  await addDelivery({ amount: 20, createdAt: "2026-05-31T16:00:00.000Z", customerId });
  await addDelivery({ amount: 400, createdAt: ENDS_AT });
  await addDelivery({ amount: 8000, createdAt: AFTER_END });
  await addDelivery({ amount: 16_000, createdAt: "2026-06-03T01:00:00Z", paymentType: "cash" });
  await addDelivery({ amount: 32_000, createdAt: "2026-06-03T01:00:00Z", voidedAt: "2026-06-04T01:00:00Z" });
  await addDelivery({ amount: 64_000, createdAt: "2026-06-03T01:00:00Z", driverId: otherId });
  await insertPayment({ db, customerId, amount: 20, createdAt: "2026-06-05T01:00:00Z" });

  const credit = await readCredit();

  expect(credit?.given).toBe(420);
});

test("what was applied is what other finalized runs held and did not recover", async () => {
  const { db } = seeded;

  const addLine = async ({
    runId,
    status = "finalized",
    employeeId = riderId,
    creditHeld,
    creditRecovered,
  }: {
    runId?: string;
    status?: "draft" | "finalized";
    employeeId?: string;
    creditHeld: number;
    creditRecovered: number;
  }) => {
    const id = await insertPayRun({ db, id: runId, periodStart: "2026-05-01", periodEnd: "2026-05-07", status });
    await insertPayLine({ db, runId: id, employeeId, creditHeld, creditRecovered });
  };
  const ownRunId = randomUUID();
  await addLine({ creditHeld: 900, creditRecovered: 100 });
  await addLine({ creditHeld: 70, creditRecovered: 50 });
  await addLine({ runId: ownRunId, creditHeld: 1000, creditRecovered: 0 });
  await addLine({ status: "draft", creditHeld: 2000, creditRecovered: 0 });
  await addLine({ employeeId: otherId, creditHeld: 3000, creditRecovered: 0 });

  const credit = await readCredit(ownRunId);

  expect(credit).toEqual({ outstanding: 0, given: 0, applied: 820 });
});

test.each<{ name: string; frequency: TPayFrequency; periodStart: string; periodEnd: string }>([
  { name: "a run of a later period", frequency: "weekly", periodStart: "2026-06-08", periodEnd: "2026-06-14" },
  { name: "a monthly run", frequency: "monthly", periodStart: "2026-05-01", periodEnd: "2026-05-31" },
  { name: "a monthly run over the period", frequency: "monthly", periodStart: "2026-06-01", periodEnd: "2026-06-30" },
])("what was applied includes what $name held", async ({ frequency, periodStart, periodEnd }) => {
  const { db } = seeded;
  const runId = await insertPayRun({ db, frequency, periodStart, periodEnd, status: "finalized" });
  await insertPayLine({ db, runId, employeeId: riderId, creditHeld: 900, creditRecovered: 200 });

  const credit = await readCredit();

  expect(credit?.applied).toBe(700);
});

test.each([
  { loadedAt: "2026-05-31T15:00:00.000Z", createdAt: "2026-05-31T17:00:00.000Z", given: 20 },
  { loadedAt: "2026-06-07T15:00:00.000Z", createdAt: "2026-06-07T17:00:00.000Z", given: 0 },
])("credit counts on the day of its delivery: loaded $loadedAt, delivered $createdAt gives $given", async ({ loadedAt, createdAt, given }) => {
  await addDelivery({ amount: 20, loadedAt, createdAt });

  const credit = await readCredit();

  expect(credit?.given).toBe(given);
});
