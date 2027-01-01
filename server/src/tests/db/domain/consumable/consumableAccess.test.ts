import type { TPortedRpcName } from "@wrs/contract/rpc/index";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { insertConsumable } from "../../support/insertConsumable.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";

const CONSUMABLE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000311";

const ACTORS = [
  { username: "owner", workspace: "owner" },
  { username: "cashier", workspace: "cashier" },
  { username: "rider1", workspace: "rider" },
  { username: "washer", workspace: "staff" },
  { username: "helper", workspace: "staff" },
] as const;

type TUsername = (typeof ACTORS)[number]["username"];

const OWNER_ONLY: readonly TUsername[] = ["owner"];
const OWNER_AND_CASHIER: readonly TUsername[] = ["owner", "cashier"];

const CALLS: { fn: TPortedRpcName; payload: object; allowed: readonly TUsername[] }[] = [
  { fn: "list_consumables", payload: {}, allowed: OWNER_AND_CASHIER },
  { fn: "create_consumable", payload: { body: { name: "Seal", unit: "pc", kind: "general", reorderLevel: 1 } }, allowed: OWNER_ONLY },
  { fn: "update_consumable", payload: { id: CONSUMABLE_ID, body: { unit: "box" } }, allowed: OWNER_ONLY },
  { fn: "put_consumable_usages", payload: { id: CONSUMABLE_ID, body: { usages: [] } }, allowed: OWNER_ONLY },
  { fn: "list_stock_entries", payload: {}, allowed: OWNER_ONLY },
  { fn: "create_stock_entry", payload: { body: { kind: "restock", consumableId: CONSUMABLE_ID, qty: 1 } }, allowed: OWNER_AND_CASHIER },
];

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
const cookieJars = new Map<TUsername, Record<string, string>>();

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;
  await insertConsumable({ db, id: CONSUMABLE_ID, name: "Cap" });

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

describe.each(ACTORS)("stock calls by $username", ({ username, workspace }) => {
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
