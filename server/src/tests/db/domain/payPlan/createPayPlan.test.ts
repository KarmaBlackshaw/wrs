import type { TPayPlanCreate } from "@wrs/contract/employee";
import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { BUILTIN_ROLE_IDS } from "../../support/builtinRoleIds.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";
import { startTracked } from "../../support/startTracked.ts";
import { waitForLockWait } from "../../support/waitForLockWait.ts";

const EMPLOYEE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000051";

const CREATED_AT = "2026-01-01T00:00:00Z";

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let ownerCookies: Record<string, string>;

const create = (effectiveFrom: string) => {
  const body: TPayPlanCreate = { frequency: "weekly", rateBasis: "per_day", baseRate: 50_000, effectiveFrom };

  return postRpc({ app: seeded.app, cookies: ownerCookies, fn: "create_pay_plan", payload: { employee_id: EMPLOYEE_ID, body } });
};

const readPlans = () =>
  seeded.db
    .selectFrom("pay_plans")
    .select([sql<string>`effective_from::text`.as("from"), sql<string | null>`effective_to::text`.as("to")])
    .where("employee_id", "=", EMPLOYEE_ID)
    .orderBy("effective_from")
    .execute();

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;

  await db
    .insertInto("employees")
    .values({
      id: EMPLOYEE_ID,
      created_at: CREATED_AT,
      active: true,
      role_id: BUILTIN_ROLE_IDS.washer,
      username: "planless",
      first_name: "Plan",
      last_name: "Less",
      hire_date: "2026-01-05",
    })
    .execute();

  ownerCookies = await logInCookies({ app, username: "owner" });
});

beforeEach(async () => {
  await seeded.db.deleteFrom("pay_plans").where("employee_id", "=", EMPLOYEE_ID).execute();
});

afterAll(async () => {
  await seeded.close();
});

describe("two pay plans created for one employee at the same time", () => {
  test.each([
    {
      order: "later",
      first: "2026-03-01",
      second: "2026-04-01",
      statusCodes: [200, 200],
      plans: [
        { from: "2026-03-01", to: "2026-03-31" },
        { from: "2026-04-01", to: null },
      ],
    },
    { order: "earlier", first: "2026-04-01", second: "2026-03-01", statusCodes: [200, 409], plans: [{ from: "2026-04-01", to: null }] },
  ])("leave one open plan when the second starts $order", async ({ first, second, statusCodes, plans }) => {
    const { db } = seeded;
    const held = await holdTransaction(db);
    await held.selectFrom("employees").select("id").where("id", "=", EMPLOYEE_ID).forUpdate().execute();

    const firstCall = startTracked(() => create(first));
    const isFirstWaiting = await waitForLockWait({ db, isSettled: firstCall.isSettled });
    const secondCall = startTracked(() => create(second));
    const areBothWaiting = await waitForLockWait({ db, isSettled: () => firstCall.isSettled() || secondCall.isSettled(), waiters: 2 });
    await held.commit().execute();
    const responses = await Promise.all([firstCall.result, secondCall.result]);

    const stored = await readPlans();
    expect([isFirstWaiting, areBothWaiting]).toEqual([true, true]);
    expect(responses.map(({ statusCode }) => statusCode)).toEqual(statusCodes);
    expect(stored).toEqual(plans);
  });
});
