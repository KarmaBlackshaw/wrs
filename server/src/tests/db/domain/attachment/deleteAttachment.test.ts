import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { deleteAttachment } from "../../../../domain/attachment/deleteAttachment.ts";
import { makeCtx } from "../../../../lib/context/makeCtx.ts";
import { BUILTIN_ROLE_IDS } from "../../support/builtinRoleIds.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { insertFile } from "../../support/insertFile.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { resetRolePermissions } from "../../support/resetRolePermissions.ts";
import { runHandler } from "../../support/runHandler.ts";
import { startTracked } from "../../support/startTracked.ts";
import { waitForLockWait } from "../../support/waitForLockWait.ts";

type TInsertAttachmentOptions = { id: string; recordType: "consumable" | "loan"; recordId: string; createdBy: string; deletedAt?: string };

const AT = "2026-01-01T00:00:00Z";
const NOW = new Date("2026-02-03T04:05:06.000Z");

const CONSUMABLE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000a11";
const WASHER_LOAN_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000a12";
const FILE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000a21";
const ATTACHMENT_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000a31";
const MISSING_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000aff";

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;
let cashierId: string;
let washerId: string;
let helperId: string;

const insertAttachment = async ({ id, recordType, recordId, createdBy, deletedAt }: TInsertAttachmentOptions) => {
  await seeded.db
    .insertInto("attachments")
    .values({ id, record_type: recordType, record_id: recordId, file_id: FILE_ID, created_by: createdBy, created_at: AT, deleted_at: deletedAt ?? null })
    .execute();
};

const insertOnConsumable = (createdBy: string) => insertAttachment({ id: ATTACHMENT_ID, recordType: "consumable", recordId: CONSUMABLE_ID, createdBy });

const remove = ({ actorId, id }: { actorId: string; id: string | null }) =>
  runHandler({ db: seeded.db, actorId, now: NOW, run: (ctx) => deleteAttachment(ctx, { id }) });

const readRow = () => seeded.db.selectFrom("attachments").selectAll().where("id", "=", ATTACHMENT_ID).executeTakeFirstOrThrow();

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
    await sql`insert into loans (id, created_at, employee_id, type, principal) values (${WASHER_LOAN_ID}, ${AT}, ${washerId}, 'advance', 100)`.execute(trx);
  });

  await insertFile({ db, id: FILE_ID, uploadedBy: ownerId });
  await resetRolePermissions({ db, roleId: BUILTIN_ROLE_IDS.washer, permissions: ["inventory.view"] });
});

afterAll(async () => {
  await seeded.db.destroy();
});

describe("deleteAttachment", () => {
  test("a manager removes any live attachment", async () => {
    await seeded.db.deleteFrom("attachments").execute();
    await insertOnConsumable(cashierId);

    const result = await remove({ actorId: ownerId, id: ATTACHMENT_ID });
    const row = await readRow();

    expect(result).toMatchObject({ id: ATTACHMENT_ID, canRemove: false });
    expect(row.deleted_at).toStrictEqual(NOW);
    expect(row.deleted_by).toBe(ownerId);
  });

  test("a creator with edit rights removes their own", async () => {
    await seeded.db.deleteFrom("attachments").execute();
    await insertOnConsumable(cashierId);

    const result = await remove({ actorId: cashierId, id: ATTACHMENT_ID });
    const row = await readRow();

    expect(result.id).toBe(ATTACHMENT_ID);
    expect(row.deleted_by).toBe(cashierId);
  });

  test("a creator without manage cannot remove another's: 403", async () => {
    await seeded.db.deleteFrom("attachments").execute();
    await insertOnConsumable(ownerId);

    const result = remove({ actorId: cashierId, id: ATTACHMENT_ID });

    await expect(result).rejects.toMatchObject({ statusCode: 403, body: { code: "auth.role_forbidden", message: "Your role can't do this." } });
  });

  test("a creator who lost all access gets 403, a non-creator without access gets 404", async () => {
    await seeded.db.deleteFrom("attachments").execute();
    await insertAttachment({ id: ATTACHMENT_ID, recordType: "loan", recordId: WASHER_LOAN_ID, createdBy: helperId });

    const creator = remove({ actorId: helperId, id: ATTACHMENT_ID });
    const stranger = remove({ actorId: cashierId, id: ATTACHMENT_ID });

    await expect(creator).rejects.toMatchObject({ statusCode: 403, body: { code: "auth.role_forbidden" } });
    await expect(stranger).rejects.toMatchObject({ statusCode: 404, body: { code: "not_found", message: "Not found." } });
  });

  test("view access is 403", async () => {
    await seeded.db.deleteFrom("attachments").execute();
    await insertOnConsumable(cashierId);

    const result = remove({ actorId: washerId, id: ATTACHMENT_ID });

    await expect(result).rejects.toMatchObject({ statusCode: 403, body: { code: "auth.role_forbidden" } });
  });

  test("an already removed attachment is 404", async () => {
    await seeded.db.deleteFrom("attachments").execute();
    await insertAttachment({ id: ATTACHMENT_ID, recordType: "consumable", recordId: CONSUMABLE_ID, createdBy: cashierId, deletedAt: AT });

    const result = remove({ actorId: ownerId, id: ATTACHMENT_ID });

    await expect(result).rejects.toMatchObject({ statusCode: 404, body: { code: "not_found" } });
  });

  test("an unknown id is 404", async () => {
    const result = remove({ actorId: ownerId, id: MISSING_ID });

    await expect(result).rejects.toMatchObject({ statusCode: 404, body: { code: "not_found" } });
  });

  test("id null is 404", async () => {
    const result = remove({ actorId: ownerId, id: null });

    await expect(result).rejects.toMatchObject({ statusCode: 404, body: { code: "not_found" } });
  });

  test("two concurrent deletes: the second waits and then answers 404", async () => {
    await seeded.db.deleteFrom("attachments").execute();
    await insertOnConsumable(cashierId);
    const { db } = seeded;
    const held = await holdTransaction(db);
    const ctx = await makeCtx({ trx: held, actorId: ownerId, workspace: "owner", now: NOW });
    await deleteAttachment(ctx, { id: ATTACHMENT_ID });

    const second = startTracked(() => remove({ actorId: ownerId, id: ATTACHMENT_ID }));
    const outcome = expect(second.result).rejects.toMatchObject({ statusCode: 404, body: { code: "not_found" } });
    const isWaiting = await waitForLockWait({ db, isSettled: second.isSettled, waiters: 1 });

    expect(isWaiting).toBe(true);
    expect(second.isSettled()).toBe(false);

    await held.commit().execute();
    await outcome;
  });
});
