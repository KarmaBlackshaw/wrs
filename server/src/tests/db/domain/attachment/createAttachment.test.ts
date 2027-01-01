import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createAttachment } from "../../../../domain/attachment/createAttachment.ts";
import { makeCtx } from "../../../../lib/context/makeCtx.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { insertFile } from "../../support/insertFile.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";
import { startTracked } from "../../support/startTracked.ts";
import { waitForLockWait } from "../../support/waitForLockWait.ts";

type TAttachOptions = { actorId: string; recordType: "consumable" | "loan" | "supplier"; recordId: string; fileId: string };

const AT = "2026-01-01T00:00:00Z";
const NOW = new Date("2026-02-03T04:05:06.000Z");

const CONSUMABLE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000e01";
const OTHER_CONSUMABLE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000e02";
const WASHER_LOAN_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000e03";
const OWN_FILE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000f01";
const CASHIER_FILE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000f02";
const MISSING_FILE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000fff";

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;
let cashierId: string;
let washerId: string;
let helperId: string;

const attach = ({ actorId, recordType, recordId, fileId }: TAttachOptions) =>
  runHandler({ db: seeded.db, actorId, now: NOW, run: (ctx) => createAttachment(ctx, { body: { recordType, recordId, fileId } }) });

const attachOwn = (recordId: string) => attach({ actorId: ownerId, recordType: "consumable", recordId, fileId: OWN_FILE_ID });

const clearAttachments = async () => {
  await seeded.db.deleteFrom("attachments").execute();
};

const missingFile = {
  statusCode: 422,
  body: { code: "reference.not_found", message: "Referenced record not found.", details: { field: "fileId" } },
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
    await sql`insert into loans (id, created_at, employee_id, type, principal) values (${WASHER_LOAN_ID}, ${AT}, ${washerId}, 'advance', 100)`.execute(trx);
  });

  await insertFile({ db, id: OWN_FILE_ID, uploadedBy: ownerId, originalName: "plan.pdf", mime: "application/pdf", size: 2048 });
  await insertFile({ db, id: CASHIER_FILE_ID, uploadedBy: cashierId });
});

afterAll(async () => {
  await seeded.db.destroy();
});

describe("createAttachment", () => {
  test("attaches the caller's own file and returns canRemove true", async () => {
    await clearAttachments();

    const result = await attachOwn(CONSUMABLE_ID);
    const row = await seeded.db.selectFrom("attachments").selectAll().where("id", "=", result.id).executeTakeFirstOrThrow();

    expect(result).toMatchObject({
      recordType: "consumable",
      recordId: CONSUMABLE_ID,
      fileId: OWN_FILE_ID,
      originalName: "plan.pdf",
      mime: "application/pdf",
      size: 2048,
      createdBy: ownerId,
      createdAt: NOW.toISOString(),
      canRemove: true,
    });

    expect(row.created_by).toBe(ownerId);
    expect(row.deleted_at).toBeNull();
  });

  test("no access is 404", async () => {
    const result = attach({ actorId: helperId, recordType: "loan", recordId: WASHER_LOAN_ID, fileId: OWN_FILE_ID });

    await expect(result).rejects.toMatchObject({ statusCode: 404, body: { code: "not_found" } });
  });

  test("view access is 403", async () => {
    const result = attach({ actorId: washerId, recordType: "loan", recordId: WASHER_LOAN_ID, fileId: OWN_FILE_ID });

    await expect(result).rejects.toMatchObject({ statusCode: 403, body: { code: "auth.role_forbidden", message: "Your role can't do this." } });
  });

  test("a file of another employee is 422 reference.not_found on fileId", async () => {
    const result = attach({ actorId: ownerId, recordType: "consumable", recordId: CONSUMABLE_ID, fileId: CASHIER_FILE_ID });

    await expect(result).rejects.toMatchObject(missingFile);
  });

  test("a missing file is 422 reference.not_found on fileId", async () => {
    const result = attach({ actorId: ownerId, recordType: "consumable", recordId: CONSUMABLE_ID, fileId: MISSING_FILE_ID });

    await expect(result).rejects.toMatchObject(missingFile);
  });

  test("no access plus a bad file is 404", async () => {
    const result = attach({ actorId: helperId, recordType: "loan", recordId: WASHER_LOAN_ID, fileId: MISSING_FILE_ID });

    await expect(result).rejects.toMatchObject({ statusCode: 404 });
  });

  test("view plus a bad file is 403", async () => {
    const result = attach({ actorId: washerId, recordType: "loan", recordId: WASHER_LOAN_ID, fileId: MISSING_FILE_ID });

    await expect(result).rejects.toMatchObject({ statusCode: 403 });
  });

  test("a second attach of the same file and record rejects with Postgres code 23505", async () => {
    await clearAttachments();
    await attachOwn(CONSUMABLE_ID);

    const result = attachOwn(CONSUMABLE_ID);

    await expect(result).rejects.toMatchObject({ code: "23505", constraint: "attachments_record_file_unique" });
  });

  test("the same file on two records is fine", async () => {
    await clearAttachments();
    await attachOwn(CONSUMABLE_ID);

    const result = await attachOwn(OTHER_CONSUMABLE_ID);

    expect(result.recordId).toBe(OTHER_CONSUMABLE_ID);
  });

  test("the same pair again after removal is fine", async () => {
    await clearAttachments();
    const first = await attachOwn(CONSUMABLE_ID);
    await seeded.db.updateTable("attachments").set({ deleted_at: AT, deleted_by: ownerId }).where("id", "=", first.id).execute();

    const second = await attachOwn(CONSUMABLE_ID);

    expect(second.id).not.toBe(first.id);
  });

  test("a concurrent second attach waits for the first and then fails with 23505", async () => {
    await clearAttachments();
    const { db } = seeded;
    const held = await holdTransaction(db);
    const ctx = await makeCtx({ trx: held, actorId: ownerId, workspace: "owner" });
    await createAttachment(ctx, { body: { recordType: "consumable", recordId: CONSUMABLE_ID, fileId: OWN_FILE_ID } });

    const second = startTracked(() => attachOwn(CONSUMABLE_ID));
    const outcome = expect(second.result).rejects.toMatchObject({ code: "23505", constraint: "attachments_record_file_unique" });
    const isWaiting = await waitForLockWait({ db, isSettled: second.isSettled, waiters: 1 });

    expect(isWaiting).toBe(true);
    expect(second.isSettled()).toBe(false);

    await held.commit().execute();
    await outcome;
  });
});
