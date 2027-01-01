import { once } from "node:events";
import { connect } from "node:net";
import { Readable } from "node:stream";
import { setTimeout as sleep } from "node:timers/promises";
import Fastify from "fastify";
import { describe, expect, onTestFinished, test } from "vitest";
import { endIdleResponse } from "../../../../lib/http/endIdleResponse.ts";

const IDLE_MS = 300;

const CHUNK_BYTES = 64 * 1024;

const CHUNKS = 512;

const TOTAL_BYTES = CHUNK_BYTES * CHUNKS;

const READ_PAUSE_MS = 5;

const toDownload = () => Readable.from(Array.from({ length: CHUNKS }, () => Buffer.alloc(CHUNK_BYTES, 0x2a)));

const startApp = async () => {
  const app = Fastify();
  onTestFinished(() => app.close());
  const download = toDownload();

  app.get("/download", (_request, reply) => {
    endIdleResponse(reply.raw, IDLE_MS);

    return reply.header("content-length", TOTAL_BYTES).send(download);
  });

  app.get("/small", (_request, reply) => {
    endIdleResponse(reply.raw, IDLE_MS);

    return reply.send("small");
  });

  app.get("/late", async () => {
    await sleep(IDLE_MS * 3);

    return "late";
  });

  const address = await app.listen({ host: "127.0.0.1", port: 0 });

  return { app, download, port: Number(new URL(address).port) };
};

const openSocket = async (port: number) => {
  const socket = connect(port, "127.0.0.1");

  onTestFinished(() => {
    socket.destroy();
  });

  await once(socket, "connect");
  socket.on("error", () => undefined);

  return socket;
};

const sendGet = (path: string) => `GET ${path} HTTP/1.1\r\nHost: x\r\n\r\n`;

describe("endIdleResponse", () => {
  test("ends a download that the client stops reading and closes its source", { timeout: 10_000 }, async () => {
    const { app, port, download } = await startApp();
    const seen = once(app.server, "request");
    const closed = once(download, "close");
    const socket = await openSocket(port);

    socket.pause();
    socket.write(sendGet("/download"));
    const [, response] = await seen;
    await closed;

    expect(download.destroyed).toBe(true);
    expect(response.destroyed).toBe(true);
    expect(response.writableFinished).toBe(false);
  });

  test("does not cut a slow but moving download that lasts several limits", { timeout: 30_000 }, async () => {
    const { port } = await startApp();
    const socket = await openSocket(port);
    const finished = Promise.withResolvers<void>();
    let received = 0;

    socket.on("data", (chunk: Buffer) => {
      received += chunk.length;
      socket.pause();

      if (received >= TOTAL_BYTES) {
        finished.resolve();
      }

      void sleep(READ_PAUSE_MS).then(() => socket.resume());
    });

    socket.once("close", () => finished.resolve());

    const startedAt = performance.now();
    socket.write(sendGet("/download"));
    await finished.promise;

    expect(received).toBeGreaterThanOrEqual(TOTAL_BYTES);
    expect(performance.now() - startedAt).toBeGreaterThan(IDLE_MS * 3);
  });

  test("leaves a later request on the same connection alone", { timeout: 10_000 }, async () => {
    const { port } = await startApp();
    const socket = await openSocket(port);
    const first = Promise.withResolvers<void>();
    const second = Promise.withResolvers<void>();
    let received = "";

    socket.on("data", (chunk: Buffer) => {
      received += chunk;

      if (received.includes("small")) {
        first.resolve();
      }

      if (received.includes("late")) {
        second.resolve();
      }
    });

    socket.once("close", () => second.resolve());

    socket.write(sendGet("/small"));
    await first.promise;
    socket.write(sendGet("/late"));
    await second.promise;

    expect(received).toContain("late");
  });
});
