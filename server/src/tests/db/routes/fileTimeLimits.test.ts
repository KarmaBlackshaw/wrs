import { once } from "node:events";
import { readdir } from "node:fs/promises";
import { connect } from "node:net";
import { join } from "node:path";
import { setImmediate, setTimeout as sleep } from "node:timers/promises";
import { MAX_FILE_BYTES } from "@wrs/contract/rules/fileLimits";
import { afterAll, beforeAll, describe, expect, onTestFinished, test, vi } from "vitest";
import { DOWNLOAD_IDLE_MS, TEMP_DIR, UPLOAD_DRAIN_MS } from "../../../constants/file.ts";
import { listTree } from "../../unit/support/listTree.ts";
import { makeFilesDir } from "../../unit/support/makeFilesDir.ts";
import { PNG_BYTES } from "../../unit/support/sampleBytes.ts";
import { logInCookies } from "../support/logInCookies.ts";
import { openFilesApp } from "../support/openFilesApp.ts";
import { readEmployeeId } from "../support/readEmployeeId.ts";
import { sendRaw } from "../support/sendRaw.ts";
import { startUploadApp } from "../support/startUploadApp.ts";
import { toCookieHeader } from "../support/toCookieHeader.ts";

type TRequestHeadOptions = { method: string; path: string; headers: Record<string, string> };

const STALL_MS = 400;

const STEADY_PAUSE_MS = STALL_MS / 10;

const STEADY_CHUNKS = 20;

const STEADY_CHUNK = new Uint8Array(10).fill(0x2a);

const REQUEST_LIMIT_MS = 120_000;

const PAST_REQUEST_LIMIT_MS = 130_000;

const ONE_MIB = 1024 * 1024;

const REST_MIB = 32;

const CUT_METHODS = ["GET", "DELETE", "POST"] as const;

const INVALID_REQUEST = { code: "validation", message: "The request is invalid." };

const TOO_LARGE = { code: "file.too_large", message: "The file is larger than 10 MB." };

const toId = (slot: number) => `00000000-0000-4000-8000-00000f2${String(slot).padStart(5, "0")}`;

const toStoredName = (id: string) => `${id.slice(0, 2)}/${id}`;

const toRequestHead = ({ method, path, headers }: TRequestHeadOptions) => {
  const lines = [`${method} ${path} HTTP/1.1`, "Host: x", ...Object.entries(headers).map(([name, value]) => `${name}: ${value}`)];

  return `${lines.join("\r\n")}\r\n\r\n`;
};

const toReplyBody = (reply: string) => reply.slice(reply.indexOf("\r\n\r\n") + 4);

const isReplyComplete = (reply: string) => {
  const separator = reply.indexOf("\r\n\r\n");

  if (separator === -1) {
    return false;
  }

  const length = Number(/content-length: (\d+)/i.exec(reply.slice(0, separator))?.[1] ?? 0);

  return Buffer.byteLength(toReplyBody(reply)) >= length;
};

const toChunkFrame = (chunk: Buffer) => Buffer.concat([Buffer.from(`${chunk.length.toString(16)}\r\n`), chunk, Buffer.from("\r\n")]);

const openClient = async (port: number) => {
  const socket = connect({ host: "127.0.0.1", port });
  const received: string[] = [];
  let isClosed = false;

  socket.on("data", (chunk: Buffer) => {
    received.push(chunk.toString());
  });

  socket.on("close", () => {
    isClosed = true;
  });

  onTestFinished(() => {
    socket.destroy();
  });

  await once(socket, "connect");

  const readUntil = async (isEnough: (reply: string) => boolean) => {
    while (!isClosed && !isEnough(received.join(""))) {
      await setImmediate();
    }

    return received.join("");
  };

  const readReply = () => readUntil(isReplyComplete);

  const waitForClose = async () => {
    while (!isClosed) {
      await setImmediate();
    }
  };

  return { socket, readReply, readUntil, waitForClose };
};

const useFakeTimers = () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

  onTestFinished(() => {
    vi.useRealTimers();
  });
};

const waitForPartFile = async (filesDir: string) => {
  let tmp = await listTree(join(filesDir, TEMP_DIR));

  while (tmp.length === 0) {
    await setImmediate();
    tmp = await listTree(join(filesDir, TEMP_DIR));
  }
};

let opened: Awaited<ReturnType<typeof openFilesApp>>;
let ownerId: string;
let ownerCookies: Record<string, string>;

const startSmallApp = async () => {
  const filesDir = await makeFilesDir();
  const { app, port } = await startUploadApp({ db: opened.db, filesDir, stallMs: STALL_MS, employeeId: ownerId });

  onTestFinished(() => app.close());

  return { app, filesDir, port };
};

const toSmallUploadHead = ({ id, length }: { id: string; length: number }) =>
  toRequestHead({ method: "POST", path: `/upload/${id}`, headers: { "content-type": "image/png", "content-length": String(length) } });

const startOwnApp = async () => {
  const own = await openFilesApp();

  onTestFinished(own.close);

  return own;
};

const readObjectIds = async (db: typeof opened.db) => {
  const rows = await db.selectFrom("file_objects").select("id").orderBy("id").execute();

  return rows.map(({ id }) => id);
};

const expectNothingStored = async ({ filesDir, id }: { filesDir: string; id: string }) => {
  await vi.waitFor(async () => {
    const tmp = await listTree(join(filesDir, TEMP_DIR));
    expect(tmp).toEqual([]);
  });

  const names = await readdir(filesDir);
  const row = await opened.db.selectFrom("file_objects").select("id").where("id", "=", id).executeTakeFirst();
  expect(names).toEqual([TEMP_DIR]);
  expect(row).toBeUndefined();
};

beforeAll(async () => {
  opened = await openFilesApp();
  ownerId = await readEmployeeId({ db: opened.db, username: "owner" });
  ownerCookies = await logInCookies({ app: opened.app, username: "owner" });
});

afterAll(async () => {
  await opened.close();
});

describe("time limits of the upload with the real readBody and uploadFile", () => {
  test("a slow but steady upload is stored", async () => {
    const id = toId(1);
    const { filesDir, port } = await startSmallApp();
    const { socket, readReply } = await openClient(port);
    const length = PNG_BYTES.length + STEADY_CHUNKS * STEADY_CHUNK.length;

    socket.write(toSmallUploadHead({ id, length }));
    socket.write(PNG_BYTES);

    for (let count = 0; count < STEADY_CHUNKS; count += 1) {
      await sleep(STEADY_PAUSE_MS);
      socket.write(STEADY_CHUNK);
    }

    const reply = await readReply();

    const tree = await listTree(filesDir);
    const row = await opened.db.selectFrom("file_objects").select("size").where("id", "=", id).executeTakeFirst();
    expect(reply.startsWith("HTTP/1.1 204")).toBe(true);
    expect(tree).toEqual([toStoredName(id)]);
    expect(row).toEqual({ size: length });
  });

  test("a stall after some bytes closes the connection without an answer, leaves no .part and no row", async () => {
    const id = toId(2);
    const { filesDir, port } = await startSmallApp();
    const { socket, readReply, waitForClose } = await openClient(port);

    socket.write(toSmallUploadHead({ id, length: PNG_BYTES.length * 2 }));
    socket.write(PNG_BYTES);

    await waitForClose();
    const reply = await readReply();

    expect(reply).toBe("");

    await expectNothingStored({ filesDir, id });
  });

  test("a stall before the first byte of the body closes the connection without an answer, leaves no .part and no row", async () => {
    const id = toId(3);
    const { filesDir, port } = await startSmallApp();
    const { socket, readReply, waitForClose } = await openClient(port);

    socket.write(toSmallUploadHead({ id, length: PNG_BYTES.length }));

    await waitForClose();
    const reply = await readReply();

    expect(reply).toBe("");

    await expectNothingStored({ filesDir, id });
  });

  test("app.close() finishes after a stalled, a refused and a finished upload", async () => {
    const [stalledId, refusedId, finishedId] = [toId(4), toId(5), toId(6)];
    const refusedBytes = new TextEncoder().encode("not an image");
    const { app, port } = await startSmallApp();
    const stalled = await openClient(port);
    const refused = await openClient(port);
    const finished = await openClient(port);

    stalled.socket.write(toSmallUploadHead({ id: stalledId, length: PNG_BYTES.length * 2 }));
    stalled.socket.write(PNG_BYTES);
    await stalled.waitForClose();

    refused.socket.write(toSmallUploadHead({ id: refusedId, length: refusedBytes.length }));
    refused.socket.write(refusedBytes);
    const refusedReply = await refused.readReply();

    finished.socket.write(toSmallUploadHead({ id: finishedId, length: PNG_BYTES.length }));
    finished.socket.write(PNG_BYTES);
    const finishedReply = await finished.readReply();

    expect(refusedReply.startsWith("HTTP/1.1 422")).toBe(true);
    expect(finishedReply.startsWith("HTTP/1.1 204")).toBe(true);
    await expect(app.close()).resolves.toBeUndefined();
  });
});

describe("time limits of the real app with a faked setTimeout", () => {
  test("a JSON request that never ends gets 408 after the request limit", async () => {
    const { socket, readReply, waitForClose } = await openClient(opened.port);
    const arrived = once(opened.app.server, "request");
    useFakeTimers();

    socket.write(`${toRequestHead({ method: "POST", path: "/api/rpc/get_me", headers: { "content-type": "application/json", "content-length": "100" } })}{`);

    await arrived;
    vi.advanceTimersByTime(REQUEST_LIMIT_MS);
    const reply = await readReply();
    await waitForClose();

    expect(reply.startsWith("HTTP/1.1 408")).toBe(true);
    expect(JSON.parse(toReplyBody(reply))).toEqual(INVALID_REQUEST);
  });

  test("an upload with a session is not cut at the request limit", async () => {
    const id = toId(10);
    const { socket, readReply } = await openClient(opened.port);
    const arrived = once(opened.app.server, "request");
    useFakeTimers();
    const length = PNG_BYTES.length + STEADY_CHUNK.length;
    const headers = { cookie: toCookieHeader(ownerCookies), "content-type": "image/png", "content-length": String(length) };

    socket.write(toRequestHead({ method: "POST", path: `/api/files/${id}`, headers }));
    socket.write(PNG_BYTES.subarray(0, 20));

    await arrived;
    await waitForPartFile(opened.filesDir);
    vi.advanceTimersByTime(PAST_REQUEST_LIMIT_MS);
    socket.write(PNG_BYTES.subarray(20));
    socket.write(STEADY_CHUNK);
    const reply = await readReply();

    const row = await opened.db.selectFrom("file_objects").select("size").where("id", "=", id).executeTakeFirst();
    expect(reply.startsWith("HTTP/1.1 204")).toBe(true);
    expect(row).toEqual({ size: length });
  });

  test("a caller without a session never gets more time", async () => {
    const own = await startOwnApp();
    const { socket, readReply, waitForClose } = await openClient(own.port);
    const arrived = once(own.app.server, "request");
    useFakeTimers();

    socket.write(
      `${toRequestHead({ method: "POST", path: `/api/files/${toId(11)}`, headers: { "content-type": "image/png", "content-length": "1000000" } })}abc`
    );

    await arrived;
    const reply = await readReply();
    await setImmediate();
    vi.advanceTimersByTime(UPLOAD_DRAIN_MS);
    await waitForClose();
    vi.useRealTimers();

    expect(reply.startsWith("HTTP/1.1 401")).toBe(true);
    await expect(own.app.close()).resolves.toBeUndefined();
  });

  test("a refused endless chunked upload is answered at once, then closed after the drain limit", async () => {
    const own = await startOwnApp();
    const cookies = await logInCookies({ app: own.app, username: "owner" });
    const objectsBefore = await readObjectIds(own.db);
    const { socket, readReply, waitForClose } = await openClient(own.port);
    const arrived = once(own.app.server, "request");
    useFakeTimers();
    const headers = { cookie: toCookieHeader(cookies), "content-type": "image/png", "transfer-encoding": "chunked" };
    const frame = toChunkFrame(Buffer.alloc(ONE_MIB, 0x2a));

    socket.write(toRequestHead({ method: "POST", path: `/api/files/${toId(12)}`, headers }));

    for (let sent = 0; sent <= MAX_FILE_BYTES; sent += ONE_MIB) {
      const isFlushed = socket.write(frame);

      if (!isFlushed) {
        await once(socket, "drain");
      }
    }

    await arrived;
    const reply = await readReply();
    await setImmediate();
    vi.advanceTimersByTime(UPLOAD_DRAIN_MS);
    await waitForClose();
    vi.useRealTimers();

    const tmp = await listTree(join(own.filesDir, TEMP_DIR));
    const objectsAfter = await readObjectIds(own.db);
    expect(reply.startsWith("HTTP/1.1 422")).toBe(true);
    expect(JSON.parse(toReplyBody(reply))).toEqual(TOO_LARGE);
    expect(tmp).toEqual([]);
    expect(objectsAfter).toEqual(objectsBefore);
    await expect(own.app.close()).resolves.toBeUndefined();
  });

  test("after an early answer the server reads the rest of the body, so the client can finish sending it", async () => {
    const own = await startOwnApp();
    const cookies = await logInCookies({ app: own.app, username: "owner" });
    const { socket, readReply, readUntil } = await openClient(own.port);
    const headers = { cookie: toCookieHeader(cookies), "content-type": "image/png", "transfer-encoding": "chunked" };
    const frame = toChunkFrame(Buffer.alloc(ONE_MIB, 0x2a));

    socket.on("error", () => {});
    socket.write(toRequestHead({ method: "POST", path: `/api/files/${toId(14)}`, headers }));

    for (let sent = 0; sent <= MAX_FILE_BYTES; sent += ONE_MIB) {
      const isFlushed = socket.write(frame);

      if (!isFlushed) {
        await once(socket, "drain");
      }
    }

    const reply = await readReply();
    const rest = Buffer.concat([...Array.from({ length: REST_MIB }, () => frame), Buffer.from("0\r\n\r\n")]);
    socket.write(rest);
    socket.write(toRequestHead({ method: "GET", path: "/api/health", headers: {} }));
    const replies = await readUntil((text) => text.includes("HTTP/1.1 200"));

    expect(reply.startsWith("HTTP/1.1 422")).toBe(true);
    expect(replies).toContain("HTTP/1.1 200");
  });

  test.each(CUT_METHODS)("the timer is not lifted before the session check: %s with an unfinished body is cut with 408", async (method) => {
    const own = await startOwnApp();
    own.pool.options.max = 1;
    const cookies = await logInCookies({ app: own.app, username: "owner" });
    const held = await own.pool.connect();
    const { socket, readReply, waitForClose } = await openClient(own.port);

    try {
      const arrived = once(own.app.server, "request");
      useFakeTimers();
      const headers = { cookie: toCookieHeader(cookies), "content-type": "image/png", "content-length": "100" };

      socket.write(`${toRequestHead({ method, path: `/api/files/${toId(13)}`, headers })}abc`);

      await arrived;
      vi.advanceTimersByTime(REQUEST_LIMIT_MS);
      const reply = await readReply();
      await waitForClose();

      expect(reply.startsWith("HTTP/1.1 408")).toBe(true);
      expect(JSON.parse(toReplyBody(reply))).toEqual(INVALID_REQUEST);
    } finally {
      vi.useRealTimers();
      held.release();
    }
  });
});

describe("idle limit of the download", () => {
  test("GET /api/files/:id sets the idle limit on its response", async () => {
    const id = toId(30);
    const path = `/api/files/${id}`;
    const cookie = toCookieHeader(ownerCookies);
    const stored = await sendRaw({ port: opened.port, method: "POST", path, headers: { cookie, "content-type": "image/png" }, body: PNG_BYTES });
    const limits: number[] = [];

    opened.app.server.prependOnceListener("request", (_request, response) => {
      const setLimit = response.setTimeout.bind(response);

      vi.spyOn(response, "setTimeout").mockImplementation((limitMs, callback) => {
        limits.push(limitMs);

        return setLimit(limitMs, callback);
      });
    });

    const downloaded = await sendRaw({ port: opened.port, method: "GET", path, headers: { cookie } });

    expect(stored.status).toBe(204);
    expect(downloaded.status).toBe(200);
    expect(limits).toContain(DOWNLOAD_IDLE_MS);
  });
});

describe("no pool connection while an upload streams", () => {
  test("a streaming upload holds no connection, the app still answers, and the upload finishes", async () => {
    const id = toId(20);
    const own = await startOwnApp();
    own.pool.options.max = 1;
    const cookies = await logInCookies({ app: own.app, username: "owner" });
    const { socket, readReply } = await openClient(own.port);
    const length = PNG_BYTES.length + STEADY_CHUNK.length;
    const headers = { cookie: toCookieHeader(cookies), "content-type": "image/png", "content-length": String(length) };

    socket.write(toRequestHead({ method: "POST", path: `/api/files/${id}`, headers }));
    socket.write(PNG_BYTES.subarray(0, 20));

    await waitForPartFile(own.filesDir);

    const heldConnections = own.pool.totalCount - own.pool.idleCount;
    const health = await own.app.inject({ url: "/api/health" });
    socket.write(PNG_BYTES.subarray(20));
    socket.write(STEADY_CHUNK);
    const reply = await readReply();

    const tree = await listTree(own.filesDir);
    expect(heldConnections).toBe(0);
    expect(health.statusCode).toBe(200);
    expect(reply.startsWith("HTTP/1.1 204")).toBe(true);
    expect(tree).toEqual([toStoredName(id)]);
  });
});
