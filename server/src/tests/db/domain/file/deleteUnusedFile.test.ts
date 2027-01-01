import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { deleteUnusedFile } from "../../../../domain/file/deleteUnusedFile.ts";
import { toFilePath } from "../../../../domain/file/toFilePath.ts";
import { PNG_BYTES } from "../../../unit/support/sampleBytes.ts";
import { insertFile } from "../../support/insertFile.ts";
import { insertFileObject } from "../../support/insertFileObject.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { insertReceipt } from "../../support/insertReceipt.ts";
import { insertReceiptTag } from "../../support/insertReceiptTag.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { readStoredReceipt } from "../../support/readStoredReceipt.ts";
import { runHandler } from "../../support/runHandler.ts";
import { writeStoredFile } from "../../support/writeStoredFile.ts";

const toId = (slot: number) => `7a1e0c52-0b0d-4c1e-9d3a-5f${String(slot).padStart(10, "0")}`;

const TAG_ID = toId(171);

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let ownerId: string;
let ownerCookies: Record<string, string>;
let slot = 2000;

const nextId = () => {
  slot += 1;

  return toId(slot);
};

const addPhoto = async () => {
  const { db, filesDir } = seeded;
  const id = nextId();
  await insertFileObject({ db, id, uploadedBy: ownerId, size: PNG_BYTES.length });
  await insertFile({ db, id, uploadedBy: ownerId, size: PNG_BYTES.length });
  await writeStoredFile({ filesDir, id, bytes: PNG_BYTES });

  return id;
};

const attachElsewhere = async (fileId: string) => {
  await seeded.db
    .insertInto("attachments")
    .values({ created_at: "2026-01-01T00:00:00Z", record_type: "supplier", record_id: nextId(), file_id: fileId, created_by: ownerId })
    .execute();
};

const readRows = async (id: string) => {
  const { db } = seeded;
  const files = await db.selectFrom("files").select("id").where("id", "=", id).execute();
  const objects = await db.selectFrom("file_objects").select("id").where("id", "=", id).execute();

  return { files: files.length, objects: objects.length };
};

const runDelete = (id: string) => runHandler({ db: seeded.db, actorId: ownerId, run: ({ trx }) => deleteUnusedFile(trx, id) });

const deleteWithReceipt = async (photoId: string) => {
  const { app, db } = seeded;
  const receiptId = nextId();
  await insertReceipt({ db, id: receiptId, fileId: photoId, createdBy: ownerId, tagIds: [TAG_ID] });
  const response = await postRpc({ app, cookies: ownerCookies, fn: "delete_receipt", payload: { id: receiptId } });
  const receipts = await db.selectFrom("receipts").select("id").where("id", "=", receiptId).execute();
  const links = await db.selectFrom("receipt_tag_links").select("tag_id").where("receipt_id", "=", receiptId).execute();

  return { statusCode: response.statusCode, body: response.json(), receipts, links };
};

const removeStoredFile = (id: string) => seeded.app.inject({ method: "DELETE", url: `/api/files/${id}`, cookies: ownerCookies });

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;
  ownerId = await readEmployeeId({ db, username: "owner" });
  await insertReceiptTag({ db, id: TAG_ID, name: "Delete tag" });
  ownerCookies = await logInCookies({ app, username: "owner" });
});

beforeEach(async () => {
  await seeded.db.deleteFrom("receipts").execute();
});

afterAll(async () => {
  await seeded.close();
});

describe("deleteUnusedFile", () => {
  test("delete_receipt still commits when the photo is used elsewhere, and keeps the file row", async () => {
    const photoId = await addPhoto();
    await attachElsewhere(photoId);

    const { statusCode, body, receipts, links } = await deleteWithReceipt(photoId);

    const rows = await readRows(photoId);

    expect(statusCode).toBe(200);
    expect(body).toEqual({ fileId: null });
    expect(receipts).toEqual([]);
    expect(links).toEqual([]);
    expect(rows).toEqual({ files: 1, objects: 1 });
  });

  test("delete_receipt answers 503 and keeps the receipt when another transaction holds the photo past the lock timeout", async () => {
    const { app, db } = seeded;
    const photoId = await addPhoto();
    const receiptId = nextId();
    await insertReceipt({ db, id: receiptId, fileId: photoId, createdBy: ownerId, tagIds: [TAG_ID] });
    const held = await holdTransaction(db);
    await held.selectFrom("files").select("id").where("id", "=", photoId).forUpdate().execute();

    const response = await postRpc({ app, cookies: ownerCookies, fn: "delete_receipt", payload: { id: receiptId } });

    const stored = await readStoredReceipt({ db, id: receiptId });
    const rows = await readRows(photoId);

    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ code: "internal", message: "The server is busy. Try again." });
    expect(stored).toMatchObject({ fileId: photoId, tagIds: [TAG_ID] });
    expect(rows).toEqual({ files: 1, objects: 1 });
  });

  test("returns false for a used file and leaves the transaction usable", async () => {
    const photoId = await addPhoto();
    await attachElsewhere(photoId);
    const writtenId = nextId();

    const isRemoved = await runHandler({
      db: seeded.db,
      actorId: ownerId,
      run: async ({ trx }) => {
        const result = await deleteUnusedFile(trx, photoId);
        await insertReceiptTag({ db: trx, id: writtenId, name: "Written after the refusal" });

        return result;
      },
    });

    const rows = await readRows(photoId);
    const written = await seeded.db.selectFrom("receipt_tags").select("id").where("id", "=", writtenId).execute();

    expect(isRemoved).toBe(false);
    expect(rows).toEqual({ files: 1, objects: 1 });
    expect(written).toEqual([{ id: writtenId }]);
  });

  test("deletes the row of an unused file and returns true", async () => {
    const photoId = await addPhoto();

    const isRemoved = await runDelete(photoId);

    const rows = await readRows(photoId);

    expect(isRemoved).toBe(true);
    expect(rows).toEqual({ files: 0, objects: 1 });
  });

  test("throws a database error that is not about a use of the file", async () => {
    const deleting = runDelete("not-a-uuid");

    await expect(deleting).rejects.toMatchObject({ code: "22P02" });
  });
});

describe("the file of a deleted receipt", () => {
  test("loses its file_objects row through DELETE /api/files, and the bytes are left for files:check", async () => {
    const photoId = await addPhoto();

    const deleted = await deleteWithReceipt(photoId);
    const response = await removeStoredFile(photoId);

    const rows = await readRows(photoId);
    const stored = await readFile(toFilePath(seeded.filesDir, photoId));

    expect(deleted.body).toEqual({ fileId: photoId });
    expect(response.statusCode).toBe(204);
    expect(rows).toEqual({ files: 0, objects: 0 });
    expect(stored.equals(PNG_BYTES)).toBe(true);
  });

  test("keeps both rows and the bytes while the photo is still used", async () => {
    const photoId = await addPhoto();
    await attachElsewhere(photoId);

    const deleted = await deleteWithReceipt(photoId);
    const response = await removeStoredFile(photoId);

    const rows = await readRows(photoId);
    const stored = await readFile(toFilePath(seeded.filesDir, photoId));

    expect(deleted.body).toEqual({ fileId: null });
    expect(response.statusCode).toBe(204);
    expect(rows).toEqual({ files: 1, objects: 1 });
    expect(stored.equals(PNG_BYTES)).toBe(true);
  });
});
