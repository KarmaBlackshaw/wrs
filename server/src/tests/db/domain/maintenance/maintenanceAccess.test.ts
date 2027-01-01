import type { TPortedRpcName } from "@wrs/contract/rpc/index";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { insertConsumable } from "../../support/insertConsumable.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";

const CONSUMABLE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000401";

const ACTORS = [
  { username: "owner", workspace: "owner" },
  { username: "cashier", workspace: "cashier" },
  { username: "rider1", workspace: "rider" },
  { username: "washer", workspace: "staff" },
  { username: "helper", workspace: "staff" },
] as const;

type TUsername = (typeof ACTORS)[number]["username"];

const OWNER_ONLY: readonly TUsername[] = ["owner"];
const PLANT_STAFF: readonly TUsername[] = ["owner", "cashier", "washer", "helper"];

const CALLS: { fn: TPortedRpcName; payload: object; allowed: readonly TUsername[] }[] = [
  { fn: "list_meter_readings", payload: {}, allowed: PLANT_STAFF },
  { fn: "create_meter_reading", payload: { body: { liters: 100 } }, allowed: PLANT_STAFF },
  { fn: "list_maintenance", payload: {}, allowed: OWNER_ONLY },
  {
    fn: "create_maintenance_log",
    payload: { body: { consumableId: CONSUMABLE_ID, at: "2026-01-05T00:00:00.000Z", meterLiters: 100 } },
    allowed: OWNER_ONLY,
  },
];

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
const cookieJars = new Map<TUsername, Record<string, string>>();

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;
  await db.deleteFrom("meter_readings").execute();
  await insertConsumable({ db, id: CONSUMABLE_ID, name: "Filter", kind: "maintenance" });

  for (const { username } of ACTORS) {
    const employeeId = await readEmployeeId({ db, username });
    await db.deleteFrom("employee_permission_overrides").where("employee_id", "=", employeeId).execute();
    const cookies = await logInCookies({ app, username });
    cookieJars.set(username, cookies);
  }
});

afterAll(async () => {
  await seeded.close();
});

describe.each(ACTORS)("meter and maintenance calls by $username", ({ username, workspace }) => {
  test.each(CALLS)("$fn", async ({ fn, payload, allowed }) => {
    const response = await seeded.app.inject({
      method: "POST",
      url: `/api/rpc/${fn}`,
      payload,
      cookies: cookieJars.get(username),
      headers: { "x-workspace": workspace },
    });

    const isAllowed = allowed.includes(username);

    expect(response.statusCode).toBe(isAllowed ? 200 : 403);

    if (!isAllowed) {
      expect(response.json()).toEqual({ code: "auth.role_forbidden", message: "Your role can't do this." });
    }
  });
});
