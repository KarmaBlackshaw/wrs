import { once } from "node:events";
import { IncomingMessage } from "node:http";
import { connect, Socket } from "node:net";
import { PassThrough } from "node:stream";
import { text } from "node:stream/consumers";
import Fastify from "fastify";
import { afterEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { createRequestTimer } from "../../../../lib/http/createRequestTimer.ts";

const TIMEOUT_MS = 1_000;

const startApp = async () => {
  const app = Fastify();
  onTestFinished(() => app.close());
  const timer = createRequestTimer({ server: app.server, timeoutMs: TIMEOUT_MS });
  const lifted = Promise.withResolvers<void>();
  const download = new PassThrough();

  app.addContentTypeParser("application/octet-stream", (_request, payload, done) => done(null, payload));
  app.get("/download", (_request, reply) => reply.send(download));
  app.post("/body", () => "ok");
  app.post("/early", (_request, reply) => reply.code(401).send("no"));

  app.post("/lift", async (request) => {
    timer.lift(request.raw);
    lifted.resolve();
    await text(request.raw);

    return "ok";
  });

  const address = await app.listen({ host: "127.0.0.1", port: 0 });

  return { app, timer, download, lifted: lifted.promise, port: Number(new URL(address).port) };
};

const openSocket = async (port: number) => {
  const socket = connect(port, "127.0.0.1");

  onTestFinished(() => {
    socket.destroy();
  });

  await once(socket, "connect");

  const state = { received: "", isClosed: false };
  const closed = Promise.withResolvers<void>();
  const waiters = new Set<() => void>();

  socket.on("error", () => undefined);

  socket.on("data", (chunk) => {
    state.received += chunk;
    waiters.forEach((check) => check());
  });

  socket.once("close", () => {
    state.isClosed = true;
    closed.resolve();
  });

  const waitFor = (needle: string) =>
    new Promise<void>((resolve) => {
      const check = () => {
        if (state.received.includes(needle)) {
          waiters.delete(check);
          resolve();
        }
      };

      waiters.add(check);
      check();
    });

  return { socket, state, closed: closed.promise, waitFor };
};

const sendHead = ({ path, type, length }: { path: string; type?: string; length: number }) => {
  const typeHeader = type ? `Content-Type: ${type}\r\n` : "";

  return `POST ${path} HTTP/1.1\r\nHost: x\r\n${typeHeader}Content-Length: ${length}\r\n\r\n`;
};

const countResponses = (received: string) => received.split("HTTP/1.1 ").length - 1;

describe("createRequestTimer", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  test.each([
    { name: "a known route", path: "/body" },
    { name: "an unknown route", path: "/nothing" },
  ])("408 after the limit when the body of $name is not complete", async ({ path }) => {
    const { app, port } = await startApp();
    const { socket, state, closed } = await openSocket(port);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const seen = once(app.server, "request");

    socket.write(sendHead({ path, type: "text/plain", length: 10 }));
    await seen;
    vi.advanceTimersByTime(TIMEOUT_MS);
    await closed;

    expect(state.received).toContain("HTTP/1.1 408");
    expect(countResponses(state.received)).toBe(1);
  });

  test.each([
    { name: "an unknown route without a content type", path: "/nothing", type: undefined, status: "404" },
    { name: "a wrong content type", path: "/body", type: "image/png", status: "415" },
    { name: "a bad address", path: "/%zz", type: "text/plain", status: "400" },
  ])("$name is answered, then the socket ends at the limit while the body is incomplete", async ({ path, type, status }) => {
    const { app, port } = await startApp();
    const { socket, state, closed, waitFor } = await openSocket(port);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const seen = once(app.server, "request");

    socket.write(sendHead({ path, type, length: 10 }));
    await seen;
    await waitFor(`HTTP/1.1 ${status}`);
    expect(state.isClosed).toBe(false);
    vi.advanceTimersByTime(TIMEOUT_MS);
    await closed;

    expect(countResponses(state.received)).toBe(1);
  });

  test("a body that arrives in time is untouched", async () => {
    const { app, port } = await startApp();
    const { socket, state, waitFor } = await openSocket(port);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const seen = once(app.server, "request");

    socket.write(`${sendHead({ path: "/body", type: "text/plain", length: 10 })}0123456789`);
    await seen;
    await waitFor("HTTP/1.1 200");
    vi.advanceTimersByTime(TIMEOUT_MS * 5);

    expect(state.isClosed).toBe(false);
    expect(countResponses(state.received)).toBe(1);
  });

  test("a GET whose response is still streaming at the limit finishes intact", async () => {
    const { app, port, download } = await startApp();
    const { socket, state, closed, waitFor } = await openSocket(port);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const seen = once(app.server, "request");

    socket.write("GET /download HTTP/1.1\r\nHost: x\r\n\r\n");
    await seen;
    download.write("first");
    await waitFor("first");
    vi.advanceTimersByTime(TIMEOUT_MS);
    download.end("last");
    await Promise.race([waitFor("0\r\n\r\n"), closed]);

    expect(state.received).toContain("last\r\n0\r\n\r\n");
    expect(state.isClosed).toBe(false);
  });

  test("lift stops the timer", async () => {
    const { app, port, lifted } = await startApp();
    const { socket, state, waitFor } = await openSocket(port);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const seen = once(app.server, "request");

    socket.write(sendHead({ path: "/lift", type: "application/octet-stream", length: 10 }));
    await seen;
    await lifted;
    vi.advanceTimersByTime(TIMEOUT_MS * 5);

    expect(state.isClosed).toBe(false);
    expect(state.received).not.toContain("408");

    socket.write("0123456789");
    await waitFor("HTTP/1.1 200");
  });

  test("lifting twice, or a request without a timer, does nothing", async () => {
    const { timer } = await startApp();
    const request = new IncomingMessage(new Socket());
    request.complete = true;

    expect(() => {
      timer.lift(request);
      timer.lift(request);
    }).not.toThrow();
  });

  test("an early answer with an endless body ends at the limit without a second response", async () => {
    const { app, port } = await startApp();
    const { socket, state, closed, waitFor } = await openSocket(port);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const seen = once(app.server, "request");

    socket.write(sendHead({ path: "/early", type: "application/octet-stream", length: 1_000_000 }));
    await seen;
    await waitFor("HTTP/1.1 401");
    vi.advanceTimersByTime(TIMEOUT_MS);
    await closed;

    expect(countResponses(state.received)).toBe(1);
    expect(state.received).not.toContain("408");
  });

  test("the next request on the same connection gets a fresh timer", async () => {
    const { app, port } = await startApp();
    const { socket, state, closed, waitFor } = await openSocket(port);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const firstSeen = once(app.server, "request");

    socket.write(`${sendHead({ path: "/body", type: "text/plain", length: 3 })}abc`);
    await firstSeen;
    await waitFor("HTTP/1.1 200");
    vi.advanceTimersByTime(TIMEOUT_MS - 100);

    const secondSeen = once(app.server, "request");
    socket.write(sendHead({ path: "/body", type: "text/plain", length: 10 }));
    await secondSeen;
    vi.advanceTimersByTime(TIMEOUT_MS - 1);

    expect(state.isClosed).toBe(false);
    expect(state.received).not.toContain("408");

    vi.advanceTimersByTime(1);
    await closed;

    expect(state.received).toContain("HTTP/1.1 408");
  });
});
