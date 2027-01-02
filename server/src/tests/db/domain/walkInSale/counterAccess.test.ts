import { randomUUID } from "node:crypto";
import type { TWorkspace } from "@wrs/contract/auth";
import type { TPermission } from "@wrs/contract/permission";
import type { TPortedRpcName } from "@wrs/contract/rpc/index";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { countCounterRows } from "../../support/countCounterRows.ts";
import { insertBuyer } from "../../support/insertBuyer.ts";
import { insertContainerLoan } from "../../support/insertContainerLoan.ts";
import { insertDrawerSession } from "../../support/insertDrawerSession.ts";
import { insertRole } from "../../support/insertRole.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openCounter } from "../../support/openCounter.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { resetCounter } from "../../support/resetCounter.ts";
import { resetRolePermissions } from "../../support/resetRolePermissions.ts";
import { toSaleLine } from "../../support/toSaleLine.ts";

const ACTORS: { permission: TPermission; username: string; workspace: TWorkspace }[] = [
  { permission: "sales.counter", username: "multi", workspace: "cashier" },
  { permission: "sales.view", username: "rider1", workspace: "owner" },
  { permission: "reports.view", username: "rider2", workspace: "owner" },
  { permission: "receivables.view", username: "washer", workspace: "owner" },
];

const toSaleBody = () => ({ body: { paymentType: "cash", lines: [toSaleLine(counter.boxId)] } });
const toReturnBody = (customerId: string) => ({ body: { customerId, lines: [{ containerType: "round", qty: 1 }] } });

const CALLS: { fn: TPortedRpcName; permissions: readonly TPermission[]; toPayload: (customerId: string) => object }[] = [
  { fn: "quote_walk_in_sale", permissions: ["sales.counter"], toPayload: toSaleBody },
  { fn: "create_walk_in_sale", permissions: ["sales.counter"], toPayload: toSaleBody },
  { fn: "quote_container_return", permissions: ["sales.counter"], toPayload: toReturnBody },
  { fn: "commit_container_return", permissions: ["sales.counter"], toPayload: toReturnBody },
  { fn: "list_sales", permissions: ["sales.view", "reports.view"], toPayload: () => ({}) },
  { fn: "list_deposits", permissions: ["receivables.view"], toPayload: () => ({}) },
];

let counter: Awaited<ReturnType<typeof openCounter>>;
const actors = new Map<TPermission, { id: string; cookies: Record<string, string> }>();

beforeAll(async () => {
  counter = await openCounter();
  const { app, db } = counter;

  for (const { permission, username } of ACTORS) {
    const roleId = randomUUID();
    const id = await readEmployeeId({ db, username });
    await insertRole({ db, id: roleId, name: `Only ${permission}` });
    await resetRolePermissions({ db, roleId, permissions: [permission] });
    await db.updateTable("employees").set({ role_id: roleId }).where("id", "=", id).execute();
    await db.deleteFrom("employee_permission_overrides").where("employee_id", "=", id).execute();
    const cookies = await logInCookies({ app, username });
    actors.set(permission, { id, cookies });
  }
});

beforeEach(async () => {
  await resetCounter(counter);

  for (const { id } of actors.values()) {
    await insertDrawerSession({ db: counter.db, id: randomUUID(), cashierId: id });
  }
});

afterAll(async () => {
  await counter.close();
});

describe.each(ACTORS)("a role with only $permission", ({ permission, workspace }) => {
  test.each(CALLS)("$fn", async ({ fn, permissions, toPayload }) => {
    const { app, db } = counter;
    const customerId = await insertBuyer({ db });
    await insertContainerLoan({ db, customerId, containerType: "round", qty: 1 });
    const before = await countCounterRows(db);

    const response = await app.inject({
      method: "POST",
      url: `/api/rpc/${fn}`,
      payload: toPayload(customerId),
      cookies: actors.get(permission)?.cookies,
      headers: { "x-workspace": workspace },
    });

    if (permissions.includes(permission)) {
      expect(response.statusCode).toBe(200);
    } else {
      const after = await countCounterRows(db);
      expect(response.statusCode).toBe(403);
      expect(response.json()).toEqual({ code: "auth.role_forbidden", message: "Your role can't do this." });
      expect(after).toEqual(before);
    }
  });
});
