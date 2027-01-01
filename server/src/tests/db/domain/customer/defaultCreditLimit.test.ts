import { afterAll, beforeAll, expect, test } from "vitest";
import { readCustomer } from "../../../../domain/customer/readCustomer.ts";
import { insertCustomer } from "../../support/insertCustomer.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";

const CUSTOMER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000001601";
const OWN_LIMIT_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000001602";
const RAISED_AT = "2026-06-15T04:00:00.000Z";

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;

const readAt = (now: string, id = CUSTOMER_ID) => runHandler({ db: seeded.db, actorId: ownerId, now: new Date(now), run: (ctx) => readCustomer(ctx, id) });

beforeAll(async () => {
  seeded = await openSeededDb();
  const { db } = seeded;
  ownerId = await readEmployeeId({ db, username: "owner" });
  await insertCustomer({ db, id: CUSTOMER_ID });
  await insertCustomer({ db, id: OWN_LIMIT_ID });
  await db.updateTable("customers").set({ credit_limit: 0 }).where("id", "=", OWN_LIMIT_ID).execute();

  await db
    .insertInto("settings")
    .values([
      { key: "customer.creditLimit", value: "70000", effective_from: "2026-06-01T00:00:00.000Z" },
      { key: "customer.creditLimit", value: "90000", effective_from: RAISED_AT },
    ])
    .execute();
});

afterAll(async () => {
  await seeded.db.destroy();
});

test.each([
  { name: "one millisecond before the newer setting starts", now: "2026-06-15T03:59:59.999Z", creditLimit: 70_000 },
  { name: "when the newer setting starts", now: RAISED_AT, creditLimit: 90_000 },
])("the default credit limit $name is $creditLimit", async ({ now, creditLimit }) => {
  const customer = await readAt(now);

  expect(customer).toMatchObject({ creditLimit, creditLimitOverride: null });
});

test("a limit of zero on the customer wins over the setting", async () => {
  const customer = await readAt(RAISED_AT, OWN_LIMIT_ID);

  expect(customer).toMatchObject({ creditLimit: 0, creditLimitOverride: 0 });
});
