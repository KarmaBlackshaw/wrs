import { existsSync } from "node:fs";
import { chmod, mkdir, utimes, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Kysely } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, onTestFinished, test } from "vitest";
import { TEMP_DIR } from "../../../../constants/file.ts";
import type { TDatabase } from "../../../../db/createDb.ts";
import { checkFiles } from "../../../../domain/file/checkFiles.ts";
import { lockFile } from "../../../../domain/file/lockFile.ts";
import { toFilePath } from "../../../../domain/file/toFilePath.ts";
import { toFilesExitCode } from "../../../../domain/file/toFilesExitCode.ts";
import { uploadFile } from "../../../../domain/file/uploadFile.ts";
import { makeFilesDir } from "../../../unit/support/makeFilesDir.ts";
import { PNG_BYTES } from "../../../unit/support/sampleBytes.ts";
import { toSource } from "../../../unit/support/toSource.ts";
import { addCommitGate } from "../../support/addCommitGate.ts";
import { deleteFileRows } from "../../support/deleteFileRows.ts";
import { holdAdvisoryKey } from "../../support/holdAdvisoryKey.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { insertFile } from "../../support/insertFile.ts";
import { insertFileObject } from "../../support/insertFileObject.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { startTracked } from "../../support/startTracked.ts";
import { waitForLockWait } from "../../support/waitForLockWait.ts";
import { EMPTY_REPORT } from "../../../unit/support/emptyFilesReport.ts";

const NOW = new Date("2030-06-15T12:00:00.000Z");

const DAY = 86_400_000;

const COMMIT_GATE_KEY = 7301;

const LOCKED_REASON = "The file is locked by an upload. Run the command again.";

const toId = (slot: number, head = "7a") => `${head}1e0c52-0b0d-4c1e-9d3a-5f${String(slot).padStart(10, "0")}`;

const readFileObjects = (db: Kysely<TDatabase>) => db.selectFrom("file_objects").selectAll().execute();

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;
let seededObjects: Awaited<ReturnType<typeof readFileObjects>>;
let filesDir: string;

beforeAll(async () => {
  seeded = await openSeededDb();
  ownerId = await readEmployeeId({ db: seeded.db, username: "owner" });
  seededObjects = await readFileObjects(seeded.db);
});

afterAll(async () => {
  await seeded.db.destroy();
});

beforeEach(async () => {
  filesDir = await makeFilesDir();
  await deleteFileRows(seeded.db);
  await seeded.db.deleteFrom("file_objects").execute();
});

type TCheckOptions = { shouldRemove?: boolean };

const check = ({ shouldRemove = false }: TCheckOptions = {}) => checkFiles({ db: seeded.db, filesDir, shouldRemove, now: NOW });

type TPutFileOptions = { filesDir: string; id: string; ageMs: number; size?: number };

const putFile = async ({ filesDir: dir, id, ageMs, size = 1 }: TPutFileOptions) => {
  const path = toFilePath(dir, id);
  const mtime = new Date(NOW.getTime() - ageMs);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, Buffer.alloc(size));
  await utimes(path, mtime, mtime);

  return path;
};

const putRegisteredFile = async ({ id, size }: { id: string; size: number }) => {
  await insertFileObject({ db: seeded.db, id, size });
  await insertFile({ db: seeded.db, id, uploadedBy: ownerId, size });
};

const putKeptUpload = async () => {
  const id = toId(900, "ee");
  await putRegisteredFile({ id, size: 1 });
  await putFile({ filesDir, id, ageMs: 3 * DAY });
};

describe("checkFiles", () => {
  test("lists the four seeded PDFs as rows without a file", async () => {
    await seeded.db.insertInto("file_objects").values(seededObjects).execute();

    const report = await check();
    const rows = await seeded.db.selectFrom("file_objects").select("id").execute();

    expect(rows).toHaveLength(4);
    expect(report.rowsWithoutFile).toHaveLength(rows.length);
    expect(report.rowsWithoutFile).toEqual(rows.map(({ id }) => id).toSorted());
    expect(toFilesExitCode(report)).toBe(1);
  });

  test("reports nothing for a folder that matches the rows", async () => {
    const id = toId(1);
    await putRegisteredFile({ id, size: 5 });
    await putFile({ filesDir, id, size: 5, ageMs: 3 * DAY });

    const report = await check({ shouldRemove: true });

    expect(report).toEqual(EMPTY_REPORT);
    expect(toFilesExitCode(report)).toBe(0);
  });

  test("lists a row without a file", async () => {
    const id = toId(1);
    await insertFileObject({ db: seeded.db, id });

    const report = await check();

    expect(report).toEqual({ ...EMPTY_REPORT, rowsWithoutFile: [id], unregisteredCount: 1 });
    expect(toFilesExitCode(report)).toBe(1);
  });

  test("lists a wrong size", async () => {
    const id = toId(1);
    await putRegisteredFile({ id, size: 10 });
    await putFile({ filesDir, id, size: 11, ageMs: DAY });

    const report = await check();

    expect(report).toEqual({ ...EMPTY_REPORT, wrongSizes: [{ id, expected: 10, actual: 11 }] });
    expect(toFilesExitCode(report)).toBe(1);
  });

  test("lists an old file without a row and keeps it without shouldRemove", async () => {
    const id = toId(1);
    const path = await putFile({ filesDir, id, ageMs: DAY });

    const report = await check();

    expect(report).toEqual({ ...EMPTY_REPORT, filesWithoutRow: [id] });
    expect(existsSync(path)).toBe(true);
    expect(toFilesExitCode(report)).toBe(1);
  });

  test("a file exactly 24 hours old is removed", async () => {
    await putKeptUpload();
    const id = toId(1);
    const path = await putFile({ filesDir, id, ageMs: DAY });

    const report = await check({ shouldRemove: true });

    expect(report).toEqual({ ...EMPTY_REPORT, removed: [id] });
    expect(existsSync(path)).toBe(false);
    expect(toFilesExitCode(report)).toBe(0);
  });

  test("a file 1 ms younger than 24 hours is left and listed as recent", async () => {
    await putKeptUpload();
    const id = toId(1);
    const path = await putFile({ filesDir, id, ageMs: DAY - 1 });

    const report = await check({ shouldRemove: true });

    expect(report).toEqual({ ...EMPTY_REPORT, recentFilesWithoutRow: [id] });
    expect(existsSync(path)).toBe(true);
    expect(toFilesExitCode(report)).toBe(0);
  });

  test("a file with a time after now counts as recent", async () => {
    await putKeptUpload();
    const id = toId(1);
    const path = await putFile({ filesDir, id, ageMs: -DAY });

    const report = await check({ shouldRemove: true });

    expect(report).toEqual({ ...EMPTY_REPORT, recentFilesWithoutRow: [id] });
    expect(existsSync(path)).toBe(true);
  });

  test("a file stored just now is left alone even without the lock", async () => {
    await putKeptUpload();
    const id = toId(1);
    const path = await putFile({ filesDir, id, ageMs: 1000 });

    const report = await check({ shouldRemove: true });

    expect(report).toEqual({ ...EMPTY_REPORT, recentFilesWithoutRow: [id] });
    expect(existsSync(path)).toBe(true);
  });

  test("lists a file record without an upload row and never removes its file", async () => {
    await putKeptUpload();
    const id = toId(1);
    await putRegisteredFile({ id, size: 1 });
    await seeded.db.deleteFrom("file_objects").where("id", "=", id).execute();
    const path = await putFile({ filesDir, id, ageMs: 3 * DAY });

    const report = await check({ shouldRemove: true });

    expect(report).toEqual({ ...EMPTY_REPORT, filesRowsWithoutUpload: [id] });
    expect(existsSync(path)).toBe(true);
    expect(toFilesExitCode(report)).toBe(1);
  });

  test("lists a file record without an upload row when its file is missing too", async () => {
    const id = toId(1);
    await putRegisteredFile({ id, size: 1 });
    await seeded.db.deleteFrom("file_objects").where("id", "=", id).execute();

    const report = await check();

    expect(report).toEqual({ ...EMPTY_REPORT, filesRowsWithoutUpload: [id] });
    expect(toFilesExitCode(report)).toBe(1);
  });

  test("refuses to remove anything when the database lists no uploads and the folder holds files", async () => {
    const ids = [toId(1, "3b"), toId(2, "c4")];
    const paths = await Promise.all(ids.map((id) => putFile({ filesDir, id, ageMs: 3 * DAY })));

    const report = await check({ shouldRemove: true });

    expect(report).toEqual({ ...EMPTY_REPORT, filesWithoutRow: ids, isRemoveRefused: true });
    expect(paths.map((path) => existsSync(path))).toEqual([true, true]);
    expect(toFilesExitCode(report)).toBe(1);
  });

  test("refuses to remove anything when the uploads in the database are none of the files in the folder", async () => {
    await seeded.db.insertInto("file_objects").values(seededObjects).execute();
    const id = toId(1, "3b");
    const path = await putFile({ filesDir, id, ageMs: 3 * DAY });

    const report = await check({ shouldRemove: true });

    expect(report.isRemoveRefused).toBe(true);
    expect(report.removed).toEqual([]);
    expect(existsSync(path)).toBe(true);
    expect(toFilesExitCode(report)).toBe(1);
  });

  test.skipIf(process.platform === "win32" || process.getuid?.() === 0)("reports an id folder it cannot list and checks the other folders", async () => {
    await putKeptUpload();
    const free = toId(2, "c4");
    const locked = join(filesDir, "3b");
    await putFile({ filesDir, id: free, ageMs: 2 * DAY });
    await mkdir(locked);
    await chmod(locked, 0o000);
    onTestFinished(() => chmod(locked, 0o700));

    const report = await check({ shouldRemove: true });

    expect(report).toEqual({ ...EMPTY_REPORT, failed: [{ id: "3b", reason: expect.stringContaining("EACCES") }], removed: [free] });
    expect(toFilesExitCode(report)).toBe(1);
  });

  test("never removes a file that has a file_objects row", async () => {
    const id = toId(1);
    await insertFileObject({ db: seeded.db, id, size: 1 });
    const path = await putFile({ filesDir, id, ageMs: 3 * DAY });

    const report = await check({ shouldRemove: true });

    expect(report).toEqual({ ...EMPTY_REPORT, unregisteredCount: 1 });
    expect(existsSync(path)).toBe(true);
    expect(toFilesExitCode(report)).toBe(0);
  });

  test("lists unknown names and never removes them", async () => {
    const wrongPrefix = toId(2, "c4");

    const paths = [
      join(filesDir, "7a", "notes.txt"),
      join(filesDir, "readme.txt"),
      join(filesDir, "7a", wrongPrefix),
      join(filesDir, "7a", "nested", "inside.txt"),
    ];

    await mkdir(join(filesDir, "7a", "nested"), { recursive: true });

    for (const path of paths) {
      await writeFile(path, "x");
      await utimes(path, new Date(NOW.getTime() - 5 * DAY), new Date(NOW.getTime() - 5 * DAY));
    }

    const report = await check({ shouldRemove: true });

    expect(report).toEqual({ ...EMPTY_REPORT, unknownNames: [`7a/${wrongPrefix}`, "7a/nested", "7a/notes.txt", "readme.txt"] });
    expect(toFilesExitCode(report)).toBe(0);

    for (const path of paths) {
      expect(existsSync(path)).toBe(true);
    }
  });

  test("never touches tmp", async () => {
    const partPath = join(filesDir, TEMP_DIR, `${toId(1)}.part`);
    const strayPath = join(filesDir, TEMP_DIR, "stray.txt");
    await writeFile(partPath, "x");
    await writeFile(strayPath, "x");
    await utimes(partPath, new Date(NOW.getTime() - 5 * DAY), new Date(NOW.getTime() - 5 * DAY));

    const report = await check({ shouldRemove: true });

    expect(report).toEqual(EMPTY_REPORT);
    expect(existsSync(partPath)).toBe(true);
    expect(existsSync(strayPath)).toBe(true);
  });

  test("counts uploads without a files row", async () => {
    const attached = toId(1);
    const loose = toId(2);
    await putRegisteredFile({ id: attached, size: 1 });
    await insertFileObject({ db: seeded.db, id: loose, size: 1 });
    await putFile({ filesDir, id: attached, ageMs: DAY });
    await putFile({ filesDir, id: loose, ageMs: DAY });

    const report = await check();

    expect(report).toEqual({ ...EMPTY_REPORT, unregisteredCount: 1 });
    expect(toFilesExitCode(report)).toBe(0);
  });

  test("the lists are sorted and stable", async () => {
    const files = [toId(3, "c4"), toId(1, "3b"), toId(2, "7a")];
    const rows = [toId(6, "e0"), toId(4, "1f"), toId(5, "9c")];

    for (const id of files) {
      await putFile({ filesDir, id, ageMs: DAY });
    }

    for (const id of rows) {
      await insertFileObject({ db: seeded.db, id });
    }

    const first = await check();
    const second = await check();

    expect(first.filesWithoutRow).toEqual(files.toSorted());
    expect(first.rowsWithoutFile).toEqual(rows.toSorted());
    expect(second).toEqual(first);
  });

  test.skipIf(process.platform === "win32" || process.getuid?.() === 0)("a failure to remove goes into failed and the run goes on", async () => {
    await putKeptUpload();
    const first = toId(1, "3b");
    const second = toId(2, "c4");
    const firstPath = await putFile({ filesDir, id: first, ageMs: 2 * DAY });
    const secondPath = await putFile({ filesDir, id: second, ageMs: 2 * DAY });
    const firstFolder = dirname(firstPath);

    await chmod(firstFolder, 0o500);
    onTestFinished(() => chmod(firstFolder, 0o700));

    const report = await check({ shouldRemove: true });

    expect(report.failed).toHaveLength(1);
    expect(report.failed[0]?.id).toBe(first);
    expect(report.failed[0]?.reason).not.toBe("");
    expect(report.filesWithoutRow).toEqual([first]);
    expect(report.removed).toEqual([second]);
    expect(existsSync(firstPath)).toBe(true);
    expect(existsSync(secondPath)).toBe(false);
    expect(toFilesExitCode(report)).toBe(1);
  });

  test.skipIf(process.platform === "win32")("a file that cannot be read goes into failed, is not listed as missing and the run goes on", async () => {
    await putKeptUpload();
    const unreadable = toId(1, "3b");
    const free = toId(2, "c4");
    await insertFileObject({ db: seeded.db, id: unreadable, size: 1 });
    await writeFile(join(filesDir, "3b"), "a file where the id folder should be");
    const freePath = await putFile({ filesDir, id: free, ageMs: 2 * DAY });

    const report = await check({ shouldRemove: true });

    expect(report.failed).toEqual([{ id: unreadable, reason: expect.stringContaining("ENOTDIR") }]);
    expect(report.rowsWithoutFile).toEqual([]);
    expect(report.removed).toEqual([free]);
    expect(existsSync(freePath)).toBe(false);
    expect(toFilesExitCode(report)).toBe(1);
  });

  test("a lock that is not free after 5 seconds goes into failed and the run goes on", async () => {
    await putKeptUpload();
    const locked = toId(1, "3b");
    const free = toId(2, "c4");
    const lockedPath = await putFile({ filesDir, id: locked, ageMs: 2 * DAY });
    const freePath = await putFile({ filesDir, id: free, ageMs: 2 * DAY });
    const held = await holdTransaction(seeded.db);
    await lockFile(held, locked);

    const report = await check({ shouldRemove: true });

    expect(report.failed).toEqual([{ id: locked, reason: LOCKED_REASON }]);
    expect(report.removed).toEqual([free]);
    expect(existsSync(lockedPath)).toBe(true);
    expect(existsSync(freePath)).toBe(false);
  });

  test("an upload between move and commit is not removed", async () => {
    await putKeptUpload();
    const { db } = seeded;
    const id = toId(1);
    const target = toFilePath(filesDir, id);
    const oldDate = new Date(NOW.getTime() - 2 * DAY);
    await addCommitGate({ db, key: COMMIT_GATE_KEY });
    const gate = await holdAdvisoryKey({ db, key: COMMIT_GATE_KEY });

    const upload = startTracked(() => uploadFile({ db, filesDir, employeeId: ownerId, id, source: toSource(PNG_BYTES) }));
    const isUploadWaiting = await waitForLockWait({ db, isSettled: upload.isSettled });

    expect(isUploadWaiting).toBe(true);
    expect(existsSync(target)).toBe(true);

    await utimes(target, oldDate, oldDate);

    const removal = startTracked(() => checkFiles({ db, filesDir, shouldRemove: true, now: NOW }));
    const isRemovalWaiting = await waitForLockWait({ db, isSettled: removal.isSettled, waiters: 2 });

    expect(isRemovalWaiting).toBe(true);

    await gate.commit().execute();
    await upload.result;
    const report = await removal.result;
    const row = await db.selectFrom("file_objects").select("id").where("id", "=", id).executeTakeFirst();

    expect(existsSync(target)).toBe(true);
    expect(row).toEqual({ id });
    expect(report.removed).toEqual([]);
    expect(report.filesWithoutRow).toEqual([]);
    expect(report.recentFilesWithoutRow).toEqual([]);
  });
});
