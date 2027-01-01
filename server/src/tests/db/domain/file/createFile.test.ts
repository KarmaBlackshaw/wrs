import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createFile } from "../../../../domain/file/createFile.ts";
import { removeFile } from "../../../../domain/file/removeFile.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { insertFileObject } from "../../support/insertFileObject.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";
import { startTracked } from "../../support/startTracked.ts";
import { waitForLockWait } from "../../support/waitForLockWait.ts";

type TRegisterOptions = { id: string; originalName?: string; actorId?: string; extra?: { mime?: unknown; size?: unknown; uploadedBy?: unknown } };

const NOW = new Date("2026-02-03T04:05:06.000Z");

const MAX_BYTES = 10_485_760;

const toId = (slot: number) => `7a1e0c52-0b0d-4c1e-9d3a-5f${String(slot).padStart(10, "0")}`;

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;
let cashierId: string;
let riderId: string;
let slot = 500;

const nextId = () => {
  slot += 1;

  return toId(slot);
};

const register = ({ id, originalName = "photo.png", actorId = cashierId, extra = {} }: TRegisterOptions) =>
  runHandler({ db: seeded.db, actorId, now: NOW, run: (ctx) => createFile(ctx, { body: { id, originalName, ...extra } }) });

const readFileRow = (id: string) => seeded.db.selectFrom("files").selectAll().where("id", "=", id).executeTakeFirst();

const hasObject = async (id: string) => {
  const row = await seeded.db.selectFrom("file_objects").select("id").where("id", "=", id).executeTakeFirst();

  return row !== undefined;
};

const holdObjectRow = async (id: string) => {
  const held = await holdTransaction(seeded.db);
  await held.selectFrom("file_objects").select("id").where("id", "=", id).forUpdate().execute();

  return held;
};

beforeAll(async () => {
  seeded = await openSeededDb();
  ownerId = await readEmployeeId({ db: seeded.db, username: "owner" });
  cashierId = await readEmployeeId({ db: seeded.db, username: "cashier" });
  riderId = await readEmployeeId({ db: seeded.db, username: "rider1" });
});

afterAll(async () => {
  await seeded.db.destroy();
});

describe("createFile", () => {
  test("registers a file: the answer, the files row and the caller", async () => {
    const id = nextId();
    await insertFileObject({ db: seeded.db, id, uploadedBy: cashierId, mime: "application/pdf", size: 2048 });
    const cashier = await seeded.db.selectFrom("employees").select(["first_name", "last_name"]).where("id", "=", cashierId).executeTakeFirstOrThrow();

    const file = await register({ id, originalName: "plan.pdf" });
    const row = await readFileRow(id);

    expect(file).toStrictEqual({
      id,
      originalName: "plan.pdf",
      mime: "application/pdf",
      size: 2048,
      uploadedBy: cashierId,
      uploadedByName: `${cashier.first_name} ${cashier.last_name}`,
      createdAt: "2026-02-03T04:05:06.000Z",
    });

    expect(row).toMatchObject({ id, original_name: "plan.pdf", mime: "application/pdf", size: 2048, uploaded_by: cashierId });
  });

  test.each(["image/png", "image/jpeg", "image/webp", "image/heic", "application/pdf"])("the type %s is accepted", async (mime) => {
    const id = nextId();
    await insertFileObject({ db: seeded.db, id, uploadedBy: cashierId, mime });

    const file = await register({ id });

    expect(file.mime).toBe(mime);
  });

  test.each(["image/gif", ""])("the type %j is 422 file.type_not_allowed", async (mime) => {
    const id = nextId();
    await insertFileObject({ db: seeded.db, id, uploadedBy: cashierId, mime });

    const registering = register({ id });

    await expect(registering).rejects.toMatchObject({ statusCode: 422, body: { code: "file.type_not_allowed" } });
    expect(await readFileRow(id)).toBeUndefined();
  });

  test.each([0, MAX_BYTES])("size %d is accepted", async (size) => {
    const id = nextId();
    await insertFileObject({ db: seeded.db, id, uploadedBy: cashierId, size });

    const file = await register({ id });

    expect(file.size).toBe(size);
  });

  test("size 10485761 is 422 file.too_large", async () => {
    const id = nextId();
    await insertFileObject({ db: seeded.db, id, uploadedBy: cashierId, size: MAX_BYTES + 1 });

    const registering = register({ id });

    await expect(registering).rejects.toMatchObject({ statusCode: 422, body: { code: "file.too_large" } });
    expect(await readFileRow(id)).toBeUndefined();
  });

  test("type is checked before size", async () => {
    const id = nextId();
    await insertFileObject({ db: seeded.db, id, uploadedBy: cashierId, mime: "image/gif", size: MAX_BYTES + 1 });

    const registering = register({ id });

    await expect(registering).rejects.toMatchObject({ statusCode: 422, body: { code: "file.type_not_allowed" } });
  });

  test("an unknown id is 404 not_found", async () => {
    const registering = register({ id: nextId() });

    await expect(registering).rejects.toMatchObject({ statusCode: 404, body: { code: "not_found" } });
  });

  test("an id that is already registered rejects with 23505", async () => {
    const id = nextId();
    await insertFileObject({ db: seeded.db, id, uploadedBy: cashierId });
    await register({ id });

    const registering = register({ id });

    await expect(registering).rejects.toMatchObject({ code: "23505", constraint: "files_pkey" });
  });

  test("an uppercase id is answered in lowercase", async () => {
    const id = nextId();
    await insertFileObject({ db: seeded.db, id, uploadedBy: cashierId });

    const file = await register({ id: id.toUpperCase() });

    expect(file.id).toBe(id);
  });

  test.each([
    { title: "255 characters are kept", originalName: "a".repeat(255), expected: "a".repeat(255) },
    { title: "256 characters are cut to 255", originalName: "a".repeat(256), expected: "a".repeat(255) },
    { title: "256 emoji are cut to 255 emoji", originalName: "😀".repeat(256), expected: "😀".repeat(255) },
    { title: "an empty name is kept", originalName: "", expected: "" },
    { title: "a whitespace name is kept", originalName: "   ", expected: "   " },
    { title: "a padded name is not trimmed", originalName: "  a.png  ", expected: "  a.png  " },
  ])("the name: $title", async ({ originalName, expected }) => {
    const id = nextId();
    await insertFileObject({ db: seeded.db, id, uploadedBy: cashierId });

    const file = await register({ id, originalName });
    const row = await readFileRow(id);

    expect(file.originalName).toBe(expected);
    expect(row?.original_name).toBe(expected);
  });

  test("uploadedBy is the caller even when the object row names someone else", async () => {
    const id = nextId();
    await insertFileObject({ db: seeded.db, id, uploadedBy: ownerId });

    const file = await register({ id, actorId: cashierId });
    const row = await readFileRow(id);

    expect(file.uploadedBy).toBe(cashierId);
    expect(row?.uploaded_by).toBe(cashierId);
  });

  test("the extra body keys mime, size and uploadedBy are ignored", async () => {
    const id = nextId();
    await insertFileObject({ db: seeded.db, id, uploadedBy: cashierId, mime: "image/png", size: 7 });

    const file = await register({ id, extra: { mime: "image/gif", size: 99_999_999_999, uploadedBy: riderId } });

    expect(file).toMatchObject({ mime: "image/png", size: 7, uploadedBy: cashierId });
  });
});

describe("createFile against removeFile", () => {
  const remove = (id: string) => removeFile({ db: seeded.db, employeeId: ownerId, id });

  test("the delete queued first wins: create_file then answers 404 and no files row exists", async () => {
    const { db } = seeded;
    const id = nextId();
    await insertFileObject({ db, id, uploadedBy: cashierId });
    const held = await holdObjectRow(id);

    const removing = startTracked(() => remove(id));
    const isRemoveWaiting = await waitForLockWait({ db, isSettled: removing.isSettled, waiters: 1 });
    const creating = startTracked(() => register({ id }));
    const isCreateWaiting = await waitForLockWait({ db, isSettled: creating.isSettled, waiters: 2 });

    expect(isRemoveWaiting).toBe(true);
    expect(isCreateWaiting).toBe(true);

    await held.rollback().execute();

    await expect(removing.result).resolves.toBeUndefined();
    await expect(creating.result).rejects.toMatchObject({ statusCode: 404, body: { code: "not_found" } });

    expect(await hasObject(id)).toBe(false);
    expect(await readFileRow(id)).toBeUndefined();
  });

  test("the create queued first wins: the file stays registered and the delete does nothing", async () => {
    const { db } = seeded;
    const id = nextId();
    await insertFileObject({ db, id, uploadedBy: cashierId });
    const held = await holdObjectRow(id);

    const creating = startTracked(() => register({ id }));
    const isCreateWaiting = await waitForLockWait({ db, isSettled: creating.isSettled, waiters: 1 });
    const removing = startTracked(() => remove(id));
    const isRemoveWaiting = await waitForLockWait({ db, isSettled: removing.isSettled, waiters: 2 });

    expect(isCreateWaiting).toBe(true);
    expect(isRemoveWaiting).toBe(true);

    await held.rollback().execute();

    await expect(creating.result).resolves.toMatchObject({ id });
    await expect(removing.result).resolves.toBeUndefined();

    expect(await hasObject(id)).toBe(true);
    expect(await readFileRow(id)).toBeDefined();
  });

  test("a delete of a file registered a moment earlier changes nothing", async () => {
    const id = nextId();
    await insertFileObject({ db: seeded.db, id, uploadedBy: cashierId });
    await register({ id });

    await remove(id);

    expect(await hasObject(id)).toBe(true);
    expect(await readFileRow(id)).toBeDefined();
  });
});
