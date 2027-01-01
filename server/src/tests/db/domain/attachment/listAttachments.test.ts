import type { TAttachmentRecordType } from "@wrs/contract/attachment";
import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { listAttachments } from "../../../../domain/attachment/listAttachments.ts";
import { BUILTIN_ROLE_IDS } from "../../support/builtinRoleIds.ts";
import { insertFile } from "../../support/insertFile.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { resetRolePermissions } from "../../support/resetRolePermissions.ts";
import { runHandler } from "../../support/runHandler.ts";

type TInsertAttachmentOptions = { id: string; recordId: string; fileId: string; createdBy: string; createdAt: string; deletedAt?: string };

const AT = "2026-01-01T00:00:00Z";

const CONSUMABLE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000b01";
const OTHER_CONSUMABLE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000b02";
const SUPPLIER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000b03";
const WASHER_LOAN_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000b04";
const MISSING_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000bff";

const FILE_IDS = [
  "7a1e0c52-0b0d-4c1e-9d3a-5f0000000c01",
  "7a1e0c52-0b0d-4c1e-9d3a-5f0000000c02",
  "7a1e0c52-0b0d-4c1e-9d3a-5f0000000c03",
  "7a1e0c52-0b0d-4c1e-9d3a-5f0000000c04",
] as const;

const ATTACHMENT_IDS = [
  "7a1e0c52-0b0d-4c1e-9d3a-5f0000000d01",
  "7a1e0c52-0b0d-4c1e-9d3a-5f0000000d02",
  "7a1e0c52-0b0d-4c1e-9d3a-5f0000000d03",
  "7a1e0c52-0b0d-4c1e-9d3a-5f0000000d04",
] as const;

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;
let cashierId: string;
let washerId: string;
let helperId: string;

const insertAttachment = async ({ id, recordId, fileId, createdBy, createdAt, deletedAt }: TInsertAttachmentOptions) => {
  await seeded.db
    .insertInto("attachments")
    .values({
      id,
      record_type: "consumable",
      record_id: recordId,
      file_id: fileId,
      created_by: createdBy,
      created_at: createdAt,
      deleted_at: deletedAt ?? null,
    })
    .execute();
};

const list = ({ actorId, recordType, recordId }: { actorId: string; recordType: TAttachmentRecordType; recordId: string }) =>
  runHandler({ db: seeded.db, actorId, run: (ctx) => listAttachments(ctx, { query: { recordType, recordId } }) });

const listConsumable = (actorId: string) => list({ actorId, recordType: "consumable", recordId: CONSUMABLE_ID });

const clearAttachments = async () => {
  await seeded.db.deleteFrom("attachments").execute();
};

beforeAll(async () => {
  seeded = await openSeededDb();
  const { db } = seeded;
  ownerId = await readEmployeeId({ db, username: "owner" });
  cashierId = await readEmployeeId({ db, username: "cashier" });
  washerId = await readEmployeeId({ db, username: "washer" });
  helperId = await readEmployeeId({ db, username: "helper" });

  await db.transaction().execute(async (trx) => {
    await sql`set local session_replication_role = replica`.execute(trx);
    await sql`insert into consumables (id, created_at, name, unit, kind) values (${CONSUMABLE_ID}, ${AT}, 'Filter', 'pc', 'general')`.execute(trx);
    await sql`insert into consumables (id, created_at, name, unit, kind) values (${OTHER_CONSUMABLE_ID}, ${AT}, 'Cap', 'pc', 'general')`.execute(trx);
    await sql`insert into suppliers (id, created_at, name) values (${SUPPLIER_ID}, ${AT}, 'Supplier')`.execute(trx);
    await sql`insert into loans (id, created_at, employee_id, type, principal) values (${WASHER_LOAN_ID}, ${AT}, ${washerId}, 'advance', 100)`.execute(trx);
  });

  await insertFile({ db, id: FILE_IDS[0], uploadedBy: ownerId, originalName: "plan.pdf", mime: "application/pdf", size: 2048 });
  await insertFile({ db, id: FILE_IDS[1], uploadedBy: ownerId });
  await insertFile({ db, id: FILE_IDS[2], uploadedBy: ownerId });
  await insertFile({ db, id: FILE_IDS[3], uploadedBy: ownerId });
});

afterAll(async () => {
  await seeded.db.destroy();
});

describe("listAttachments", () => {
  test("lists the live attachments of one record, oldest first", async () => {
    await clearAttachments();
    await insertAttachment({ id: ATTACHMENT_IDS[0], recordId: CONSUMABLE_ID, fileId: FILE_IDS[0], createdBy: ownerId, createdAt: "2026-01-03T00:00:00Z" });
    await insertAttachment({ id: ATTACHMENT_IDS[1], recordId: CONSUMABLE_ID, fileId: FILE_IDS[1], createdBy: ownerId, createdAt: "2026-01-01T00:00:00Z" });
    await insertAttachment({ id: ATTACHMENT_IDS[2], recordId: CONSUMABLE_ID, fileId: FILE_IDS[2], createdBy: ownerId, createdAt: "2026-01-02T00:00:00Z" });

    const { items } = await listConsumable(ownerId);

    expect(items.map(({ id }) => id)).toStrictEqual([ATTACHMENT_IDS[1], ATTACHMENT_IDS[2], ATTACHMENT_IDS[0]]);
  });

  test("rows with the same created_at are ordered by id", async () => {
    await clearAttachments();
    await insertAttachment({ id: ATTACHMENT_IDS[2], recordId: CONSUMABLE_ID, fileId: FILE_IDS[0], createdBy: ownerId, createdAt: AT });
    await insertAttachment({ id: ATTACHMENT_IDS[0], recordId: CONSUMABLE_ID, fileId: FILE_IDS[1], createdBy: ownerId, createdAt: AT });
    await insertAttachment({ id: ATTACHMENT_IDS[1], recordId: CONSUMABLE_ID, fileId: FILE_IDS[2], createdBy: ownerId, createdAt: AT });

    const { items } = await listConsumable(ownerId);

    expect(items.map(({ id }) => id)).toStrictEqual([ATTACHMENT_IDS[0], ATTACHMENT_IDS[1], ATTACHMENT_IDS[2]]);
  });

  test("a removed attachment is left out", async () => {
    await clearAttachments();
    await insertAttachment({ id: ATTACHMENT_IDS[0], recordId: CONSUMABLE_ID, fileId: FILE_IDS[0], createdBy: ownerId, createdAt: AT });
    await insertAttachment({ id: ATTACHMENT_IDS[1], recordId: CONSUMABLE_ID, fileId: FILE_IDS[1], createdBy: ownerId, createdAt: AT, deletedAt: AT });

    const { items } = await listConsumable(ownerId);

    expect(items.map(({ id }) => id)).toStrictEqual([ATTACHMENT_IDS[0]]);
  });

  test("attachments of another record or another type are left out", async () => {
    await clearAttachments();
    await insertAttachment({ id: ATTACHMENT_IDS[0], recordId: CONSUMABLE_ID, fileId: FILE_IDS[0], createdBy: ownerId, createdAt: AT });
    await insertAttachment({ id: ATTACHMENT_IDS[1], recordId: OTHER_CONSUMABLE_ID, fileId: FILE_IDS[0], createdBy: ownerId, createdAt: AT });

    await seeded.db
      .insertInto("attachments")
      .values({ id: ATTACHMENT_IDS[2], record_type: "supplier", record_id: CONSUMABLE_ID, file_id: FILE_IDS[0], created_by: ownerId, created_at: AT })
      .execute();

    const { items } = await listConsumable(ownerId);

    expect(items.map(({ id }) => id)).toStrictEqual([ATTACHMENT_IDS[0]]);
  });

  test("canAdd is true for edit and false for view", async () => {
    const edit = await list({ actorId: ownerId, recordType: "supplier", recordId: SUPPLIER_ID });
    const view = await list({ actorId: washerId, recordType: "loan", recordId: WASHER_LOAN_ID });

    expect(edit).toStrictEqual({ items: [], canAdd: true });
    expect(view).toStrictEqual({ items: [], canAdd: false });
  });

  test("canRemove: a manager sees true on every row; a creator without manage sees true only on their own; a viewer sees false", async () => {
    await clearAttachments();
    await resetRolePermissions({ db: seeded.db, roleId: BUILTIN_ROLE_IDS.washer, permissions: ["inventory.view"] });
    await insertAttachment({ id: ATTACHMENT_IDS[0], recordId: CONSUMABLE_ID, fileId: FILE_IDS[0], createdBy: ownerId, createdAt: "2026-01-01T00:00:00Z" });
    await insertAttachment({ id: ATTACHMENT_IDS[1], recordId: CONSUMABLE_ID, fileId: FILE_IDS[1], createdBy: cashierId, createdAt: "2026-01-02T00:00:00Z" });

    const manager = await listConsumable(ownerId);
    const creator = await listConsumable(cashierId);
    const viewer = await listConsumable(washerId);

    expect(manager.items.map(({ canRemove }) => canRemove)).toStrictEqual([true, true]);
    expect(creator.items.map(({ canRemove }) => canRemove)).toStrictEqual([false, true]);
    expect(viewer.items.map(({ canRemove }) => canRemove)).toStrictEqual([false, false]);
    expect(viewer.canAdd).toBe(false);
  });

  test("no access is 404 not_found", async () => {
    const result = list({ actorId: helperId, recordType: "loan", recordId: WASHER_LOAN_ID });

    await expect(result).rejects.toMatchObject({ statusCode: 404, body: { code: "not_found", message: "Not found." } });
  });

  test("an unknown record is 404", async () => {
    const result = list({ actorId: ownerId, recordType: "consumable", recordId: MISSING_ID });

    await expect(result).rejects.toMatchObject({ statusCode: 404, body: { code: "not_found", message: "Not found." } });
  });

  test("items carry createdByName as first last, the mime and size of the file, and an ISO createdAt", async () => {
    await clearAttachments();
    await insertAttachment({ id: ATTACHMENT_IDS[0], recordId: CONSUMABLE_ID, fileId: FILE_IDS[0], createdBy: ownerId, createdAt: "2026-01-02T03:04:05.678Z" });
    const owner = await seeded.db.selectFrom("employees").select(["first_name", "last_name"]).where("id", "=", ownerId).executeTakeFirstOrThrow();

    const { items } = await listConsumable(ownerId);

    expect(items).toStrictEqual([
      {
        id: ATTACHMENT_IDS[0],
        recordType: "consumable",
        recordId: CONSUMABLE_ID,
        fileId: FILE_IDS[0],
        originalName: "plan.pdf",
        mime: "application/pdf",
        size: 2048,
        createdBy: ownerId,
        createdByName: `${owner.first_name} ${owner.last_name}`,
        createdAt: "2026-01-02T03:04:05.678Z",
        canRemove: true,
      },
    ]);
  });
});
