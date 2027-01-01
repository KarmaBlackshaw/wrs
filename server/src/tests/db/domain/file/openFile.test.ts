import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { buffer } from "node:stream/consumers";
import type { FastifyBaseLogger } from "fastify";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { openFile } from "../../../../domain/file/openFile.ts";
import { toFilePath } from "../../../../domain/file/toFilePath.ts";
import { makeTempDir } from "../../../unit/support/makeTempDir.ts";
import { insertFileObject } from "../../support/insertFileObject.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { setActive } from "../../support/setActive.ts";

const NOT_FOUND = { statusCode: 404, message: "Not found." };

const toId = (slot: number) => `7a1e0c52-0b0d-4c1e-9d3a-5f${String(slot).padStart(10, "0")}`;

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let washerId: string;
let helperId: string;
let riderId: string;
let inactiveId: string;

const makeLog = () => ({ error: vi.fn<FastifyBaseLogger["error"]>() });

const plantBytes = async ({ filesDir, id, bytes }: { filesDir: string; id: string; bytes: Buffer }) => {
  const path = toFilePath(filesDir, id);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, bytes);
};

const open = ({ filesDir, employeeId, id, log }: { filesDir: string; employeeId: string; id: string; log: ReturnType<typeof makeLog> }) =>
  openFile({ db: seeded.db, filesDir, employeeId, id, log });

beforeAll(async () => {
  seeded = await openSeededDb();
  washerId = await readEmployeeId({ db: seeded.db, username: "washer" });
  helperId = await readEmployeeId({ db: seeded.db, username: "helper" });
  riderId = await readEmployeeId({ db: seeded.db, username: "rider1" });
  inactiveId = await readEmployeeId({ db: seeded.db, username: "rider2" });
});

afterAll(async () => {
  await seeded.db.destroy();
});

describe("openFile", () => {
  test("streams an allowed file: bytes, mime and size are the row's", async () => {
    const [filesDir, id, bytes] = [await makeTempDir(), toId(300), Buffer.from("hello pdf")];
    await insertFileObject({ db: seeded.db, id, uploadedBy: washerId, mime: "application/pdf", size: bytes.length });
    await plantBytes({ filesDir, id, bytes });
    const log = makeLog();

    const opened = await open({ filesDir, employeeId: washerId, id, log });
    const read = await buffer(opened.stream);

    expect(read.equals(bytes)).toBe(true);
    expect(opened.mime).toBe("application/pdf");
    expect(opened.size).toBe(bytes.length);
    expect(log.error).not.toHaveBeenCalled();
  });

  test("an unknown id is notFound", async () => {
    const [filesDir, log] = [await makeTempDir(), makeLog()];

    const opening = open({ filesDir, employeeId: washerId, id: toId(301), log });

    await expect(opening).rejects.toMatchObject(NOT_FOUND);
    expect(log.error).not.toHaveBeenCalled();
  });

  test("an id the caller cannot read is notFound", async () => {
    const [filesDir, id, bytes] = [await makeTempDir(), toId(302), Buffer.from("secret")];
    await insertFileObject({ db: seeded.db, id, uploadedBy: riderId, size: bytes.length });
    await plantBytes({ filesDir, id, bytes });
    const log = makeLog();

    const opening = open({ filesDir, employeeId: helperId, id, log });

    await expect(opening).rejects.toMatchObject(NOT_FOUND);
    expect(log.error).not.toHaveBeenCalled();
  });

  test("a row without a file on disk is notFound and logs once with the id", async () => {
    const [filesDir, id] = [await makeTempDir(), toId(303)];
    await insertFileObject({ db: seeded.db, id, uploadedBy: washerId });
    const log = makeLog();

    const opening = open({ filesDir, employeeId: washerId, id, log });

    await expect(opening).rejects.toMatchObject(NOT_FOUND);
    expect(log.error).toHaveBeenCalledTimes(1);
    expect(log.error.mock.calls[0]?.[0]).toMatchObject({ id });
  });

  test("a file with another size than its row is notFound and logs once with the id", async () => {
    const [filesDir, id] = [await makeTempDir(), toId(304)];
    await insertFileObject({ db: seeded.db, id, uploadedBy: washerId, size: 3 });
    await plantBytes({ filesDir, id, bytes: Buffer.from("four") });
    const log = makeLog();

    const opening = open({ filesDir, employeeId: washerId, id, log });

    await expect(opening).rejects.toMatchObject(NOT_FOUND);
    expect(log.error).toHaveBeenCalledTimes(1);
    expect(log.error.mock.calls[0]?.[0]).toMatchObject({ id, rowSize: 3, diskSize: 4 });
  });

  test("a folder at the path is notFound and logs once", async () => {
    const [filesDir, id] = [await makeTempDir(), toId(305)];
    await insertFileObject({ db: seeded.db, id, uploadedBy: washerId });
    await mkdir(toFilePath(filesDir, id), { recursive: true });
    const log = makeLog();

    const opening = open({ filesDir, employeeId: washerId, id, log });

    await expect(opening).rejects.toMatchObject(NOT_FOUND);
    expect(log.error).toHaveBeenCalledTimes(1);
    expect(log.error.mock.calls[0]?.[0]).toMatchObject({ id });
  });

  test("an inactive employee gets statusCode 401", async () => {
    const [filesDir, id, bytes] = [await makeTempDir(), toId(306), Buffer.from("mine")];
    await insertFileObject({ db: seeded.db, id, uploadedBy: inactiveId, size: bytes.length });
    await plantBytes({ filesDir, id, bytes });
    await setActive({ db: seeded.db, employeeId: inactiveId, isActive: false });
    const log = makeLog();

    const opening = open({ filesDir, employeeId: inactiveId, id, log });

    await expect(opening).rejects.toMatchObject({ statusCode: 401 });

    await setActive({ db: seeded.db, employeeId: inactiveId, isActive: true });
  });

  test("a row removed after the open does not cut the stream", async () => {
    const [filesDir, id, bytes] = [await makeTempDir(), toId(307), Buffer.from("still arriving")];
    await insertFileObject({ db: seeded.db, id, uploadedBy: washerId, size: bytes.length });
    await plantBytes({ filesDir, id, bytes });
    const log = makeLog();

    const opened = await open({ filesDir, employeeId: washerId, id, log });
    await seeded.db.deleteFrom("file_objects").where("id", "=", id).execute();
    const read = await buffer(opened.stream);

    expect(read.equals(bytes)).toBe(true);
  });

  test("destroying the stream closes the file", async () => {
    const [filesDir, id, bytes] = [await makeTempDir(), toId(308), Buffer.from("never read")];
    await insertFileObject({ db: seeded.db, id, uploadedBy: washerId, size: bytes.length });
    await plantBytes({ filesDir, id, bytes });
    const log = makeLog();

    const opened = await open({ filesDir, employeeId: washerId, id, log });
    const closed = once(opened.stream, "close");
    opened.stream.destroy();
    await closed;

    expect(opened.stream.destroyed).toBe(true);
  });

  test("a row mime outside the five types is returned as stored", async () => {
    const [filesDir, id, bytes] = [await makeTempDir(), toId(309), Buffer.from("<b>x</b>")];
    await insertFileObject({ db: seeded.db, id, uploadedBy: washerId, mime: "text/html", size: bytes.length });
    await plantBytes({ filesDir, id, bytes });
    const log = makeLog();

    const opened = await open({ filesDir, employeeId: washerId, id, log });
    opened.stream.destroy();

    expect(opened.mime).toBe("text/html");
  });
});
