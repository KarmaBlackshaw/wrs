import { once } from "node:events";
import { connect, type Socket } from "node:net";
import { text } from "node:stream/consumers";
import { setImmediate, setTimeout as sleep } from "node:timers/promises";
import { describe, expect, onTestFinished, test, vi } from "vitest";
import { buildApp, DRAIN_MS } from "../../app.ts";
import { UPLOAD_DRAIN_MS } from "../../constants/file.ts";
import { createPool } from "../../db/createPool.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { listenOnFreePort } from "./support/listenOnFreePort.ts";
import { UNREACHABLE_DATABASE_URL } from "./support/unreachableDatabaseUrl.ts";
import { UNUSED_FILES_DIR } from "./support/unusedFilesDir.ts";

const INVALID = { code: "validation", message: "The request is invalid." };

const NOT_FOUND = { code: "not_found", message: "Not found." };

const INTERNAL = { code: "internal", message: "Something went wrong." };

const buildUnreachableApp = (options?: Pick<Parameters<typeof buildApp>[0], "logger">) =>
  buildApp({ pool: createPool(UNREACHABLE_DATABASE_URL), filesDir: UNUSED_FILES_DIR, logger: options?.logger });

const startApp = () => {
  const app = buildUnreachableApp();
  onTestFinished(() => app.close());

  return app;
};

const startLoggedApp = () => {
  const lines: string[] = [];

  const app = buildUnreachableApp({
    logger: {
      stream: {
        write: (line) => {
          lines.push(line);
        },
      },
    },
  });

  onTestFinished(() => app.close());

  return { app, lines };
};

const openSocket = async (app: ReturnType<typeof buildApp>) => {
  const address = await app.listen({ host: "127.0.0.1", port: 0 });
  const socket = connect(Number(new URL(address).port), "127.0.0.1");

  onTestFinished(() => {
    socket.destroy();
  });

  return socket;
};

const expectRawReply = (reply: string, statusLine: string) => {
  const [head = "", payload = ""] = reply.split("\r\n\r\n");

  expect(head.split("\r\n")).toEqual([
    statusLine,
    `Content-Length: ${Buffer.byteLength(payload)}`,
    "Content-Type: application/json; charset=utf-8",
    "Connection: close",
  ]);

  expect(JSON.parse(payload)).toEqual(INVALID);
};

const toUnfinishedPost = ({ path, type }: { path: string; type: string }) =>
  `POST ${path} HTTP/1.1\r\nHost: x\r\nContent-Type: ${type}\r\nContent-Length: 1000000\r\n\r\n`;

describe("buildApp", () => {
  test("reads files without a request time limit and leaves the header time limit at one minute", () => {
    const app = startApp();

    expect(app.server.requestTimeout).toBe(0);
    expect(app.server.headersTimeout).toBe(60_000);
  });

  test("keeps the connection details of a dropped connection out of the log", () => {
    const pool = createPool(UNREACHABLE_DATABASE_URL);
    const lines: string[] = [];
    const app = buildApp({ pool, filesDir: UNUSED_FILES_DIR, logger: { stream: { write: (line) => void lines.push(line) } } });
    onTestFinished(() => app.close());

    pool.emit("error", Object.assign(new Error("Connection terminated"), { client: { host: "db.internal", user: "station" } }));

    expect(lines.join("")).toContain("Connection terminated");
    expect(lines.join("")).not.toContain("db.internal");
    expect(lines.join("")).not.toContain("station");
  });

  test("answers 503 for health when the database is unreachable and logs the cause without the password", async () => {
    const { app, lines } = startLoggedApp();

    const response = await app.inject({ url: "/api/health" });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ status: "unavailable" });
    expect(lines.join("")).toContain("database unreachable");
    expect(lines.join("")).toContain("ECONNREFUSED");
    expect(lines.join("")).not.toContain("hunter2");
  });

  test("answers 503 for health after 2 s when the database accepts and never answers", async () => {
    const { holder, port } = await listenOnFreePort();
    const accepted: Socket[] = [];
    holder.on("connection", (socket) => accepted.push(socket));
    const app = buildApp({ pool: createPool(`postgres://postgres:hunter2@127.0.0.1:${port}/wrs`), filesDir: UNUSED_FILES_DIR });

    onTestFinished(async () => {
      for (const socket of accepted) {
        socket.destroy();
      }

      await app.close();
      holder.close();
    });

    const startedAt = performance.now();
    const response = await app.inject({ url: "/api/health" });
    const elapsed = performance.now() - startedAt;

    expect(response.statusCode).toBe(503);
    expect(elapsed).toBeGreaterThan(1_500);
    expect(elapsed).toBeLessThan(4_000);
  });

  test.each([
    { method: "GET", url: "/api/nothing" },
    { method: "POST", url: "/api/health" },
  ] as const)("answers 404 for $method $url", async ({ method, url }) => {
    const app = startApp();

    const response = await app.inject({ method, url });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual(NOT_FOUND);
  });

  test.each([
    { name: "malformed JSON", payload: "{", headers: { "content-type": "application/json" } },
    { name: "empty JSON", payload: "", headers: { "content-type": "application/json" } },
    { name: "__proto__ in JSON", payload: '{"__proto__":{}}', headers: { "content-type": "application/json" } },
    { name: "a wrong content length", payload: "{}", headers: { "content-type": "application/json", "content-length": "5" } },
  ])("answers 400 for $name", async ({ payload, headers }) => {
    const app = startApp();
    app.post("/api/test", async () => ({}));

    const response = await app.inject({ method: "POST", url: "/api/test", payload, headers });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual(INVALID);
  });

  test("answers 413 for a body over the limit", async () => {
    const app = startApp();
    app.post("/api/test", async () => ({}));

    const response = await app.inject({
      method: "POST",
      url: "/api/test",
      payload: "1".repeat(1_048_577),
      headers: { "content-type": "application/json" },
    });

    expect(response.statusCode).toBe(413);
    expect(response.json()).toEqual({ code: "validation", message: "The request is too large." });
  });

  test("answers 415 for an unsupported content type", async () => {
    const app = startApp();
    app.post("/api/test", async () => ({}));

    const response = await app.inject({ method: "POST", url: "/api/test", payload: "x", headers: { "content-type": "application/x-unknown" } });

    expect(response.statusCode).toBe(415);
    expect(response.json()).toEqual({ code: "validation", message: "This content type is not supported." });
  });

  test("answers a DomainError with its own status and envelope", async () => {
    const app = startApp();

    app.get("/api/test", async () => {
      throw new DomainError({ statusCode: 403, code: "auth.role_forbidden", message: "Not allowed." });
    });

    const response = await app.inject({ url: "/api/test" });

    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ code: "auth.role_forbidden", message: "Not allowed." });
  });

  test("hides the text of an error behind a 500 and logs it", async () => {
    const { app, lines } = startLoggedApp();

    app.get("/api/test", async () => {
      throw new Error("database password rejected");
    });

    const response = await app.inject({ url: "/api/test" });

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual(INTERNAL);
    expect(lines.join("")).toContain("request failed");
    expect(lines.join("")).toContain("database password rejected");
  });

  test("answers 500 for a thrown null", async () => {
    const app = startApp();

    app.get("/api/test", async () => {
      throw null;
    });

    const response = await app.inject({ url: "/api/test" });

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual(INTERNAL);
  });

  test("answers 400 for a bad URL", async () => {
    const app = startApp();

    const response = await app.inject({ url: "/api/%" });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual(INVALID);
  });

  test.each([
    { name: "an unknown method", request: "BREW / HTTP/1.1\r\nHost: x\r\n\r\n", statusLine: "HTTP/1.1 400 Bad Request" },
    { name: "something that is not HTTP", request: "hello\r\n\r\n", statusLine: "HTTP/1.1 400 Bad Request" },
    {
      name: "oversized headers",
      request: `GET / HTTP/1.1\r\nHost: x\r\nX-Big: ${"a".repeat(17_000)}\r\n\r\n`,
      statusLine: "HTTP/1.1 431 Request Header Fields Too Large",
    },
  ])("answers the envelope for $name", async ({ request, statusLine }) => {
    const app = startApp();
    const socket = await openSocket(app);

    socket.write(request);
    const reply = await text(socket);

    expectRawReply(reply, statusLine);
  });

  test("answers 408 for a slow request", async () => {
    const app = startApp();

    app.server.once("connection", (accepted) => {
      app.server.emit("clientError", Object.assign(new Error("Request timeout"), { code: "ERR_HTTP_REQUEST_TIMEOUT" }), accepted);
    });

    const socket = await openSocket(app);

    const reply = await text(socket);

    expectRawReply(reply, "HTTP/1.1 408 Request Timeout");
  });

  test.each([
    { name: "a reset connection", code: "ECONNRESET", isEnded: false },
    { name: "a socket that is not writable", code: "HPE_INVALID_METHOD", isEnded: true },
  ])("destroys $name without writing", async ({ code, isEnded }) => {
    const app = startApp();
    const accepted = Promise.withResolvers<Socket>();
    app.server.once("connection", accepted.resolve);
    await openSocket(app);
    const socket = await accepted.promise;

    if (isEnded) {
      socket.end();
    }

    const write = vi.spyOn(socket, "write");

    app.server.emit("clientError", Object.assign(new Error("Parser failure"), { code }), socket);

    expect(write).not.toHaveBeenCalled();
    expect(socket.destroyed).toBe(true);
  });

  test("does not log a failure when the client leaves mid-upload", async () => {
    const { app, lines } = startLoggedApp();
    const failure = Promise.withResolvers<Error>();

    app.addHook("onError", async (request, reply, error) => {
      failure.resolve(error);
    });

    app.post("/api/test", async () => ({}));
    const socket = await openSocket(app);
    const arrived = once(app.server, "request");

    socket.write("POST /api/test HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: 100\r\n\r\n{");
    await arrived;
    socket.destroy();
    const error = await failure.promise;
    await setImmediate();

    expect(error).toMatchObject({ code: "ECONNRESET" });
    expect(lines.join("")).not.toContain("request failed");
  });

  test("keeps cookies and authorization out of the log", async () => {
    const { app, lines } = startLoggedApp();

    app.get("/api/test", async () => {
      throw new Error("boom");
    });

    const headers = { cookie: "session=secret-cookie", authorization: "Bearer secret-token" };

    await app.inject({ url: "/api/test", headers });
    await app.inject({ url: "/api/nothing", headers });

    expect(lines.join("")).toContain("/api/nothing");
    expect(lines.join("")).not.toContain("secret-cookie");
    expect(lines.join("")).not.toContain("secret-token");
  });

  test("answers a busy keep-alive request and then closes", async () => {
    const app = buildUnreachableApp();
    const entered = Promise.withResolvers<void>();

    app.get("/api/slow", async () => {
      entered.resolve();
      await sleep(300);

      return { status: "ok" };
    });

    const address = await app.listen({ host: "127.0.0.1", port: 0 });
    const responding = fetch(`${address}/api/slow`);
    await entered.promise;

    const startedAt = performance.now();
    const closing = app.close();
    const response = await responding;
    const body = await response.json();
    await closing;

    expect(response.status).toBe(200);
    expect(body).toEqual({ status: "ok" });
    expect(performance.now() - startedAt).toBeLessThan(DRAIN_MS / 2);
  });

  test("serves a second request on a kept-alive connection while closing", async () => {
    const app = buildUnreachableApp();
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();

    app.get("/api/slow", async () => {
      entered.resolve();
      await release.promise;

      return { status: "slow" };
    });

    app.get("/api/fast", async () => ({ status: "ok" }));

    const socket = await openSocket(app);
    const replies = text(socket);
    socket.write("GET /api/slow HTTP/1.1\r\nHost: x\r\n\r\n");
    await entered.promise;

    const closing = app.close();

    while (app.server.listening) {
      await setImmediate();
    }

    const arrived = once(app.server, "request");
    socket.write("GET /api/fast HTTP/1.1\r\nHost: x\r\n\r\n");
    await arrived;
    release.resolve();
    const received = await replies;
    const [, first = "", second = ""] = received.split("HTTP/1.1 ");
    await closing;

    expect(first).toContain('{"status":"slow"}');
    expect(second).toContain("200 OK");
    expect(second.toLowerCase()).toContain("connection: close");
    expect(second).toContain('{"status":"ok"}');
  });

  test("closes a silent connection after the drain limit", async () => {
    const app = buildUnreachableApp();
    const accepted = once(app.server, "connection");
    await openSocket(app);
    await accepted;
    vi.useFakeTimers({ toFake: ["setTimeout"] });

    onTestFinished(() => {
      vi.useRealTimers();
    });

    const closing = app.close();
    while (app.server.listening) {
      await setImmediate();
    }
    vi.advanceTimersByTime(DRAIN_MS);

    await expect(closing).resolves.toBeUndefined();
  });

  test.each([
    {
      name: "without a session",
      type: "image/png",
      status: "401 Unauthorized",
      error: { code: "unauthorized", message: "Your session has expired. Log in again." },
    },
    {
      name: "with a wrong content type",
      type: "text/plain",
      status: "415 Unsupported Media Type",
      error: { code: "validation", message: "This content type is not supported." },
    },
  ])("answers an unfinished upload $name at once, then cuts the connection after the drain limit", async ({ type, status, error }) => {
    const app = buildUnreachableApp();
    const socket = await openSocket(app);
    const arrived = once(app.server, "request");

    socket.write(`${toUnfinishedPost({ path: "/api/files/00000000-0000-4000-8000-0000000f0001", type })}abc`);

    await arrived;
    vi.useFakeTimers({ toFake: ["setTimeout"] });

    onTestFinished(() => {
      vi.useRealTimers();
    });

    const head = Promise.withResolvers<string>();
    let received = "";

    socket.on("data", (chunk) => {
      received += chunk;

      if (received.includes("\r\n\r\n") && received.endsWith("}")) {
        head.resolve(received);
      }
    });

    const reply = await head.promise;
    const closed = once(socket, "close");
    vi.advanceTimersByTime(UPLOAD_DRAIN_MS);
    await closed;

    const [statusLine = "", ...rest] = reply.split("\r\n");
    expect(statusLine).toBe(`HTTP/1.1 ${status}`);
    expect(JSON.parse(rest.at(-1) ?? "")).toEqual(error);
    expect(socket.destroyed).toBe(true);
  });

  test("leaves an unfinished upload outside the file routes open past the drain limit", async () => {
    const app = buildUnreachableApp();
    const socket = await openSocket(app);
    const arrived = once(app.server, "request");
    const answered = once(socket, "data");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    onTestFinished(() => {
      vi.useRealTimers();
    });

    socket.write(`${toUnfinishedPost({ path: "/api/nothing", type: "image/png" })}abc`);

    const [request] = await arrived;
    const [reply] = await answered;
    await setImmediate();
    vi.advanceTimersByTime(UPLOAD_DRAIN_MS);

    expect(String(reply)).toContain("HTTP/1.1 404");
    expect(request.destroyed).toBe(false);
  });
});
