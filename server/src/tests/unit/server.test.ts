import { existsSync } from "node:fs";
import { mkdir, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, test } from "vitest";
import { findFreePort } from "./support/findFreePort.ts";
import { listenOnFreePort } from "./support/listenOnFreePort.ts";
import { listTree } from "./support/listTree.ts";
import { makeTempDir } from "./support/makeTempDir.ts";
import { startServer } from "./support/startServer.ts";
import { UNREACHABLE_DATABASE_URL } from "./support/unreachableDatabaseUrl.ts";
import { waitForListening } from "./support/waitForListening.ts";

const REJECT_ON_SIGWINCH =
  "data:text/javascript,process.on('SIGWINCH',()=>{Promise.reject({password:'secret-first'});Promise.reject({password:'secret-second'})})";

describe("server process", () => {
  test.concurrent.for(["SIGTERM", "SIGINT"] as const)("exits 0 on %s", { timeout: 30_000 }, async (signal, { expect, onTestFinished }) => {
    const port = await findFreePort();
    const server = startServer({ port: String(port), databaseUrl: UNREACHABLE_DATABASE_URL, onTestFinished });
    await waitForListening(server);

    const response = await fetch(`http://127.0.0.1:${port}/api/health`);
    const body = await response.json();
    server.child.kill(signal);
    const [code] = await server.closed;

    expect(response.status).toBe(503);
    expect(body).toEqual({ status: "unavailable" });
    expect(code).toBe(0);
    expect(server.output.stdout).toContain("server closing");
    expect(server.output.stdout).toContain("server closed");
    expect(server.output.stdout).not.toContain("hunter2");
  });

  test.concurrent("logs a rejected plain object by its type and none of its fields", { timeout: 30_000 }, async ({ expect, onTestFinished }) => {
    const port = await findFreePort();
    const nodeArgs = ["--import", REJECT_ON_SIGWINCH];
    const server = startServer({ port: String(port), databaseUrl: UNREACHABLE_DATABASE_URL, onTestFinished, nodeArgs });
    await waitForListening(server);

    server.child.kill("SIGWINCH");
    const [code] = await server.closed;

    expect(code).toBe(1);
    expect(`${server.output.stdout}${server.output.stderr}`).not.toContain("secret-");
    expect(server.output.stdout).toContain('"type":"object"');
    expect(server.output.stdout).toContain("second error, exiting");
  });

  test.concurrent("refuses a bad PORT without printing the value", { timeout: 30_000 }, async ({ expect, onTestFinished }) => {
    const server = startServer({ port: "hunter2", databaseUrl: UNREACHABLE_DATABASE_URL, onTestFinished });

    const [code] = await server.closed;

    expect(code).toBe(1);
    expect(server.output.stderr).toBe("The server did not start. Fix these environment variables:\n  PORT: must be a whole number from 1 to 65535\n");
    expect(server.output.stdout).toBe("");
    expect(server.output.stderr).not.toContain("hunter2");
  });

  test("refuses to start when the FILES_DIR folder does not exist", { timeout: 30_000 }, async ({ expect, onTestFinished }) => {
    const filesDir = join(await makeTempDir(), "missing");
    const port = await findFreePort();
    const server = startServer({ port: String(port), databaseUrl: UNREACHABLE_DATABASE_URL, filesDir, onTestFinished });

    const [code] = await server.closed;

    expect(code).toBe(1);
    expect(server.output.stderr).toContain(`FILES_DIR: the folder ${filesDir} does not exist.`);
    expect(existsSync(filesDir)).toBe(false);
  });

  test("makes tmp in FILES_DIR and removes an old leftover before it listens", { timeout: 30_000 }, async ({ expect, onTestFinished }) => {
    const filesDir = await makeTempDir();
    const emptyDir = await makeTempDir();
    const longAgo = new Date("2020-01-01T00:00:00.000Z");
    const leftover = join(filesDir, "tmp", "7a1e0c52-0b0d-4c1e-9d3a-5f0000000001.part");
    await mkdir(join(filesDir, "tmp"));
    await writeFile(leftover, "x");
    await utimes(leftover, longAgo, longAgo);

    for (const dir of [filesDir, emptyDir]) {
      const port = await findFreePort();
      const server = startServer({ port: String(port), databaseUrl: UNREACHABLE_DATABASE_URL, filesDir: dir, onTestFinished });
      await waitForListening(server);
    }

    const tree = await listTree(join(filesDir, "tmp"));

    expect(tree).toEqual([]);
    expect(existsSync(join(emptyDir, "tmp"))).toBe(true);
  });

  test.concurrent("exits 1 when the port is busy", { timeout: 30_000 }, async ({ expect, onTestFinished }) => {
    const { holder, port } = await listenOnFreePort();

    onTestFinished(() => {
      holder.close();
    });

    const server = startServer({ port: String(port), databaseUrl: UNREACHABLE_DATABASE_URL, onTestFinished });

    const [code] = await server.closed;

    expect(code).toBe(1);
    expect(server.output.stdout).toContain("EADDRINUSE");
  });
});
