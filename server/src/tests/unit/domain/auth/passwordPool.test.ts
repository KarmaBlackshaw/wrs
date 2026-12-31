import { spawn } from "node:child_process";
import { once } from "node:events";
import { text } from "node:stream/consumers";
import { fileURLToPath } from "node:url";
import { getRounds, hashSync } from "bcryptjs";
import { describe, expect, onTestFinished, test, vi } from "vitest";
import { PASSWORD_COST, PASSWORD_QUEUE_LIMIT } from "../../../../constants/auth.ts";
import { hashPassword } from "../../../../domain/auth/hashPassword.ts";
import { passwordPool } from "../../../../domain/auth/passwordPool.ts";
import { verifyPassword } from "../../../../domain/auth/verifyPassword.ts";

const SERVER_DIR = fileURLToPath(new URL("../../../../..", import.meta.url));

const EXIT_SCRIPT = `
  const { hashPassword } = await import("./src/domain/auth/hashPassword.ts");
  const passwordHash = await hashPassword("wrs12345");
  process.stdout.write(passwordHash.slice(0, 7));
`;

const HANG_TIMEOUT_MS = 300_000;

const RUNNING_TASKS = 1;

const REFUSED_TASKS = 3;

const BUSY = { statusCode: 503, body: { code: "internal", message: "The server is busy. Try again." } };

const CHEAP_HASH = hashSync("wrs12345", 6);

describe("the password pool", { timeout: HANG_TIMEOUT_MS }, () => {
  test("hashes a password at cost 12", async () => {
    const passwordHash = await hashPassword("wrs12345");

    expect(getRounds(passwordHash)).toBe(PASSWORD_COST);
    expect(PASSWORD_COST).toBe(12);
  });

  test("runs one password check as one task, in one thread", async () => {
    const run = vi.spyOn(passwordPool, "run");
    onTestFinished(() => run.mockRestore());

    const results = await Promise.all([verifyPassword({ password: "wrong", hash: CHEAP_HASH }), verifyPassword({ password: "wrs12345", hash: undefined })]);

    expect(results).toEqual([false, false]);
    expect(run).toHaveBeenCalledTimes(2);
    expect(passwordPool.options.maxThreads).toBe(1);
  });

  test("finishes parallel checks in the order they were asked for", async () => {
    const asked = Array.from({ length: 8 }, (_, index) => index);
    const finished: number[] = [];

    await Promise.all(
      asked.map(async (index) => {
        await verifyPassword({ password: "wrs12345", hash: CHEAP_HASH });
        finished.push(index);
      })
    );

    expect(finished).toEqual(asked);
  });

  test("refuses a check with 503 once 20 wait for the worker", async () => {
    const accepted = RUNNING_TASKS + PASSWORD_QUEUE_LIMIT;

    const results = await Promise.allSettled(
      Array.from({ length: accepted + REFUSED_TASKS }, () => verifyPassword({ password: "wrs12345", hash: CHEAP_HASH }))
    );

    const fulfilled = results.filter((result) => result.status === "fulfilled");
    const refusals = results.flatMap((result) => (result.status === "rejected" ? [result.reason] : []));
    expect(fulfilled).toHaveLength(accepted);
    expect(refusals).toHaveLength(REFUSED_TASKS);
    expect(refusals[0]).toMatchObject(BUSY);
    expect(PASSWORD_QUEUE_LIMIT).toBe(20);
  });

  test("lets the process exit when its work is done", { timeout: 30_000 }, async () => {
    const child = spawn(process.execPath, ["--input-type=module", "-e", EXIT_SCRIPT], { cwd: SERVER_DIR, timeout: 20_000 });
    const output = text(child.stdout);

    const [code] = await once(child, "close");

    expect(code).toBe(0);
    await expect(output).resolves.toBe("$2b$12$");
  });
});
