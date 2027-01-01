import { afterAll, beforeAll, expect, test } from "vitest";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { startTracked } from "../../support/startTracked.ts";
import { waitForLockWait } from "../../support/waitForLockWait.ts";

const HELD_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000001501";

let seeded: Awaited<ReturnType<typeof openSeededApp>>;

const toBody = ({ firstName, phone }: { firstName: string; phone: string }) => ({ firstName, lastName: "Reyes", phone, address: "Purok 2" });

const readByPhone = async (phone: string) => {
  const customers = await seeded.db.selectFrom("customers").select("first_name as firstName").where("phone", "=", phone).execute();

  return customers;
};

beforeAll(async () => {
  seeded = await openSeededApp();
});

afterAll(async () => {
  await seeded.close();
});

test("of two creates with one phone at once only one is saved", async () => {
  const { app, db } = seeded;
  const phone = "0917 000 1501";
  const cookies = await logInCookies({ app, username: "owner" });
  const held = await holdTransaction(db);

  await held
    .insertInto("customers")
    .values({ id: HELD_ID, first_name: "Held", last_name: "Row", phone, address: "Purok 1", created_at: "2026-01-01T00:00:00Z" })
    .execute();

  const create = (firstName: string) => startTracked(() => postRpc({ app, cookies, fn: "create_customer", payload: { body: toBody({ firstName, phone }) } }));

  const first = create("Ana");
  const isFirstWaiting = await waitForLockWait({ db, isSettled: first.isSettled });
  const second = create("Bea");
  const areBothWaiting = await waitForLockWait({ db, isSettled: () => first.isSettled() || second.isSettled(), waiters: 2 });
  await held.rollback().execute();
  const responses = await Promise.all([first.result, second.result]);

  const saved = await readByPhone(phone);
  const refused = responses.find(({ statusCode }) => statusCode !== 200);
  expect([isFirstWaiting, areBothWaiting]).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode).toSorted()).toEqual([200, 409]);
  expect(refused?.json()).toMatchObject({ code: "conflict" });
  expect(saved).toHaveLength(1);
});

test("the rider workspace is refused, also for a rider who may sell at the counter", async () => {
  const { app, db } = seeded;
  const phone = "0917 000 1502";
  const riderId = await readEmployeeId({ db, username: "rider1" });
  await db.insertInto("employee_permission_overrides").values({ employee_id: riderId, permission: "sales.counter", effect: "grant" }).execute();
  const cookies = await logInCookies({ app, username: "rider1" });

  const createIn = (workspace: "rider" | "cashier") =>
    app.inject({
      method: "POST",
      url: "/api/rpc/create_customer",
      payload: { body: toBody({ firstName: "Cora", phone }) },
      cookies,
      headers: { "x-workspace": workspace },
    });

  const refused = await createIn("rider");
  const savedFromRider = await readByPhone(phone);
  const accepted = await createIn("cashier");

  expect(refused.statusCode).toBe(403);
  expect(refused.json()).toMatchObject({ code: "auth.role_forbidden" });
  expect(savedFromRider).toEqual([]);
  expect(accepted.statusCode).toBe(200);
});

test("a refused rider is reported under riderId", async () => {
  const { app, db } = seeded;
  const cashierId = await readEmployeeId({ db, username: "cashier" });
  const cookies = await logInCookies({ app, username: "owner" });
  const body = { ...toBody({ firstName: "Dina", phone: "0917 000 1503" }), riderId: cashierId };

  const response = await postRpc({ app, cookies, fn: "create_customer", payload: { body } });

  expect(response.statusCode).toBe(422);
  expect(response.json()).toMatchObject({ code: "reference.not_found", details: { field: "riderId", riderId: cashierId } });
});
