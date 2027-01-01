import { sql, type RawBuilder } from "kysely";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { readRecordAccess } from "../../../../domain/attachment/readRecordAccess.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { resetRolePermissions } from "../../support/resetRolePermissions.ts";
import { runHandler } from "../../support/runHandler.ts";
import { setActive } from "../../support/setActive.ts";
import { BUILTIN_ROLE_IDS } from "../../support/builtinRoleIds.ts";

type TInsertOptions = { id: string; ownerId: string };

const AT = "2026-01-01T00:00:00Z";

const MISSING_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f00000000ff";

const INSERTS: Record<string, (options: TInsertOptions) => RawBuilder<unknown>> = {
  customer: ({ id }) =>
    sql`insert into customers (id, created_at, first_name, last_name, phone, address) values (${id}, ${AT}, 'Ana', 'Cruz', ${id.slice(-12)}, 'Street')`,
  delivery: ({ id }) =>
    sql`insert into deliveries (id, created_at, trip_id, customer_id, amount, payment_type) values (${id}, ${AT}, gen_random_uuid(), gen_random_uuid(), 100, 'cash')`,
  payment: ({ id, ownerId }) =>
    sql`insert into payments (id, created_at, customer_id, amount, collected_by, source) values (${id}, ${AT}, gen_random_uuid(), 100, ${ownerId}, 'owner')`,
  expense: ({ id, ownerId }) =>
    sql`insert into expenses (id, created_at, category_id, amount, date, paid_by, source) values (${id}, ${AT}, gen_random_uuid(), 100, '2026-01-01', ${ownerId}, 'owner')`,
  consumable: ({ id }) => sql`insert into consumables (id, created_at, name, unit, kind) values (${id}, ${AT}, ${`Filter-${id}`}, 'pc', 'general')`,
  walk_in_sale: ({ id }) =>
    sql`insert into walk_in_sales (id, created_at, drawer_session_id, amount, payment_type) values (${id}, ${AT}, gen_random_uuid(), 100, 'cash')`,
  trip: ({ id, ownerId }) =>
    sql`insert into trips (id, created_at, rider_id, created_by, loaded_at) values (${id}, ${AT}, ${ownerId}, gen_random_uuid(), ${AT})`,
  drawer_session: ({ id, ownerId }) =>
    sql`insert into drawer_sessions (id, created_at, cashier_id, opened_at, opening_cash) values (${id}, ${AT}, ${ownerId}, ${AT}, 0)`,
  loan: ({ id, ownerId }) => sql`insert into loans (id, created_at, employee_id, type, principal) values (${id}, ${AT}, ${ownerId}, 'advance', 100)`,
  employee: ({ id }) =>
    sql`insert into employees (id, created_at, username, first_name, last_name, hire_date, role_id) values (${id}, ${AT}, ${`record-${id}`}, 'Rec', 'Ord', '2026-01-01', ${BUILTIN_ROLE_IDS.washer})`,
  purchase_order: ({ id }) =>
    sql`insert into purchase_orders (id, created_at, supplier_id, created_by) values (${id}, ${AT}, gen_random_uuid(), gen_random_uuid())`,
  supplier: ({ id }) => sql`insert into suppliers (id, created_at, name) values (${id}, ${AT}, ${`Supplier-${id}`})`,
  credit_adjustment: ({ id }) =>
    sql`insert into credit_adjustments (id, created_at, customer_id, amount, reason, created_by) values (${id}, ${AT}, gen_random_uuid(), 100, 'Fix', gen_random_uuid())`,
};

const RECORD_TYPES = Object.keys(INSERTS);

const toRecordId = ({ recordType, isOwnedByWasher }: { recordType: string; isOwnedByWasher: boolean }) => {
  const slot = RECORD_TYPES.indexOf(recordType) * 2 + (isOwnedByWasher ? 1 : 0);

  return `7a1e0c52-0b0d-4c1e-9d3a-5f${String(slot).padStart(10, "0")}`;
};

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;
let washerId: string;

const access = ({ actorId, recordType, recordId }: { actorId: string; recordType: string; recordId: string }) =>
  runHandler({ db: seeded.db, actorId, run: (ctx) => readRecordAccess(ctx, { recordType, recordId }) });

const washerAccess = (recordType: string) => access({ actorId: washerId, recordType, recordId: toRecordId({ recordType, isOwnedByWasher: false }) });

const washerOwnAccess = (recordType: string) => access({ actorId: washerId, recordType, recordId: toRecordId({ recordType, isOwnedByWasher: true }) });

const giveWasher = (permissions: Parameters<typeof resetRolePermissions>[0]["permissions"]) =>
  resetRolePermissions({ db: seeded.db, roleId: BUILTIN_ROLE_IDS.washer, permissions });

beforeAll(async () => {
  seeded = await openSeededDb();
  ownerId = await readEmployeeId({ db: seeded.db, username: "owner" });
  washerId = await readEmployeeId({ db: seeded.db, username: "washer" });

  await seeded.db.transaction().execute(async (trx) => {
    await sql`set local session_replication_role = replica`.execute(trx);

    for (const [recordType, insert] of Object.entries(INSERTS)) {
      await insert({ id: toRecordId({ recordType, isOwnedByWasher: false }), ownerId }).execute(trx);
      await insert({ id: toRecordId({ recordType, isOwnedByWasher: true }), ownerId: washerId }).execute(trx);
    }
  });
});

afterAll(async () => {
  await seeded.db.destroy();
});

describe("readRecordAccess", () => {
  test("covers every record type of the reference rows", async () => {
    const rows = await seeded.db.selectFrom("attachment_record_types").select("record_type").execute();

    expect(rows.map(({ record_type: recordType }) => recordType).sort()).toStrictEqual([...RECORD_TYPES].sort());
  });

  test("answers none for an unknown record type", async () => {
    const result = await access({ actorId: ownerId, recordType: "unknown", recordId: MISSING_ID });

    expect(result).toStrictEqual({ access: "none", canManage: false });
  });

  test("answers none for a record that does not exist, and still lets a manager manage", async () => {
    const result = await access({ actorId: ownerId, recordType: "customer", recordId: MISSING_ID });

    expect(result).toStrictEqual({ access: "none", canManage: true });
  });

  test.each(RECORD_TYPES)("lets the owner edit and manage a %s", async (recordType) => {
    const row = await seeded.db.selectFrom("attachment_record_types").selectAll().where("record_type", "=", recordType).executeTakeFirstOrThrow();
    const result = await access({ actorId: ownerId, recordType, recordId: toRecordId({ recordType, isOwnedByWasher: false }) });

    expect(row.manage_permissions.length).toBeGreaterThan(0);
    expect(result).toStrictEqual({ access: "edit", canManage: true });
  });

  test("lets a caller with only a view permission view", async () => {
    await giveWasher(["sales.view"]);

    const result = await washerAccess("drawer_session");

    expect(result).toStrictEqual({ access: "view", canManage: false });
  });

  test("lets a caller with only an edit permission edit without managing", async () => {
    await giveWasher(["sales.counter"]);

    const result = await washerAccess("walk_in_sale");

    expect(result).toStrictEqual({ access: "edit", canManage: false });
  });

  test("lets a caller with a manage permission edit and manage", async () => {
    await giveWasher(["sales.manage"]);

    const result = await washerAccess("walk_in_sale");

    expect(result).toStrictEqual({ access: "edit", canManage: true });
  });

  test.each(["walk_in_sale", "supplier", "payment"])("gives a caller with no permission on a %s that is not theirs no access", async (recordType) => {
    await giveWasher(["inventory.logs"]);

    const result = await washerAccess(recordType);

    expect(result).toStrictEqual({ access: "none", canManage: false });
  });

  test.each(["payment", "expense", "trip", "drawer_session"])("lets a caller with no permission edit their own %s", async (recordType) => {
    await giveWasher(["inventory.logs"]);

    const result = await washerOwnAccess(recordType);

    expect(result).toStrictEqual({ access: "edit", canManage: false });
  });

  test("lets a caller with no permission only view their own loan", async () => {
    await giveWasher(["inventory.logs"]);

    const result = await washerOwnAccess("loan");

    expect(result).toStrictEqual({ access: "view", canManage: false });
  });

  test("gives a caller with no permission no access to a record of a type without an owner column", async () => {
    await giveWasher(["inventory.logs"]);

    const result = await washerOwnAccess("supplier");

    expect(result).toStrictEqual({ access: "none", canManage: false });
  });

  test("answers none for an inactive caller who holds every permission", async () => {
    await giveWasher(["sales.manage"]);
    await setActive({ db: seeded.db, employeeId: washerId, isActive: false });

    try {
      const result = await washerAccess("walk_in_sale");

      expect(result).toStrictEqual({ access: "none", canManage: false });
    } finally {
      await setActive({ db: seeded.db, employeeId: washerId, isActive: true });
    }
  });
});
