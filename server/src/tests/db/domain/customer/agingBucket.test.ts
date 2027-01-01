import { afterAll, beforeAll, expect, test } from "vitest";
import { readCustomer } from "../../../../domain/customer/readCustomer.ts";
import { insertCustomer } from "../../support/insertCustomer.ts";
import { insertDelivery } from "../../support/insertDelivery.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";

const FIRST_INSTANT_OF_TODAY_IN_MANILA = new Date("2026-06-14T16:00:00.000Z");

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;

beforeAll(async () => {
  seeded = await openSeededDb();
  ownerId = await readEmployeeId({ db: seeded.db, username: "owner" });
});

afterAll(async () => {
  await seeded.db.destroy();
});

test.each([
  { suffix: 1401, createdAt: "2026-06-08T16:00:00.000Z", days: 6, bucket: "current" },
  { suffix: 1402, createdAt: "2026-06-08T15:59:59.999Z", days: 7, bucket: "7" },
  { suffix: 1403, createdAt: "2026-05-31T16:00:00.000Z", days: 14, bucket: "7" },
  { suffix: 1404, createdAt: "2026-05-31T15:59:59.999Z", days: 15, bucket: "15" },
  { suffix: 1405, createdAt: "2026-05-16T16:00:00.000Z", days: 29, bucket: "15" },
  { suffix: 1406, createdAt: "2026-05-16T15:59:59.999Z", days: 30, bucket: "30+" },
])("a charge of $createdAt is $days days old, bucket $bucket", async ({ suffix, createdAt, bucket }) => {
  const { db } = seeded;
  const customerId = `7a1e0c52-0b0d-4c1e-9d3a-5f000000${suffix}`;
  await insertCustomer({ db, id: customerId });
  await insertDelivery({ db, customerId, amount: 500, createdAt });

  const customer = await runHandler({ db, actorId: ownerId, now: FIRST_INSTANT_OF_TODAY_IN_MANILA, run: (ctx) => readCustomer(ctx, customerId) });

  expect(customer.agingBucket).toBe(bucket);
});
