import type { TPortedRpcName } from "@wrs/contract/rpc/index";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { insertFile } from "../../support/insertFile.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";

const FILE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000411";

const ACTORS = [
  { username: "owner", workspace: "owner" },
  { username: "cashier", workspace: "cashier" },
  { username: "rider1", workspace: "rider" },
  { username: "washer", workspace: "staff" },
  { username: "helper", workspace: "staff" },
] as const;

type TUsername = (typeof ACTORS)[number]["username"];

const OWNER_ONLY: readonly TUsername[] = ["owner"];
const ALL_BUT_RIDER: readonly TUsername[] = ["owner", "cashier", "washer", "helper"];

const LAB_TEST = { type: "Bacteria", date: "2026-06-01", result: "Passed", fileId: FILE_ID, nextDue: "2026-07-01" };

const CALLS: { fn: TPortedRpcName; payload: object; allowed: readonly TUsername[] }[] = [
  { fn: "list_water_readings", payload: {}, allowed: ALL_BUT_RIDER },
  { fn: "create_water_reading", payload: { body: { tds: 7 } }, allowed: ALL_BUT_RIDER },
  { fn: "list_lab_tests", payload: {}, allowed: OWNER_ONLY },
  { fn: "create_lab_test", payload: { body: LAB_TEST }, allowed: OWNER_ONLY },
];

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
const cookieJars = new Map<TUsername, Record<string, string>>();

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;
  const ownerId = await readEmployeeId({ db, username: "owner" });
  await insertFile({ db, id: FILE_ID, uploadedBy: ownerId });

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

describe.each(ACTORS)("water quality calls by $username", ({ username, workspace }) => {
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
