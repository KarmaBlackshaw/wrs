import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { describe, test, type TestContext } from "vitest";

const SERVER_DIR = fileURLToPath(new URL("../../..", import.meta.url));

const listenOnFreePort = async () => {
  const holder = createServer();
  holder.listen(0, "127.0.0.1");
  await once(holder, "listening");
  const address = holder.address();

  if (address == null || typeof address === "string") {
    throw new Error("No port was given.");
  }

  return { holder, port: address.port };
};

const findFreePort = async () => {
  const { holder, port } = await listenOnFreePort();
  holder.close();
  await once(holder, "close");

  return port;
};

const startServer = (port: string, onTestFinished: TestContext["onTestFinished"]) => {
  const child = spawn(process.execPath, ["src/server.ts"], { cwd: SERVER_DIR, env: { PATH: process.env.PATH, HOST: "127.0.0.1", PORT: port } });

  onTestFinished(() => {
    child.kill("SIGKILL");
  });

  const output = { stdout: "", stderr: "" };

  child.stdout.on("data", (chunk) => {
    output.stdout += chunk;
  });

  child.stderr.on("data", (chunk) => {
    output.stderr += chunk;
  });

  const closed = once(child, "close");

  return { child, output, closed };
};

const waitForListening = ({ child, output }: ReturnType<typeof startServer>) =>
  new Promise<void>((resolve, reject) => {
    child.stdout.on("data", () => {
      if (output.stdout.includes("Server listening at")) {
        resolve();
      }
    });

    child.on("close", () => {
      reject(new Error(`The server closed before it listened.\n${output.stdout}${output.stderr}`));
    });
  });

describe("server process", () => {
  test.concurrent.for(["SIGTERM", "SIGINT"] as const)("exits 0 on %s", { timeout: 30_000 }, async (signal, { expect, onTestFinished }) => {
    const port = await findFreePort();
    const server = startServer(String(port), onTestFinished);
    await waitForListening(server);

    const response = await fetch(`http://127.0.0.1:${port}/api/health`);
    const body = await response.json();
    server.child.kill(signal);
    const [code] = await server.closed;

    expect(body).toEqual({ status: "ok" });
    expect(code).toBe(0);
    expect(server.output.stdout).toContain("server closing");
    expect(server.output.stdout).toContain("server closed");
  });

  test.concurrent("refuses a bad PORT without printing the value", { timeout: 30_000 }, async ({ expect, onTestFinished }) => {
    const server = startServer("hunter2", onTestFinished);

    const [code] = await server.closed;

    expect(code).toBe(1);
    expect(server.output.stderr).toBe("The server did not start. Fix these environment variables:\n  PORT: must be a whole number from 1 to 65535\n");
    expect(server.output.stdout).toBe("");
    expect(server.output.stderr).not.toContain("hunter2");
  });

  test.concurrent("exits 1 when the port is busy", { timeout: 30_000 }, async ({ expect, onTestFinished }) => {
    const { holder, port } = await listenOnFreePort();

    onTestFinished(() => {
      holder.close();
    });

    const server = startServer(String(port), onTestFinished);

    const [code] = await server.closed;

    expect(code).toBe(1);
    expect(server.output.stdout).toContain("EADDRINUSE");
  });
});
