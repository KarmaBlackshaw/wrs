import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { TestContext } from "vitest";

const SERVER_DIR = fileURLToPath(new URL("../../../..", import.meta.url));

type TStartServerOptions = {
  port: string;
  databaseUrl: string;
  onTestFinished: TestContext["onTestFinished"];
  nodeArgs?: string[];
  filesDir?: string;
  extraEnv?: Record<string, string>;
};

const makeServerFilesDir = (onTestFinished: TestContext["onTestFinished"]) => {
  const dir = mkdtempSync(join(tmpdir(), "wrs-server-files-"));

  onTestFinished(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  return dir;
};

export const startServer = ({ port, databaseUrl, onTestFinished, nodeArgs = [], filesDir, extraEnv }: TStartServerOptions) => {
  const env = { PATH: process.env.PATH, HOST: "127.0.0.1", PORT: port, DATABASE_URL: databaseUrl, FILES_DIR: filesDir ?? makeServerFilesDir(onTestFinished) };
  const child = spawn(process.execPath, [...nodeArgs, "src/server.ts"], { cwd: SERVER_DIR, env: { ...env, ...extraEnv } });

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
