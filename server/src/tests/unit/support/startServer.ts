import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import type { TestContext } from "vitest";

const SERVER_DIR = fileURLToPath(new URL("../../../..", import.meta.url));

type TStartServerOptions = { port: string; databaseUrl: string; onTestFinished: TestContext["onTestFinished"]; nodeArgs?: string[] };

export const startServer = ({ port, databaseUrl, onTestFinished, nodeArgs = [] }: TStartServerOptions) => {
  const env = { PATH: process.env.PATH, HOST: "127.0.0.1", PORT: port, DATABASE_URL: databaseUrl };
  const child = spawn(process.execPath, [...nodeArgs, "src/server.ts"], { cwd: SERVER_DIR, env });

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
