import { randomUUID } from "node:crypto";
import type { TPermission } from "@wrs/contract/permission";
import type { TPurchaseOrderStatus } from "@wrs/contract/purchaseOrder";
import type { TPortedRpcName } from "@wrs/contract/rpc/index";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { insertConsumable } from "../../support/insertConsumable.ts";
import { insertPurchaseOrder } from "../../support/insertPurchaseOrder.ts";
import { insertRole } from "../../support/insertRole.ts";
import { insertSupplier } from "../../support/insertSupplier.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { resetRolePermissions } from "../../support/resetRolePermissions.ts";
import { SEEDED_PASSWORD } from "../../support/seededPassword.ts";
import { toEmployeeBody } from "../../support/toEmployeeBody.ts";
import { toPermissionsWithout } from "../../support/toPermissionsWithout.ts";

type TActorName = "owner" | "cashier" | "rider1" | "washer" | "helper" | "rider2" | "multi" | "outsider";

type TIds = { supplierId: string; orderId: string; lineId: string };

type TCall = {
  fn: TPortedRpcName;
  need: "view" | "manage";
  status?: TPurchaseOrderStatus;
  toPayload: (ids: TIds) => object;
  toBody: (ids: TIds) => object;
};

const CONSUMABLE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000541";

const toRoleId = (slot: number) => `7a1e0c52-0b0d-4c1e-9d3a-5f000000055${slot}`;

const FORBIDDEN = { code: "auth.role_forbidden", message: "Your role can't do this." };

const ACTORS: { actor: string; username: TActorName; workspace: string; needs: readonly TCall["need"][] }[] = [
  { actor: "the owner", username: "owner", workspace: "owner", needs: ["view", "manage"] },
  { actor: "the cashier", username: "cashier", workspace: "cashier", needs: [] },
  { actor: "the rider", username: "rider1", workspace: "rider", needs: [] },
  { actor: "the washer", username: "washer", workspace: "staff", needs: [] },
  { actor: "the helper", username: "helper", workspace: "staff", needs: [] },
  { actor: "a role with only inventory.view", username: "rider2", workspace: "owner", needs: ["view"] },
  { actor: "a role with only inventory.manage", username: "multi", workspace: "owner", needs: ["view", "manage"] },
  { actor: "a role with everything but inventory.view", username: "outsider", workspace: "owner", needs: [] },
];

const CUSTOM_ROLES: { username: TActorName; roleId: string; permissions: TPermission[] }[] = [
  { username: "rider2", roleId: toRoleId(1), permissions: ["inventory.view"] },
  { username: "multi", roleId: toRoleId(2), permissions: ["inventory.manage"] },
  { username: "outsider", roleId: toRoleId(3), permissions: toPermissionsWithout("inventory.view") },
];

const LINE = { consumableId: CONSUMABLE_ID, qty: 2, unitCost: 300 };

const toCostedOrder = ({ orderId }: TIds) => ({
  id: orderId,
  total: 600,
  receivedTotal: 280,
  lines: [{ unitCost: 300, lineTotal: 600 }],
  receipts: [{ lines: [{ unitCost: 280, total: 280 }] }],
});

const toStatus =
  (status: TPurchaseOrderStatus) =>
  ({ orderId }: TIds) => ({ id: orderId, status, total: 600 });

const CALLS: TCall[] = [
  { fn: "list_suppliers", need: "view", toPayload: () => ({}), toBody: ({ supplierId }) => ({ total: 1, items: [{ id: supplierId }] }) },
  { fn: "list_supplier_options", need: "view", toPayload: () => ({}), toBody: ({ supplierId }) => [{ id: supplierId, name: "Aqua Parts" }] },
  {
    fn: "list_purchase_orders",
    need: "view",
    status: "partly_received",
    toPayload: () => ({}),
    toBody: ({ orderId }) => ({ total: 1, items: [{ id: orderId, total: 600, receivedTotal: 280 }] }),
  },
  {
    fn: "get_purchase_order",
    need: "view",
    status: "partly_received",
    toPayload: ({ orderId }) => ({ id: orderId }),
    toBody: toCostedOrder,
  },
  { fn: "create_supplier", need: "manage", toPayload: () => ({ body: { name: "New Supplier" } }), toBody: () => ({ name: "New Supplier" }) },
  {
    fn: "update_supplier",
    need: "manage",
    toPayload: ({ supplierId }) => ({ id: supplierId, body: { phone: "0917" } }),
    toBody: ({ supplierId }) => ({ id: supplierId, phone: "0917" }),
  },
  {
    fn: "create_purchase_order",
    need: "manage",
    toPayload: ({ supplierId }) => ({ body: { supplierId, lines: [LINE] } }),
    toBody: ({ supplierId }) => ({ supplierId, total: 600, lines: [{ unitCost: 300 }] }),
  },
  {
    fn: "update_purchase_order",
    need: "manage",
    toPayload: ({ orderId }) => ({ id: orderId, body: { notes: "changed" } }),
    toBody: ({ orderId }) => ({ id: orderId, notes: "changed", lines: [{ unitCost: 300 }] }),
  },
  { fn: "send_purchase_order", need: "manage", toPayload: ({ orderId }) => ({ id: orderId }), toBody: toStatus("ordered") },
  { fn: "cancel_purchase_order", need: "manage", toPayload: ({ orderId }) => ({ id: orderId }), toBody: toStatus("cancelled") },
  {
    fn: "close_purchase_order",
    need: "manage",
    status: "partly_received",
    toPayload: ({ orderId }) => ({ id: orderId }),
    toBody: toStatus("received"),
  },
  {
    fn: "receive_purchase_order",
    need: "manage",
    status: "ordered",
    toPayload: ({ orderId, lineId }) => ({ id: orderId, body: { lines: [{ lineId, qty: 1 }] } }),
    toBody: ({ orderId }) => ({ id: orderId, status: "partly_received", receivedTotal: 300 }),
  },
];

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let ownerId: string;
const cookieJars = new Map<TActorName, Record<string, string>>();

const readStored = async () => {
  const { db } = seeded;
  const suppliers = await db.selectFrom("suppliers").select(["id", "name", "phone"]).orderBy("name").execute();
  const orders = await db.selectFrom("purchase_orders").select(["id", "status", "notes"]).orderBy("id").execute();
  const receipts = await db.selectFrom("purchase_receipts").select("id").orderBy("id").execute();

  return { suppliers, orders, receipts };
};

const addOrder = async ({ supplierId, orderId, lineId }: TIds, status: TPurchaseOrderStatus = "draft") => {
  const { db } = seeded;

  await insertPurchaseOrder({ db, id: orderId, supplierId, createdBy: ownerId, status, lines: [{ id: lineId, ...LINE }] });

  if (status !== "partly_received") {
    return;
  }

  const receiptId = randomUUID();

  await db
    .insertInto("purchase_receipts")
    .values({ id: receiptId, purchase_order_id: orderId, received_by: ownerId, created_at: "2026-01-02T00:00:00Z" })
    .execute();

  await db
    .insertInto("purchase_receipt_lines")
    .values({
      id: randomUUID(),
      purchase_receipt_id: receiptId,
      purchase_order_line_id: lineId,
      qty: 1,
      unit_cost: 280,
      created_at: "2026-01-02T00:00:00Z",
    })
    .execute();
};

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;
  ownerId = await readEmployeeId({ db, username: "owner" });
  const ownerCookies = await logInCookies({ app, username: "owner" });
  await insertConsumable({ db, id: CONSUMABLE_ID, name: "Costed cap" });

  await app.inject({
    method: "POST",
    url: "/api/rpc/create_employee",
    payload: { body: toEmployeeBody({ username: "outsider", password: SEEDED_PASSWORD }) },
    cookies: ownerCookies,
    headers: { "x-workspace": "owner" },
  });

  for (const { username, roleId, permissions } of CUSTOM_ROLES) {
    const employeeId = await readEmployeeId({ db, username });
    await insertRole({ db, id: roleId, name: `Inventory of ${username}` });
    await resetRolePermissions({ db, roleId, permissions });
    await db.updateTable("employees").set({ role_id: roleId }).where("id", "=", employeeId).execute();
  }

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

describe.each(ACTORS)("purchasing called by $actor", ({ username, workspace, needs }) => {
  beforeEach(async () => {
    const { db } = seeded;
    await db.deleteFrom("purchase_receipt_lines").execute();
    await db.deleteFrom("purchase_receipts").execute();
    await db.deleteFrom("purchase_order_lines").execute();
    await db.deleteFrom("purchase_orders").execute();
    await db.deleteFrom("suppliers").execute();
  });

  test.each(CALLS)("$fn", async ({ fn, need, status, toPayload, toBody }) => {
    const ids = { supplierId: randomUUID(), orderId: randomUUID(), lineId: randomUUID() };
    await insertSupplier({ db: seeded.db, id: ids.supplierId, name: "Aqua Parts" });
    await addOrder(ids, status);
    const before = await readStored();

    const response = await seeded.app.inject({
      method: "POST",
      url: `/api/rpc/${fn}`,
      payload: toPayload(ids),
      cookies: cookieJars.get(username),
      headers: { "x-workspace": workspace },
    });

    const after = await readStored();

    if (needs.includes(need)) {
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject(toBody(ids));
    } else {
      expect(response.statusCode).toBe(403);
      expect(response.json()).toEqual(FORBIDDEN);
      expect(after).toEqual(before);
    }
  });
});
