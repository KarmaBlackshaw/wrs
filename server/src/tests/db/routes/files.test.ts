import { mkdir, readdir, readFile, rm, stat, writeFile, chmod } from "node:fs/promises";
import { connect } from "node:net";
import { dirname, join } from "node:path";
import { once } from "node:events";
import { MAX_FILE_BYTES } from "@wrs/contract/rules/fileLimits";
import { sql } from "kysely";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { TEMP_DIR } from "../../../constants/file.ts";
import { toFilePath } from "../../../domain/file/toFilePath.ts";
import { listTree } from "../../unit/support/listTree.ts";
import { HEIC_BYTES, JPEG_BYTES, PDF_BYTES, PNG_BYTES, WEBP_BYTES } from "../../unit/support/sampleBytes.ts";
import { toFtypHead } from "../../unit/support/toFtypHead.ts";
import { addCommitGate } from "../support/addCommitGate.ts";
import { holdAdvisoryKey } from "../support/holdAdvisoryKey.ts";
import { insertFile } from "../support/insertFile.ts";
import { insertFileObject } from "../support/insertFileObject.ts";
import { logInCookies } from "../support/logInCookies.ts";
import { openFilesApp } from "../support/openFilesApp.ts";
import { postRpc } from "../support/postRpc.ts";
import { readEmployeeId } from "../support/readEmployeeId.ts";
import { sendRaw } from "../support/sendRaw.ts";
import { setActive } from "../support/setActive.ts";
import { startTracked } from "../support/startTracked.ts";
import { toCookieHeader } from "../support/toCookieHeader.ts";
import { waitForLockWait } from "../support/waitForLockWait.ts";

type TCallOptions = {
  method: "GET" | "POST" | "DELETE" | "HEAD";
  id: string;
  cookies?: Record<string, string>;
  headers?: Record<string, string>;
  body?: Uint8Array;
};

type TUploadOptions = { id: string; bytes: Uint8Array; contentType?: string; cookies?: Record<string, string>; headers?: Record<string, string> };

const AT = "2026-01-01T00:00:00Z";

const COMMIT_GATE_KEY = 7101;

const FILE_HEADERS = { "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox; frame-ancestors 'none'" };

const INVALID_REQUEST = { code: "validation", message: "The request is invalid." };

const UNAUTHORIZED = { code: "unauthorized", message: "Your session has expired. Log in again." };

const NOT_FOUND = { code: "not_found", message: "Not found." };

const TYPE_NOT_ALLOWED = { code: "file.type_not_allowed", message: "Only images (PNG, JPEG, WebP, HEIC) and PDFs can be uploaded." };

const TOO_LARGE = { code: "file.too_large", message: "The file is larger than 10 MB." };

const HEIC_PHOTO_BYTES = await readFile(new URL("../../fixtures/files/phone-photo.heic", import.meta.url));

const JFIF_BYTES = await readFile(new URL("../../fixtures/files/jfif.jpg", import.meta.url));

const FILE_TYPES = [
  { mime: "image/png", bytes: PNG_BYTES, slot: 10 },
  { mime: "image/jpeg", bytes: JPEG_BYTES, slot: 11 },
  { mime: "image/webp", bytes: WEBP_BYTES, slot: 12 },
  { mime: "image/heic", bytes: HEIC_BYTES, slot: 13 },
  { mime: "application/pdf", bytes: PDF_BYTES, slot: 14 },
];

const MISLABELLED = [
  { mime: "image/png", declared: "application/pdf", bytes: PNG_BYTES, slot: 30 },
  { mime: "image/jpeg", declared: "image/png", bytes: JPEG_BYTES, slot: 31 },
  { mime: "image/webp", declared: "image/jpeg", bytes: WEBP_BYTES, slot: 32 },
  { mime: "image/heic", declared: "image/webp", bytes: HEIC_BYTES, slot: 33 },
  { mime: "application/pdf", declared: "image/heic", bytes: PDF_BYTES, slot: 34 },
];

const ENCODER = new TextEncoder();

const HOSTILE_BODIES = [
  { name: "html", bytes: ENCODER.encode("<html><script>alert(1)</script></html>"), slot: 100 },
  { name: "svg", bytes: ENCODER.encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), slot: 101 },
  { name: "gif", bytes: ENCODER.encode("GIF89a\x01\x00\x01\x00"), slot: 102 },
  { name: "avif", bytes: toFtypHead({ major: "avif" }), slot: 103 },
  { name: "zip", bytes: Uint8Array.from([0x50, 0x4b, 0x03, 0x04]), slot: 104 },
  { name: "exe", bytes: Uint8Array.from([0x4d, 0x5a]), slot: 105 },
  { name: "plain text", bytes: ENCODER.encode("just some text"), slot: 106 },
];

const SHORT_BODIES = [
  { name: "a 7-byte PNG signature", bytes: PNG_BYTES.slice(0, 7), slot: 110 },
  { name: "a 15-byte ftyp with a video brand", bytes: toFtypHead({ major: "mp42" }).slice(0, 15), slot: 111 },
  { name: "an 11-byte ftyp with the brand heic", bytes: toFtypHead({ major: "heic" }).slice(0, 11), slot: 112 },
  { name: "one byte", bytes: Uint8Array.of(0x89), slot: 113 },
  { name: "an empty body", bytes: new Uint8Array(0), slot: 114 },
];

const UNSUPPORTED_TYPES = [
  "multipart/form-data; boundary=x",
  "application/x-www-form-urlencoded",
  "text/plain",
  "application/json",
  "image/svg+xml",
  "text/html",
];

const VALID_ID = "00000000-0000-4000-8000-00000f1fffff";

const HOSTILE_IDS = [
  { id: "..", statusCode: 400 },
  { id: "../../x", statusCode: 404 },
  { id: "..%2f..%2fx", statusCode: 400 },
  { id: "%2e%2e", statusCode: 400 },
  { id: "..\\x", statusCode: 400 },
  { id: "..%5cx", statusCode: 400 },
  { id: "%00", statusCode: 400 },
  { id: "C:%5cx", statusCode: 400 },
  { id: "CON", statusCode: 400 },
  { id: "nul", statusCode: 400 },
  { id: `${VALID_ID}.exe`, statusCode: 400 },
  { id: `${VALID_ID}:stream`, statusCode: 400 },
  { id: `${VALID_ID}.`, statusCode: 400 },
  { id: `${VALID_ID}%20`, statusCode: 400 },
  { id: VALID_ID.toUpperCase(), statusCode: 400 },
  { id: "a".repeat(200), statusCode: 414 },
];

const lines: string[] = [];

let opened: Awaited<ReturnType<typeof openFilesApp>>;
let ownerId: string;
let ownerCookies: Record<string, string>;
let cashierCookies: Record<string, string>;
let washerCookies: Record<string, string>;

const toId = (slot: number) => `00000000-0000-4000-8000-00000f1${String(slot).padStart(5, "0")}`;

const toStoredName = (id: string) => `${id.slice(0, 2)}/${id}`;

const toJson = (body: Buffer) => JSON.parse(body.toString());

const toSizedPng = (length: number) => {
  const bytes = new Uint8Array(length);
  bytes.set(PNG_BYTES);

  return bytes;
};

const call = ({ method, id, cookies, headers, body }: TCallOptions) => {
  const allHeaders: Record<string, string> = { ...headers };

  if (cookies) {
    allHeaders.cookie = toCookieHeader(cookies);
  }

  return sendRaw({ port: opened.port, method, path: `/api/files/${id}`, headers: allHeaders, body });
};

const upload = ({ id, bytes, contentType = "image/png", cookies = ownerCookies, headers }: TUploadOptions) =>
  call({ method: "POST", id, cookies, headers: { "content-type": contentType, ...headers }, body: bytes });

const readRow = (id: string) => opened.db.selectFrom("file_objects").select(["mime", "size", "uploaded_by"]).where("id", "=", id).executeTakeFirst();

const readObjectIds = async () => {
  const rows = await opened.db.selectFrom("file_objects").select("id").orderBy("id").execute();

  return rows.map(({ id }) => id);
};

const plantFile = async ({ id, bytes }: { id: string; bytes: Uint8Array }) => {
  const path = toFilePath(opened.filesDir, id);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, bytes);
};

const readErrorLines = (id: string) => lines.filter((line) => line.includes('"level":50') && line.includes(id));

const expectNothingStored = async (id: string) => {
  const tree = await listTree(opened.filesDir);
  const row = await readRow(id);

  expect(tree).toEqual([]);
  expect(row).toBeUndefined();
};

beforeAll(async () => {
  opened = await openFilesApp({
    logger: {
      stream: {
        write: (line) => {
          lines.push(line);
        },
      },
    },
  });

  const { app, db } = opened;
  ownerId = await readEmployeeId({ db, username: "owner" });
  ownerCookies = await logInCookies({ app, username: "owner" });
  cashierCookies = await logInCookies({ app, username: "cashier" });
  washerCookies = await logInCookies({ app, username: "washer" });
});

afterAll(async () => {
  await opened.close();
});

beforeEach(() => {
  lines.length = 0;
});

afterEach(async () => {
  const tmp = await listTree(join(opened.filesDir, TEMP_DIR));
  const outside = await listTree(opened.outsideDir);
  const names = await readdir(opened.filesDir);
  const stored = names.filter((name) => name !== TEMP_DIR);
  await Promise.all(stored.map((name) => rm(join(opened.filesDir, name), { recursive: true, force: true })));

  expect(tmp).toEqual([]);
  expect(outside.filter((path) => !path.startsWith("files/"))).toEqual([]);
});

describe("POST /api/files/:id statuses and bytes", () => {
  test("204 and the file and row exist", async () => {
    const id = toId(1);

    const response = await upload({ id, bytes: PNG_BYTES });

    const tree = await listTree(opened.filesDir);
    const row = await readRow(id);
    const stored = await readFile(toFilePath(opened.filesDir, id));
    expect(response.status).toBe(204);
    expect(tree).toEqual([toStoredName(id)]);
    expect(row).toEqual({ mime: "image/png", size: PNG_BYTES.length, uploaded_by: ownerId });
    expect(stored.equals(PNG_BYTES)).toBe(true);
  });

  test.each(FILE_TYPES)("the type $mime is stored with the detected type", async ({ mime, bytes, slot }) => {
    const id = toId(slot);

    const response = await upload({ id, bytes, contentType: mime });

    const row = await readRow(id);
    expect(response.status).toBe(204);
    expect(row).toMatchObject({ mime, size: bytes.length });
  });

  test("the real phone photo (HEIC) is stored as image/heic", async () => {
    const id = toId(20);

    const response = await upload({ id, bytes: HEIC_PHOTO_BYTES, contentType: "image/heic" });

    const row = await readRow(id);
    expect(response.status).toBe(204);
    expect(row).toMatchObject({ mime: "image/heic", size: HEIC_PHOTO_BYTES.length });
  });

  test.each([
    { name: "a JPEG with JFIF", bytes: JFIF_BYTES, slot: 21 },
    { name: "a JPEG without Exif", bytes: JPEG_BYTES, slot: 22 },
  ])("$name is stored as image/jpeg", async ({ bytes, slot }) => {
    const id = toId(slot);

    const response = await upload({ id, bytes, contentType: "image/jpeg" });

    const row = await readRow(id);
    expect(response.status).toBe(204);
    expect(row).toMatchObject({ mime: "image/jpeg", size: bytes.length });
  });

  test.each(MISLABELLED)("$mime bytes under the header $declared are stored with the detected type", async ({ mime, declared, bytes, slot }) => {
    const id = toId(slot);

    const response = await upload({ id, bytes, contentType: declared });

    const row = await readRow(id);
    expect(response.status).toBe(204);
    expect(row).toMatchObject({ mime, size: bytes.length });
  });

  test.each([
    { name: "declared", isChunked: false, slot: 40 },
    { name: "chunked", isChunked: true, slot: 41 },
  ])("exactly 10485760 bytes, $name, are stored", async ({ isChunked, slot }) => {
    const id = toId(slot);
    const headers = isChunked ? { "transfer-encoding": "chunked" } : undefined;

    const response = await upload({ id, bytes: toSizedPng(MAX_FILE_BYTES), headers });

    const row = await readRow(id);
    const stats = await stat(toFilePath(opened.filesDir, id));
    expect(response.status).toBe(204);
    expect(row).toMatchObject({ mime: "image/png", size: MAX_FILE_BYTES });
    expect(stats.size).toBe(MAX_FILE_BYTES);
  });

  test("10485761 bytes declared is 422 file.too_large with nothing written", async () => {
    const id = toId(42);

    const response = await upload({ id, bytes: toSizedPng(MAX_FILE_BYTES + 1) });

    expect(response.status).toBe(422);
    expect(toJson(response.body)).toEqual(TOO_LARGE);
    await expectNothingStored(id);
  });

  test("10485761 chunked is 422 file.too_large and tmp is empty", async () => {
    const id = toId(43);

    const response = await upload({ id, bytes: toSizedPng(MAX_FILE_BYTES + 1), headers: { "transfer-encoding": "chunked" } });

    expect(response.status).toBe(422);
    expect(toJson(response.body)).toEqual(TOO_LARGE);
    await expectNothingStored(id);
  });

  test('the same id twice: the second is 409 conflict "This record already exists." and the first content stays', async () => {
    const id = toId(50);

    const first = await upload({ id, bytes: PNG_BYTES });
    const second = await upload({ id, bytes: PDF_BYTES, contentType: "application/pdf" });

    const tree = await listTree(opened.filesDir);
    const stored = await readFile(toFilePath(opened.filesDir, id));
    const row = await readRow(id);
    expect(first.status).toBe(204);
    expect(second.status).toBe(409);
    expect(toJson(second.body)).toEqual({ code: "conflict", message: "This record already exists." });
    expect(tree).toEqual([toStoredName(id)]);
    expect(stored.equals(PNG_BYTES)).toBe(true);
    expect(row).toMatchObject({ mime: "image/png" });
  });

  test("a deleted upload id takes other bytes, and they are what opens", async () => {
    const id = toId(51);

    const first = await upload({ id, bytes: PNG_BYTES });
    const deleted = await call({ method: "DELETE", id, cookies: ownerCookies });
    const second = await upload({ id, bytes: PDF_BYTES, contentType: "application/pdf" });
    const downloaded = await call({ method: "GET", id, cookies: ownerCookies });

    expect([first.status, deleted.status, second.status, downloaded.status]).toEqual([204, 204, 204, 200]);
    expect(downloaded.headers["content-type"]).toBe("application/pdf");
    expect(downloaded.body.equals(PDF_BYTES)).toBe(true);
  });

  test("no cookie, an ended session, and an inactive employee are 401 and nothing is written", async () => {
    const { app, db } = opened;
    const [noCookieId, endedId, inactiveId] = [toId(60), toId(61), toId(62)];
    const endedCookies = await logInCookies({ app, username: "rider1" });
    const inactiveCookies = await logInCookies({ app, username: "rider2" });
    const inactiveEmployeeId = await readEmployeeId({ db, username: "rider2" });
    await app.inject({ method: "POST", url: "/api/auth/logout", payload: {}, cookies: endedCookies });
    await setActive({ db, employeeId: inactiveEmployeeId, isActive: false });

    onTestFinished(async () => {
      await setActive({ db, employeeId: inactiveEmployeeId, isActive: true });
    });

    const noCookie = await call({ method: "POST", id: noCookieId, headers: { "content-type": "image/png" }, body: PNG_BYTES });
    const ended = await upload({ id: endedId, bytes: PNG_BYTES, cookies: endedCookies });
    const inactive = await upload({ id: inactiveId, bytes: PNG_BYTES, cookies: inactiveCookies });

    expect([noCookie.status, ended.status, inactive.status]).toEqual([401, 401, 401]);
    expect([toJson(noCookie.body), toJson(ended.body), toJson(inactive.body)]).toEqual([UNAUTHORIZED, UNAUTHORIZED, UNAUTHORIZED]);
    const objectIds = await readObjectIds();
    expect(objectIds).not.toContain(noCookieId);
    expect(objectIds).not.toContain(endedId);
    expect(objectIds).not.toContain(inactiveId);
    const tree = await listTree(opened.filesDir);
    expect(tree).toEqual([]);
  });

  test('an id that is not a lowercase uuid after a valid session is 400 "The request is invalid."', async () => {
    const response = await upload({ id: "%2E%2E", bytes: PNG_BYTES });

    expect(response.status).toBe(400);
    expect(toJson(response.body)).toEqual(INVALID_REQUEST);
  });

  test("a post with no content type and no body is 400", async () => {
    const id = toId(80);

    const response = await call({ method: "POST", id, cookies: ownerCookies });

    expect(response.status).toBe(400);
    expect(toJson(response.body)).toEqual(INVALID_REQUEST);
    await expectNothingStored(id);
  });
});

describe("POST /api/files/:id hostile ids (A6)", () => {
  test.each(HOSTILE_IDS)("POST, GET and DELETE of $id are refused and nothing is created", async ({ id, statusCode }) => {
    const insideBefore = await listTree(opened.filesDir);
    const outsideBefore = await listTree(opened.outsideDir);
    const objectsBefore = await readObjectIds();

    const post = await upload({ id, bytes: PNG_BYTES });
    const get = await call({ method: "GET", id, cookies: ownerCookies });
    const del = await call({ method: "DELETE", id, cookies: ownerCookies });

    const insideAfter = await listTree(opened.filesDir);
    const outsideAfter = await listTree(opened.outsideDir);
    const objectsAfter = await readObjectIds();
    expect([post.status, get.status, del.status]).toEqual([statusCode, statusCode, statusCode]);
    expect(insideAfter).toEqual(insideBefore);
    expect(outsideAfter).toEqual(outsideBefore);
    expect(objectsAfter).toEqual(objectsBefore);
  });
});

describe("POST /api/files/:id hostile content (A5)", () => {
  test.each(HOSTILE_BODIES)("$name under content-type image/png is 422 file.type_not_allowed with nothing stored", async ({ bytes, slot }) => {
    const id = toId(slot);

    const response = await upload({ id, bytes });

    expect(response.status).toBe(422);
    expect(toJson(response.body)).toEqual(TYPE_NOT_ALLOWED);
    await expectNothingStored(id);
  });

  test.each(SHORT_BODIES)("$name is 422 file.type_not_allowed with nothing stored", async ({ bytes, slot }) => {
    const id = toId(slot);

    const response = await upload({ id, bytes });

    expect(response.status).toBe(422);
    expect(toJson(response.body)).toEqual(TYPE_NOT_ALLOWED);
    await expectNothingStored(id);
  });

  test.each([
    { name: "0", boxSize: 0, slot: 120 },
    { name: "4 GB", boxSize: 0xffffffff, slot: 121 },
  ])("an ftyp with the brand heic and a box size of $name is stored whole", async ({ boxSize, slot }) => {
    const id = toId(slot);
    const bytes = toFtypHead({ major: "heic", boxSize, tail: new Uint8Array(100).fill(0x2a) });

    const response = await upload({ id, bytes, contentType: "image/heic" });

    const row = await readRow(id);
    expect(response.status).toBe(204);
    expect(row).toMatchObject({ mime: "image/heic", size: bytes.length });
  });

  test("a Content-Length larger than what is sent, then the socket closed, leaves no .part and no row", async () => {
    const id = toId(130);
    const socket = connect({ host: "127.0.0.1", port: opened.port });
    await once(socket, "connect");

    onTestFinished(() => {
      socket.destroy();
    });

    const head = [`POST /api/files/${id} HTTP/1.1`, "Host: x", `Cookie: ${toCookieHeader(ownerCookies)}`, "Content-Type: image/png", "Content-Length: 1000"];
    socket.write(`${head.join("\r\n")}\r\n\r\n`);
    socket.write(PNG_BYTES.subarray(0, 10));

    await vi.waitFor(async () => {
      const tmp = await listTree(join(opened.filesDir, TEMP_DIR));
      expect(tmp).toHaveLength(1);
    });

    socket.end();

    await vi.waitFor(async () => {
      const tmp = await listTree(join(opened.filesDir, TEMP_DIR));
      expect(tmp).toEqual([]);
    });

    await expectNothingStored(id);
    expect(lines.some((line) => line.includes("request failed"))).toBe(false);
  });

  test.each(UNSUPPORTED_TYPES)("the content type %s is 415", async (contentType) => {
    const id = toId(140);

    const response = await opened.app.inject({
      method: "POST",
      url: `/api/files/${id}`,
      headers: { "content-type": contentType },
      payload: "abc",
      cookies: ownerCookies,
    });

    expect(response.statusCode).toBe(415);
    await expectNothingStored(id);
  });

  test("a body with no content type is 415", async () => {
    const id = toId(141);

    const response = await opened.app.inject({ method: "POST", url: `/api/files/${id}`, payload: "abc", cookies: ownerCookies });

    expect(response.statusCode).toBe(415);
    await expectNothingStored(id);
  });

  test("Content-Type image/png with a charset parameter is accepted and stored with the detected type", async () => {
    const id = toId(131);

    const response = await upload({ id, bytes: PNG_BYTES, contentType: "image/png; charset=x" });

    const row = await readRow(id);
    expect(response.status).toBe(204);
    expect(row).toMatchObject({ mime: "image/png" });
  });

  test("an originalName with quotes, line breaks, <script> and ../ is stored as text and never reaches a path or a header", async () => {
    const id = toId(132);
    const originalName = 'a"b\r\nX-Evil: 1<script>alert(1)</script>../../x.png';
    await upload({ id, bytes: PNG_BYTES });

    const created = await postRpc({ app: opened.app, fn: "create_file", cookies: ownerCookies, payload: { body: { id, originalName } } });
    const response = await call({ method: "GET", id, cookies: ownerCookies });

    const tree = await listTree(opened.filesDir);
    const file = await opened.db.selectFrom("files").select("original_name").where("id", "=", id).executeTakeFirstOrThrow();
    const headerValues = Object.values(response.headers).join("\n");
    expect(created.statusCode).toBe(200);
    expect(file.original_name).toBe(originalName);
    expect(tree).toEqual([toStoredName(id)]);
    expect(response.status).toBe(200);
    expect(response.headers["content-disposition"]).toBe("attachment");
    expect(headerValues).not.toContain("script");
    expect(headerValues).not.toContain("../");
    expect(Object.keys(response.headers)).not.toContain("x-evil");
  });
});

describe("POST /api/files/:id planted failures", () => {
  const canRestrictDirectories = process.platform !== "win32" && process.getuid?.() !== 0;

  test.skipIf(!canRestrictDirectories)("an upload fails with 500 and leaves no row when tmp cannot be written", async () => {
    const id = toId(150);
    const tempPath = join(opened.filesDir, TEMP_DIR);
    await chmod(tempPath, 0o500);

    onTestFinished(async () => {
      await chmod(tempPath, 0o700);
    });

    const response = await upload({ id, bytes: PNG_BYTES });

    expect(response.status).toBe(500);
    expect(toJson(response.body)).toEqual({ code: "internal", message: "Something went wrong." });
    await expectNothingStored(id);
  });
});

describe("GET /api/files/:id (A7)", () => {
  test("200 with every header and the exact bytes", async () => {
    const id = toId(200);
    await insertFileObject({ db: opened.db, id, uploadedBy: ownerId, size: PNG_BYTES.length });
    await plantFile({ id, bytes: PNG_BYTES });

    const response = await call({ method: "GET", id, cookies: ownerCookies });

    expect(response.status).toBe(200);

    expect(response.headers).toMatchObject({
      ...FILE_HEADERS,
      "content-type": "image/png",
      "content-length": String(PNG_BYTES.length),
      "content-disposition": "attachment",
      "cache-control": "private, no-store",
    });

    expect(response.body.equals(PNG_BYTES)).toBe(true);
  });

  test("a row whose mime is outside the five types answers application/octet-stream", async () => {
    const id = toId(201);
    await insertFileObject({ db: opened.db, id, uploadedBy: ownerId, mime: "text/html", size: PNG_BYTES.length });
    await plantFile({ id, bytes: PNG_BYTES });

    const response = await call({ method: "GET", id, cookies: ownerCookies });

    expect(response.status).toBe(200);
    expect(response.headers).toMatchObject({ ...FILE_HEADERS, "content-type": "application/octet-stream", "content-disposition": "attachment" });
  });

  test('404 not_found "Not found." for an unknown id', async () => {
    const response = await call({ method: "GET", id: toId(202), cookies: ownerCookies });

    expect(response.status).toBe(404);
    expect(toJson(response.body)).toEqual(NOT_FOUND);
  });

  test("404 for a file the caller cannot read, while the owner of the file reads it", async () => {
    const { db } = opened;
    const [id, supplierId] = [toId(203), toId(204)];

    await db.transaction().execute(async (trx) => {
      await sql`set local session_replication_role = replica`.execute(trx);
      await sql`insert into suppliers (id, created_at, name) values (${supplierId}, ${AT}, 'Supplier')`.execute(trx);
    });

    await insertFileObject({ db, id, uploadedBy: ownerId, size: PNG_BYTES.length });
    await insertFile({ db, id, uploadedBy: ownerId, size: PNG_BYTES.length });

    await db
      .insertInto("attachments")
      .values({ created_at: AT, record_type: "supplier", record_id: supplierId, file_id: id, created_by: ownerId, deleted_at: null, deleted_by: null })
      .execute();

    await plantFile({ id, bytes: PNG_BYTES });

    const washer = await call({ method: "GET", id, cookies: washerCookies });
    const owner = await call({ method: "GET", id, cookies: ownerCookies });

    expect(washer.status).toBe(404);
    expect(toJson(washer.body)).toEqual(NOT_FOUND);
    expect(owner.status).toBe(200);
  });

  test("404 and one error line with the id when the file is missing on disk", async () => {
    const id = toId(205);
    await insertFileObject({ db: opened.db, id, uploadedBy: ownerId, size: PNG_BYTES.length });

    const response = await call({ method: "GET", id, cookies: ownerCookies });

    expect(response.status).toBe(404);
    expect(toJson(response.body)).toEqual(NOT_FOUND);
    expect(readErrorLines(id)).toHaveLength(1);
  });

  test("404 and one error line with the id when the size on disk differs from the row", async () => {
    const id = toId(206);
    await insertFileObject({ db: opened.db, id, uploadedBy: ownerId, size: PNG_BYTES.length + 1 });
    await plantFile({ id, bytes: PNG_BYTES });

    const response = await call({ method: "GET", id, cookies: ownerCookies });

    expect(response.status).toBe(404);
    expect(toJson(response.body)).toEqual(NOT_FOUND);
    expect(readErrorLines(id)).toHaveLength(1);
  });

  test("HEAD /api/files/<id> is 404", async () => {
    const id = toId(207);
    await insertFileObject({ db: opened.db, id, uploadedBy: ownerId, size: PNG_BYTES.length });
    await plantFile({ id, bytes: PNG_BYTES });

    const response = await call({ method: "HEAD", id, cookies: ownerCookies });

    expect(response.status).toBe(404);
  });

  test("401 without a cookie", async () => {
    const response = await call({ method: "GET", id: toId(208) });

    expect(response.status).toBe(401);
    expect(toJson(response.body)).toEqual(UNAUTHORIZED);
  });

  test("the error answers carry the nosniff and CSP headers too", async () => {
    const notFound = await call({ method: "GET", id: toId(209), cookies: ownerCookies });
    const unauthorized = await call({ method: "GET", id: toId(209) });
    const invalid = await call({ method: "GET", id: "..", cookies: ownerCookies });

    expect([notFound.status, unauthorized.status, invalid.status]).toEqual([404, 401, 400]);
    expect(notFound.headers).toMatchObject(FILE_HEADERS);
    expect(unauthorized.headers).toMatchObject(FILE_HEADERS);
    expect(invalid.headers).toMatchObject(FILE_HEADERS);
  });
});

describe("DELETE /api/files/:id", () => {
  test("403 auth.role_forbidden for a cashier, even for an unknown id", async () => {
    const response = await call({ method: "DELETE", id: toId(300), cookies: cashierCookies });

    expect(response.status).toBe(403);
    expect(toJson(response.body)).toEqual({ code: "auth.role_forbidden", message: "Your role can't do this." });
  });

  test("204 and the row is removed for an unregistered file as owner", async () => {
    const id = toId(301);
    await insertFileObject({ db: opened.db, id, uploadedBy: ownerId, size: PNG_BYTES.length });

    const response = await call({ method: "DELETE", id, cookies: ownerCookies });

    const row = await readRow(id);
    expect(response.status).toBe(204);
    expect(row).toBeUndefined();
  });

  test("204 and the row stays for a registered file", async () => {
    const id = toId(302);
    await insertFileObject({ db: opened.db, id, uploadedBy: ownerId, size: PNG_BYTES.length });
    await insertFile({ db: opened.db, id, uploadedBy: ownerId, size: PNG_BYTES.length });

    const response = await call({ method: "DELETE", id, cookies: ownerCookies });

    const row = await readRow(id);
    expect(response.status).toBe(204);
    expect(row).toMatchObject({ mime: "image/png" });
  });

  test("204 for an unknown id", async () => {
    const response = await call({ method: "DELETE", id: toId(303), cookies: ownerCookies });

    expect(response.status).toBe(204);
  });

  test("the file on disk is untouched after a 204", async () => {
    const id = toId(304);
    await insertFileObject({ db: opened.db, id, uploadedBy: ownerId, size: PNG_BYTES.length });
    await plantFile({ id, bytes: PNG_BYTES });

    const response = await call({ method: "DELETE", id, cookies: ownerCookies });

    const stored = await readFile(toFilePath(opened.filesDir, id));
    expect(response.status).toBe(204);
    expect(stored.equals(PNG_BYTES)).toBe(true);
  });

  test("401 without a cookie", async () => {
    const response = await call({ method: "DELETE", id: toId(305) });

    expect(response.status).toBe(401);
    expect(toJson(response.body)).toEqual(UNAUTHORIZED);
  });
});

describe("two uploads of one id at the same moment (A14)", () => {
  test("two uploads of one id: 204 then 409 only after the first commit", async () => {
    const { db } = opened;
    const id = toId(400);
    await addCommitGate({ db, key: COMMIT_GATE_KEY });
    const held = await holdAdvisoryKey({ db, key: COMMIT_GATE_KEY });

    const first = startTracked(() => upload({ id, bytes: PNG_BYTES }));
    const isFirstWaiting = await waitForLockWait({ db, isSettled: first.isSettled, waiters: 1 });

    const second = startTracked(() => upload({ id, bytes: PDF_BYTES, contentType: "application/pdf" }));
    const isSecondWaiting = await waitForLockWait({ db, isSettled: second.isSettled, waiters: 2 });

    expect(isFirstWaiting).toBe(true);
    expect(isSecondWaiting).toBe(true);
    expect(first.isSettled()).toBe(false);
    expect(second.isSettled()).toBe(false);

    await held.commit().execute();

    const firstResponse = await first.result;
    const secondResponse = await second.result;
    const stored = await readFile(toFilePath(opened.filesDir, id));
    expect(firstResponse.status).toBe(204);
    expect(secondResponse.status).toBe(409);
    expect(toJson(secondResponse.body)).toEqual({ code: "conflict", message: "This record already exists." });
    expect(stored.equals(PNG_BYTES)).toBe(true);
  });
});
