import { once } from "node:events";
import { connect } from "node:net";
import { setTimeout } from "node:timers/promises";
import Fastify, { type FastifyRequest } from "fastify";
import { describe, expect, onTestFinished, test } from "vitest";
import { handleError } from "../../../../lib/errors/handleError.ts";
import { readBody } from "../../../../lib/http/readBody.ts";

const STALL_MS = 150;

const collect = async (request: FastifyRequest) => {
  const chunks: Uint8Array[] = [];

  for await (const chunk of readBody(request.raw, STALL_MS)) {
    chunks.push(chunk);
  }

  return Buffer.concat(chunks).toString();
};

const startApp = async () => {
  const logLines: string[] = [];
  const app = Fastify({ logger: { level: "info", stream: { write: (line: string) => logLines.push(line) } } });
  onTestFinished(() => app.close());
  const handled = Promise.withResolvers<void>();

  app.setErrorHandler((error, request, reply) => {
    handleError(error, request, reply);
    handled.resolve();
  });

  const counted = Promise.withResolvers<string>();

  app.addContentTypeParser("application/octet-stream", (_request, payload, done) => done(null, payload));

  app.post("/count", async (request) => {
    const collecting = collect(request);
    counted.resolve(collecting);

    return collecting;
  });

  app.post("/slow", async (request) => {
    const body = await collect(request);
    await setTimeout(STALL_MS * 2);

    return body;
  });

  app.post("/early", async (request, reply) => {
    const chunks = readBody(request.raw, STALL_MS);
    await chunks.next();
    await chunks.return(undefined);

    return reply.code(422).send("too big");
  });

  const address = await app.listen({ host: "127.0.0.1", port: 0 });

  return { app, logLines, handled: handled.promise, counted: counted.promise, port: Number(new URL(address).port) };
};

const openSocket = async (port: number) => {
  const socket = connect(port, "127.0.0.1");

  onTestFinished(() => {
    socket.destroy();
  });

  await once(socket, "connect");

  const state = { received: "" };
  const closed = Promise.withResolvers<void>();
  const waiters = new Set<() => void>();

  socket.on("error", () => undefined);

  socket.on("data", (chunk) => {
    state.received += chunk;
    waiters.forEach((check) => check());
  });

  socket.once("close", () => closed.resolve());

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

const sendHead = ({ path, length }: { path: string; length: number }) =>
  `POST ${path} HTTP/1.1\r\nHost: x\r\nContent-Type: application/octet-stream\r\nContent-Length: ${length}\r\n\r\n`;

describe("readBody", () => {
  test("yields every chunk in order", async () => {
    const { port } = await startApp();
    const { socket, waitFor, state } = await openSocket(port);

    socket.write(sendHead({ path: "/count", length: 9 }));
    for (const part of ["abc", "def", "ghi"]) {
      socket.write(part);
      await setTimeout(10);
    }
    await waitFor("HTTP/1.1 200");
    await waitFor("abcdefghi");

    expect(state.received).toContain("content-length: 9");
  });

  test("a sender that stops before the first byte is cut without an answer and no request failed log", async () => {
    const { port, counted, handled, logLines } = await startApp();
    const { socket, state, closed } = await openSocket(port);
    const isRejected = expect(counted).rejects.toThrow("The request timed out.");

    socket.write(sendHead({ path: "/count", length: 10 }));
    await closed;

    await isRejected;
    await handled;

    expect(state.received).toBe("");
    expect(logLines.join("")).not.toContain("request failed");
  });

  test("a sender that stops after some bytes is cut without an answer and no request failed log", async () => {
    const { port, counted, handled, logLines } = await startApp();
    const { socket, state, closed } = await openSocket(port);
    const isRejected = expect(counted).rejects.toThrow("The request timed out.");

    socket.write(`${sendHead({ path: "/count", length: 10 })}abc`);
    await closed;

    await isRejected;
    await handled;

    expect(state.received).toBe("");
    expect(logLines.join("")).not.toContain("request failed");
  });

  test("slow but steady is not cut", async () => {
    const { port } = await startApp();
    const { socket, state, waitFor } = await openSocket(port);

    socket.write(sendHead({ path: "/count", length: 20 }));
    for (let index = 0; index < 20; index += 1) {
      socket.write("x");
      await setTimeout(STALL_MS / 10);
    }
    await waitFor("HTTP/1.1 200");
    await waitFor("x".repeat(20));

    expect(state.received).toContain("content-length: 20");
  });

  test("the stall limit is switched off when the body ends", async () => {
    const { port } = await startApp();
    const { socket, state, waitFor } = await openSocket(port);

    socket.write(`${sendHead({ path: "/slow", length: 3 })}abc`);
    await waitFor("abc");
    socket.write(`${sendHead({ path: "/count", length: 3 })}def`);
    await waitFor("def");

    expect(state.received.split("HTTP/1.1 200").length - 1).toBe(2);
  });

  test("stopping early does not cut the answer", async () => {
    const { app, port } = await startApp();
    const { socket, state, closed, waitFor } = await openSocket(port);

    socket.write(`${sendHead({ path: "/early", length: 1_000 })}abc`);
    await waitFor("too big");

    expect(state.received).toContain("HTTP/1.1 422");

    socket.destroy();
    await closed;
    await app.close();
  });
});
