import { sql, type RawBuilder } from "kysely";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { canReadFile } from "../../../../domain/file/canReadFile.ts";
import { BUILTIN_ROLE_IDS } from "../../support/builtinRoleIds.ts";
import { insertFile } from "../../support/insertFile.ts";
import { insertFileObject } from "../../support/insertFileObject.ts";
import { keepRolePermissions } from "../../support/keepRolePermissions.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { resetRolePermissions } from "../../support/resetRolePermissions.ts";
import { runHandler } from "../../support/runHandler.ts";
import { toPermissionsWithout } from "../../support/toPermissionsWithout.ts";

type TAttachOptions = { fileId: string; recordType: string; recordId: string; createdBy: string; isRemoved?: boolean };

const AT = "2026-01-01T00:00:00Z";

const toId = (slot: number) => `7a1e0c52-0b0d-4c1e-9d3a-5f${String(slot).padStart(10, "0")}`;

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;
let cashierId: string;
let washerId: string;
let helperId: string;
let riderId: string;

const readFile = ({ actorId, id, uploadedBy = riderId }: { actorId: string; id: string; uploadedBy?: string | null }) =>
  runHandler({ db: seeded.db, actorId, run: (ctx) => canReadFile(ctx, { id, uploadedBy }) });

const registerFile = async ({ id, uploadedBy = riderId }: { id: string; uploadedBy?: string }) => {
  await insertFileObject({ db: seeded.db, id, uploadedBy });
  await insertFile({ db: seeded.db, id, uploadedBy });
};

const plant = (...inserts: RawBuilder<unknown>[]) =>
  seeded.db.transaction().execute(async (trx) => {
    await sql`set local session_replication_role = replica`.execute(trx);

    for (const insert of inserts) {
      await insert.execute(trx);
    }
  });

const insertSupplier = (id: string) => sql`insert into suppliers (id, created_at, name) values (${id}, ${AT}, ${`Supplier-${id}`})`;

const insertConsumable = (id: string) =>
  sql`insert into consumables (id, created_at, name, unit, kind) values (${id}, ${AT}, ${`Filter-${id}`}, 'pc', 'general')`;

const insertLoan = ({ id, employeeId, fileId }: { id: string; employeeId: string; fileId: string | null }) =>
  sql`insert into loans (id, created_at, employee_id, type, principal, authorization_file_id) values (${id}, ${AT}, ${employeeId}, 'advance', 100, ${fileId})`;

const insertExpense = ({ id, fileId }: { id: string; fileId: string }) =>
  sql`insert into expenses (id, created_at, category_id, amount, date, paid_by, source, receipt_file_id) values (${id}, ${AT}, gen_random_uuid(), 100, '2026-01-01', ${ownerId}, 'owner', ${fileId})`;

const insertLabTest = ({ id, fileId }: { id: string; fileId: string }) =>
  sql`insert into lab_tests (id, created_at, created_by, date, file_id, next_due, result, type) values (${id}, ${AT}, ${ownerId}, '2026-01-01', ${fileId}, '2026-02-01', 'pass', 'water')`;

const insertReceipt = (fileId: string) =>
  sql`insert into receipts (created_at, created_by, file_id, merchant, receipt_date, total) values (${AT}, ${ownerId}, ${fileId}, 'Shop', '2026-01-01', 100)`;

const attach = async ({ fileId, recordType, recordId, createdBy, isRemoved = false }: TAttachOptions) => {
  await seeded.db
    .insertInto("attachments")
    .values({
      created_at: AT,
      record_type: recordType,
      record_id: recordId,
      file_id: fileId,
      created_by: createdBy,
      deleted_at: isRemoved ? AT : null,
      deleted_by: isRemoved ? ownerId : null,
    })
    .execute();
};

const EXACT_LINES = [
  {
    line: 2,
    code: "expenses.view" as const,
    plantFile: async (fileId: string) => {
      await registerFile({ id: fileId });
      await plant(insertExpense({ id: toId(302), fileId }));
    },
  },
  {
    line: 3,
    code: "payroll.view" as const,
    plantFile: async (fileId: string) => {
      await registerFile({ id: fileId });
      await plant(insertLoan({ id: toId(303), employeeId: riderId, fileId }));
    },
  },
  {
    line: 4,
    code: "inventory.view" as const,
    plantFile: async (fileId: string) => {
      await registerFile({ id: fileId });
      await plant(insertLabTest({ id: toId(304), fileId }));
    },
  },
  {
    line: 5,
    code: "receipts.view" as const,
    plantFile: async (fileId: string) => {
      await registerFile({ id: fileId });
      await plant(insertReceipt(fileId));
    },
  },
  {
    line: 6,
    code: "receipts.manage" as const,
    plantFile: (fileId: string) => insertFileObject({ db: seeded.db, id: fileId, uploadedBy: riderId }),
  },
];

beforeAll(async () => {
  seeded = await openSeededDb();
  ownerId = await readEmployeeId({ db: seeded.db, username: "owner" });
  cashierId = await readEmployeeId({ db: seeded.db, username: "cashier" });
  washerId = await readEmployeeId({ db: seeded.db, username: "washer" });
  helperId = await readEmployeeId({ db: seeded.db, username: "helper" });
  riderId = await readEmployeeId({ db: seeded.db, username: "rider1" });
});

afterAll(async () => {
  await seeded.db.destroy();
});

describe("canReadFile", () => {
  test("a helper is refused", async () => {
    const [fileId, supplierId] = [toId(100), toId(200)];
    await plant(insertSupplier(supplierId));
    await registerFile({ id: fileId });
    await attach({ fileId, recordType: "supplier", recordId: supplierId, createdBy: ownerId });

    const result = await readFile({ actorId: helperId, id: fileId });

    expect(result).toBe(false);
  });

  test("a washer is refused", async () => {
    const [fileId, supplierId] = [toId(101), toId(201)];
    await plant(insertSupplier(supplierId));
    await registerFile({ id: fileId });
    await attach({ fileId, recordType: "supplier", recordId: supplierId, createdBy: ownerId });

    const result = await readFile({ actorId: washerId, id: fileId });

    expect(result).toBe(false);
  });

  test("a cashier is refused the file of a loan, and the loan's own employee gets it", async () => {
    const [fileId, loanId] = [toId(102), toId(202)];
    await registerFile({ id: fileId });
    await plant(insertLoan({ id: loanId, employeeId: washerId, fileId }));
    await attach({ fileId, recordType: "loan", recordId: loanId, createdBy: ownerId });

    const cashierResult = await readFile({ actorId: cashierId, id: fileId });
    const washerResult = await readFile({ actorId: washerId, id: fileId });

    expect(cashierResult).toBe(false);
    expect(washerResult).toBe(true);
  });

  test("a manager gets the file of a removed attachment, and the person who attached it without manage rights does not", async () => {
    const [fileId, consumableId] = [toId(103), toId(203)];
    await plant(insertConsumable(consumableId));
    await registerFile({ id: fileId, uploadedBy: helperId });
    await attach({ fileId, recordType: "consumable", recordId: consumableId, createdBy: cashierId, isRemoved: true });

    const ownerResult = await readFile({ actorId: ownerId, id: fileId, uploadedBy: helperId });
    const cashierResult = await readFile({ actorId: cashierId, id: fileId, uploadedBy: helperId });

    expect(ownerResult).toBe(true);
    expect(cashierResult).toBe(false);
  });

  test("line 1: the uploader reads the file, another employee with nothing does not", async () => {
    const fileId = toId(104);
    await registerFile({ id: fileId, uploadedBy: washerId });

    const uploaderResult = await readFile({ actorId: washerId, id: fileId, uploadedBy: washerId });
    const otherResult = await readFile({ actorId: helperId, id: fileId, uploadedBy: washerId });

    expect(uploaderResult).toBe(true);
    expect(otherResult).toBe(false);
  });

  test("line 2: expenses.view reads an expense receipt, a cashier does not", async () => {
    const fileId = toId(105);
    await registerFile({ id: fileId });
    await plant(insertExpense({ id: toId(205), fileId }));

    const ownerResult = await readFile({ actorId: ownerId, id: fileId });
    const cashierResult = await readFile({ actorId: cashierId, id: fileId });

    expect(ownerResult).toBe(true);
    expect(cashierResult).toBe(false);
  });

  test("line 3: payroll.view reads a loan authorization, a cashier does not", async () => {
    const fileId = toId(106);
    await registerFile({ id: fileId });
    await plant(insertLoan({ id: toId(206), employeeId: washerId, fileId }));

    const ownerResult = await readFile({ actorId: ownerId, id: fileId });
    const cashierResult = await readFile({ actorId: cashierId, id: fileId });

    expect(ownerResult).toBe(true);
    expect(cashierResult).toBe(false);
  });

  test("line 4: inventory.view reads a lab test file, a washer does not", async () => {
    const fileId = toId(107);
    await registerFile({ id: fileId });
    await plant(insertLabTest({ id: toId(207), fileId }));

    const ownerResult = await readFile({ actorId: ownerId, id: fileId });
    const washerResult = await readFile({ actorId: washerId, id: fileId });

    expect(ownerResult).toBe(true);
    expect(washerResult).toBe(false);
  });

  test("line 5: receipts.view reads a receipt file, a cashier does not", async () => {
    const fileId = toId(108);
    await registerFile({ id: fileId });
    await plant(insertReceipt(fileId));

    const ownerResult = await readFile({ actorId: ownerId, id: fileId });
    const cashierResult = await readFile({ actorId: cashierId, id: fileId });

    expect(ownerResult).toBe(true);
    expect(cashierResult).toBe(false);
  });

  test("line 6: receipts.manage reads an unregistered file, a cashier does not, and a registered file is no longer open to it", async () => {
    const fileId = toId(109);
    await insertFileObject({ db: seeded.db, id: fileId, uploadedBy: riderId });

    const ownerResult = await readFile({ actorId: ownerId, id: fileId });
    const cashierResult = await readFile({ actorId: cashierId, id: fileId });

    await insertFile({ db: seeded.db, id: fileId, uploadedBy: riderId });

    const registeredResult = await readFile({ actorId: ownerId, id: fileId });

    expect(ownerResult).toBe(true);
    expect(cashierResult).toBe(false);
    expect(registeredResult).toBe(false);
  });

  test.each([
    { name: "loan first", isLoanFirst: true, fileId: toId(110), loanId: toId(210), consumableId: toId(211) },
    { name: "consumable first", isLoanFirst: false, fileId: toId(111), loanId: toId(212), consumableId: toId(213) },
  ])("two attachments where only the consumable one allows, $name", async ({ isLoanFirst, fileId, loanId, consumableId }) => {
    await registerFile({ id: fileId });
    await plant(insertLoan({ id: loanId, employeeId: washerId, fileId: null }), insertConsumable(consumableId));

    const loan = { fileId, recordType: "loan", recordId: loanId, createdBy: ownerId };
    const consumable = { fileId, recordType: "consumable", recordId: consumableId, createdBy: ownerId };

    await attach(isLoanFirst ? loan : consumable);
    await attach(isLoanFirst ? consumable : loan);

    const result = await readFile({ actorId: cashierId, id: fileId });

    expect(result).toBe(true);
  });

  test("the creator of a live attachment still reads it after losing access", async () => {
    const [fileId, loanId] = [toId(112), toId(214)];
    await registerFile({ id: fileId });
    await plant(insertLoan({ id: loanId, employeeId: washerId, fileId: null }));
    await attach({ fileId, recordType: "loan", recordId: loanId, createdBy: cashierId });

    const result = await readFile({ actorId: cashierId, id: fileId });

    expect(result).toBe(true);
  });

  test("a removed attachment is readable by its creator when the creator is the uploader", async () => {
    const [fileId, consumableId] = [toId(113), toId(215)];
    await plant(insertConsumable(consumableId));
    await registerFile({ id: fileId, uploadedBy: cashierId });
    await attach({ fileId, recordType: "consumable", recordId: consumableId, createdBy: cashierId, isRemoved: true });

    const result = await readFile({ actorId: cashierId, id: fileId, uploadedBy: cashierId });

    expect(result).toBe(true);
  });

  test.each(EXACT_LINES)("file line $line needs exactly $code", async ({ line, code, plantFile }) => {
    const fileId = toId(310 + line);
    const roleId = BUILTIN_ROLE_IDS.washer;
    await plantFile(fileId);
    await keepRolePermissions({ db: seeded.db, roleId });

    await resetRolePermissions({ db: seeded.db, roleId, permissions: [code] });
    const onlyResult = await readFile({ actorId: washerId, id: fileId });

    await resetRolePermissions({ db: seeded.db, roleId, permissions: toPermissionsWithout(code) });
    const withoutResult = await readFile({ actorId: washerId, id: fileId });

    expect(onlyResult).toBe(true);
    expect(withoutResult).toBe(false);
  });

  test("a file with no uploader is refused to an employee with no permissions", async () => {
    const fileId = toId(115);
    await insertFileObject({ db: seeded.db, id: fileId });
    await insertFile({ db: seeded.db, id: fileId, uploadedBy: riderId });

    const result = await readFile({ actorId: helperId, id: fileId, uploadedBy: null });

    expect(result).toBe(false);
  });

  test("an unknown file is refused", async () => {
    const result = await readFile({ actorId: cashierId, id: toId(114) });

    expect(result).toBe(false);
  });
});
