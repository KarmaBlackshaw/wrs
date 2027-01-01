import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { MAX_FILE_BYTES } from "@wrs/contract/rules/fileLimits";
import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, onTestFinished, test } from "vitest";
import { TEMP_DIR } from "../../../../constants/file.ts";
import { lockFile } from "../../../../domain/file/lockFile.ts";
import { uploadFile } from "../../../../domain/file/uploadFile.ts";
import { DomainError } from "../../../../lib/errors/domainError.ts";
import { listTree } from "../../../unit/support/listTree.ts";
import { makeFilesDir } from "../../../unit/support/makeFilesDir.ts";
import { HEIC_BYTES, JPEG_BYTES, PDF_BYTES, PNG_BYTES, WEBP_BYTES } from "../../../unit/support/sampleBytes.ts";
import { toSource } from "../../../unit/support/toSource.ts";
import { addCommitFailureOnce } from "../../support/addCommitFailureOnce.ts";
import { addCommitGate } from "../../support/addCommitGate.ts";
import { addInsertGate } from "../../support/addInsertGate.ts";
import { holdAdvisoryKey } from "../../support/holdAdvisoryKey.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { readFileLockPid } from "../../support/readFileLockPid.ts";
import { setActive } from "../../support/setActive.ts";
import { startTracked } from "../../support/startTracked.ts";
import { waitForLockWait } from "../../support/waitForLockWait.ts";

const ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000b01";

const OTHER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000b02";

const COMMIT_GATE_KEY = 7001;

const INSERT_GATE_KEY = 7002;

const CHUNK_BYTES = 1024 * 1024;

const HEIC_PHOTO_BYTES = await readFile(new URL("../../../fixtures/files/phone-photo.heic", import.meta.url));

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;
let cashierId: string;
let filesDir: string;

beforeAll(async () => {
  seeded = await openSeededDb();
  ownerId = await readEmployeeId({ db: seeded.db, username: "owner" });
  cashierId = await readEmployeeId({ db: seeded.db, username: "cashier" });
});

afterAll(async () => {
  await seeded.db.destroy();
});

beforeEach(async () => {
  await seeded.db.deleteFrom("file_objects").execute();
  filesDir = await makeFilesDir();
});

type TUploadOptions = { source: AsyncIterable<Uint8Array>; id?: string; employeeId?: string; declaredSize?: number };

const upload = ({ source, id = ID, employeeId = ownerId, declaredSize }: TUploadOptions) =>
  uploadFile({ db: seeded.db, filesDir, employeeId, id, declaredSize, source });

const toTargetPath = (id = ID) => join(filesDir, id.slice(0, 2), id);

const toPngBytes = (length: number) => {
  const bytes = new Uint8Array(length);
  bytes.set(PNG_BYTES);

  return bytes;
};

async function* toChunkedSource(bytes: Uint8Array) {
  for (let offset = 0; offset < bytes.length; offset += CHUNK_BYTES) {
    yield bytes.subarray(offset, offset + CHUNK_BYTES);
  }
}

const unreadableSource = {
  [Symbol.asyncIterator]: () => {
    throw new Error("read");
  },
};

const isLostConnection = (error: unknown) => {
  if (!(error instanceof Error) || error instanceof DomainError) {
    return false;
  }

  const hasTerminationCode = "code" in error && error.code === "57P01";

  return hasTerminationCode || /Connection terminated/.test(error.message);
};

const readRows = () => seeded.db.selectFrom("file_objects").selectAll().execute();

const readTarget = async (id = ID) => {
  const content = await readFile(toTargetPath(id));

  return [...content];
};

const expectEmptyTmp = async () => {
  const leftovers = await listTree(join(filesDir, TEMP_DIR));

  expect(leftovers).toEqual([]);
};

const expectNothingStored = async () => {
  const rows = await readRows();
  const entries = await readdir(filesDir);

  expect(rows).toEqual([]);
  expect(entries).toEqual([TEMP_DIR]);
  await expectEmptyTmp();
};

describe("uploadFile stores", () => {
  test("stores a PNG", async () => {
    await upload({ source: toSource(PNG_BYTES) });

    const rows = await readRows();

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: ID, mime: "image/png", size: PNG_BYTES.length, uploaded_by: ownerId });
    expect(await readTarget()).toEqual([...PNG_BYTES]);
    await expectEmptyTmp();
  });

  test.each([
    { name: "PNG", bytes: PNG_BYTES, mime: "image/png" },
    { name: "JPEG", bytes: JPEG_BYTES, mime: "image/jpeg" },
    { name: "WebP", bytes: WEBP_BYTES, mime: "image/webp" },
    { name: "PDF", bytes: PDF_BYTES, mime: "application/pdf" },
    { name: "HEIC sample", bytes: HEIC_BYTES, mime: "image/heic" },
    { name: "phone-photo.heic", bytes: HEIC_PHOTO_BYTES, mime: "image/heic" },
  ])("$name is stored as $mime", async ({ bytes, mime }) => {
    await upload({ source: toSource(bytes) });

    const rows = await readRows();

    expect(rows).toMatchObject([{ id: ID, mime, size: bytes.length }]);
    expect(await readTarget()).toEqual([...bytes]);
    await expectEmptyTmp();
  });

  test("a size of exactly MAX_FILE_BYTES is stored", async () => {
    const bytes = toPngBytes(MAX_FILE_BYTES);

    await upload({ source: toChunkedSource(bytes) });

    const rows = await readRows();
    const { size } = await stat(toTargetPath());

    expect(rows).toMatchObject([{ id: ID, size: MAX_FILE_BYTES }]);
    expect(size).toBe(MAX_FILE_BYTES);
    await expectEmptyTmp();
  });

  test("a 10485761-byte chunked upload is refused with fileTooLarge: no row, no id folder, tmp empty", async () => {
    const bytes = toPngBytes(MAX_FILE_BYTES + 1);

    await expect(upload({ source: toChunkedSource(bytes) })).rejects.toMatchObject({ body: { code: "file.too_large" } });

    await expectNothingStored();
  });

  test("declaredSize above the limit is refused before the source is read", async () => {
    await expect(upload({ source: unreadableSource, declaredSize: MAX_FILE_BYTES + 1 })).rejects.toMatchObject({ body: { code: "file.too_large" } });

    await expectNothingStored();
  });

  test("content of no type is refused", async () => {
    const html = new TextEncoder().encode("<html><body>not an image</body></html>");

    await expect(upload({ source: toSource(html) })).rejects.toMatchObject({ body: { code: "file.type_not_allowed" } });

    await expectNothingStored();
  });

  test("an empty body is refused with fileTypeNotAllowed", async () => {
    await expect(upload({ source: toSource() })).rejects.toMatchObject({ body: { code: "file.type_not_allowed" } });

    await expectNothingStored();
  });

  test("an employee turned inactive while the body arrives is refused with sessionExpired and nothing is stored", async () => {
    onTestFinished(async () => {
      await setActive({ db: seeded.db, employeeId: cashierId, isActive: true });
    });

    async function* source() {
      yield PNG_BYTES;
      await setActive({ db: seeded.db, employeeId: cashierId, isActive: false });
    }

    await expect(upload({ source: source(), employeeId: cashierId })).rejects.toMatchObject({ statusCode: 401, body: { code: "unauthorized" } });

    await expectNothingStored();
  });

  test("the row's created_at is the database time of the upload", async () => {
    const readNow = async () => {
      const { rows } = await sql<{ at: string }>`select now()::timestamptz(3)::text as at`.execute(seeded.db);

      return rows[0]?.at;
    };

    const before = await readNow();
    await upload({ source: toSource(PNG_BYTES) });
    const after = await readNow();

    const { rows } = await sql<{ isBetween: boolean }>`
      select created_at between ${before}::timestamptz and ${after}::timestamptz as "isBetween" from file_objects where id = ${ID}
    `.execute(seeded.db);

    expect(rows).toEqual([{ isBetween: true }]);
  });

  test("an inactive employee is refused with sessionExpired and the source is not read", async () => {
    await setActive({ db: seeded.db, employeeId: cashierId, isActive: false });

    onTestFinished(async () => {
      await setActive({ db: seeded.db, employeeId: cashierId, isActive: true });
    });

    await expect(upload({ source: unreadableSource, employeeId: cashierId })).rejects.toMatchObject({ body: { code: "unauthorized" } });

    await expectNothingStored();
  });
});

describe("uploadFile with a registered id", () => {
  test("a second upload of a registered id rejects with Postgres code 23505 (file_objects_pkey) and keeps the first file and row", async () => {
    await upload({ source: toSource(PNG_BYTES) });

    await expect(upload({ source: toSource(PDF_BYTES) })).rejects.toMatchObject({ code: "23505", constraint: "file_objects_pkey" });

    const rows = await readRows();

    expect(rows).toMatchObject([{ id: ID, mime: "image/png", size: PNG_BYTES.length }]);
    expect(await readTarget()).toEqual([...PNG_BYTES]);
    await expectEmptyTmp();
  });
});

describe("uploadFile crash points", () => {
  test("a source that throws midway", async () => {
    const failure = new Error("connection dropped");

    async function* source() {
      yield PNG_BYTES;
      throw failure;
    }

    await expect(upload({ source: source() })).rejects.toBe(failure);

    await expectNothingStored();
  });

  test("a complete file without a row is replaced by the next upload of the id", async () => {
    await mkdir(join(filesDir, ID.slice(0, 2)));
    await writeFile(toTargetPath(), "left behind");

    await upload({ source: toSource(PNG_BYTES) });

    const rows = await readRows();

    expect(rows).toMatchObject([{ id: ID, mime: "image/png" }]);
    expect(await readTarget()).toEqual([...PNG_BYTES]);
    await expectEmptyTmp();
  });

  test("a regular file where the id folder should be", async () => {
    const folderPath = join(filesDir, ID.slice(0, 2));
    await writeFile(folderPath, "planted");

    await expect(upload({ source: toSource(PNG_BYTES) })).rejects.toMatchObject({ code: "EEXIST" });

    const rows = await readRows();
    const planted = await readFile(folderPath, "utf8");

    expect(rows).toEqual([]);
    expect(planted).toBe("planted");
    await expectEmptyTmp();
  });

  test("a folder at the target path", async () => {
    await mkdir(toTargetPath(), { recursive: true });

    await expect(upload({ source: toSource(PNG_BYTES) })).rejects.toMatchObject({ code: "ERR_FS_EISDIR" });

    const rows = await readRows();
    const planted = await stat(toTargetPath());

    expect(rows).toEqual([]);
    expect(planted.isDirectory()).toBe(true);
    await expectEmptyTmp();
  });

  test("the .part vanishes before the rename", async () => {
    const { db } = seeded;
    await addInsertGate({ db, key: INSERT_GATE_KEY });
    const held = await holdAdvisoryKey({ db, key: INSERT_GATE_KEY });
    const pending = startTracked(() => upload({ source: toSource(PNG_BYTES) }));

    const vanished = expect(pending.result).rejects.toMatchObject({ code: "ENOENT" });

    try {
      const isWaiting = await waitForLockWait({ db, isSettled: pending.isSettled });
      const [partName] = await listTree(join(filesDir, TEMP_DIR));

      expect(isWaiting).toBe(true);
      expect(partName).toBeDefined();
      await rm(join(filesDir, TEMP_DIR, partName ?? ""));
    } finally {
      await held.commit().execute();
    }

    await vanished;

    const rows = await readRows();
    const files = await listTree(filesDir);

    expect(rows).toEqual([]);
    expect(files).toEqual([]);
  });

  test("a commit that fails after the move", async () => {
    await addCommitFailureOnce(seeded.db);

    await expect(upload({ source: toSource(PNG_BYTES) })).rejects.toThrow("planted commit failure");

    const rowsAfterFailure = await readRows();

    expect(rowsAfterFailure).toEqual([]);
    expect(await readTarget()).toEqual([...PNG_BYTES]);
    await expectEmptyTmp();

    await upload({ source: toSource(PDF_BYTES) });

    const rowsAfterRetry = await readRows();

    expect(rowsAfterRetry).toMatchObject([{ id: ID, mime: "application/pdf", size: PDF_BYTES.length }]);
    expect(await readTarget()).toEqual([...PDF_BYTES]);
    await expectEmptyTmp();
  });
});

describe("uploadFile two uploads of one id", () => {
  const startBoth = async () => {
    const { db } = seeded;
    await addCommitGate({ db, key: COMMIT_GATE_KEY });
    const held = await holdAdvisoryKey({ db, key: COMMIT_GATE_KEY });

    const first = startTracked(() => upload({ source: toSource(PNG_BYTES) }));
    const isFirstWaiting = await waitForLockWait({ db, isSettled: first.isSettled, waiters: 1 });

    const second = startTracked(() => upload({ source: toSource(PDF_BYTES) }));
    const isSecondWaiting = await waitForLockWait({ db, isSettled: second.isSettled, waiters: 2 });

    expect(isFirstWaiting).toBe(true);
    expect(isSecondWaiting).toBe(true);
    expect(first.isSettled()).toBe(false);
    expect(second.isSettled()).toBe(false);

    return { held, first, second };
  };

  test("A14-a first commits, second gets the unique violation only after that commit", async () => {
    const { held, first, second } = await startBoth();
    const duplicate = expect(second.result).rejects.toMatchObject({ code: "23505" });

    await held.commit().execute();

    await first.result;
    await duplicate;

    const rows = await readRows();

    expect(rows).toMatchObject([{ id: ID, mime: "image/png" }]);
    expect(await readTarget()).toEqual([...PNG_BYTES]);
    await expectEmptyTmp();
  });

  test("A14-b first fails, second succeeds and stores its own content", async () => {
    await addCommitFailureOnce(seeded.db);
    const { held, first, second } = await startBoth();
    const failedCommit = expect(first.result).rejects.toThrow("planted commit failure");

    await held.commit().execute();

    await failedCommit;
    await second.result;

    const rows = await readRows();

    expect(rows).toMatchObject([{ id: ID, mime: "application/pdf" }]);
    expect(await readTarget()).toEqual([...PDF_BYTES]);
    await expectEmptyTmp();
  });

  test("A14-b terminate: the first loses its connection", async () => {
    const { db } = seeded;
    const { held, first, second } = await startBoth();

    const pid = await readFileLockPid({ db, id: ID });

    expect(pid).toBeDefined();
    const lostConnection = expect(first.result).rejects.toSatisfy(isLostConnection);

    await sql`select pg_terminate_backend(${pid})`.execute(db);
    await held.commit().execute();

    await lostConnection;
    await second.result;

    const rows = await readRows();

    expect(rows).toMatchObject([{ id: ID, mime: "application/pdf" }]);
    expect(await readTarget()).toEqual([...PDF_BYTES]);
    await expectEmptyTmp();
  });

  test("A14-c the lock is held for more than 5 s: the real lock_timeout", async () => {
    const { db } = seeded;
    const held = await holdTransaction(db);
    await lockFile(held, ID);

    await expect(upload({ source: toSource(PNG_BYTES) })).rejects.toMatchObject({ code: "55P03" });

    const rows = await readRows();
    const files = await listTree(filesDir);

    expect(rows).toEqual([]);
    expect(files).toEqual([]);
    expect(existsSync(toTargetPath())).toBe(false);
  });
});

describe("uploadFile lock scope", () => {
  test("an upload of one id does not wait for an upload of another id", async () => {
    const { db } = seeded;
    const held = await holdTransaction(db);
    await lockFile(held, ID);

    await upload({ source: toSource(PNG_BYTES), id: OTHER_ID });

    const rows = await readRows();

    expect(rows).toMatchObject([{ id: OTHER_ID, mime: "image/png" }]);
    expect(await readTarget(OTHER_ID)).toEqual([...PNG_BYTES]);
    await expectEmptyTmp();
  });
});
