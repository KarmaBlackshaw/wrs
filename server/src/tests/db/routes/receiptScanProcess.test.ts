import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test, type TestContext } from "vitest";
import { findFreePort } from "../../unit/support/findFreePort.ts";
import { JPEG_BYTES } from "../../unit/support/sampleBytes.ts";
import { startServer } from "../../unit/support/startServer.ts";
import { toGeminiPayload } from "../../unit/support/toGeminiPayload.ts";
import { waitForListening } from "../../unit/support/waitForListening.ts";
import { insertFile } from "../support/insertFile.ts";
import { insertFileObject } from "../support/insertFileObject.ts";
import { openSeededDb } from "../support/openSeededDb.ts";
import { readEmployeeId } from "../support/readEmployeeId.ts";
import { SEEDED_PASSWORD } from "../support/seededPassword.ts";
import { writeStoredFile } from "../support/writeStoredFile.ts";

type TScanOptions = { onTestFinished: TestContext["onTestFinished"]; extraEnv?: Record<string, string> };

const FILE_ID = "00000000-0000-4000-8000-00000f500001";

const KEY = "test-key-not-real";

const ANSWER = toGeminiPayload(JSON.stringify({ merchant: "Shop", date: "2026-03-10", total: 1, tax: null }));

const STUB = `globalThis.fetch = async (url, init) => {
  process.stdout.write(JSON.stringify({ stubbed: url, isKeySent: init.headers["x-goog-api-key"] === "${KEY}" }) + "\\n");
  return new Response(${JSON.stringify(ANSWER)});
};`;

const NODE_ARGS = ["--import", `data:text/javascript,${encodeURIComponent(STUB)}`];

let opened: Awaited<ReturnType<typeof openSeededDb>>;
let filesDir: string;

const scanThroughProcess = async ({ onTestFinished, extraEnv }: TScanOptions) => {
  const port = await findFreePort();
  const server = startServer({ port: String(port), databaseUrl: opened.url, filesDir, nodeArgs: NODE_ARGS, extraEnv, onTestFinished });
  await waitForListening(server);
  const origin = `http://127.0.0.1:${port}`;
  const headers = { "content-type": "application/json" };
  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers, body: JSON.stringify({ username: "owner", password: SEEDED_PASSWORD }) });

  const cookie = login.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");

  const response = await fetch(`${origin}/api/receipts/scan`, {
    method: "POST",
    headers: { ...headers, cookie, "x-workspace": "owner" },
    body: JSON.stringify({ fileId: FILE_ID }),
  });
  const body: unknown = await response.json();
  server.child.kill("SIGTERM");
  await server.closed;

  return { status: response.status, body, output: `${server.output.stdout}${server.output.stderr}` };
};

beforeAll(async () => {
  opened = await openSeededDb();
  filesDir = await mkdtemp(join(tmpdir(), "wrs-scan-process-"));
  const uploadedBy = await readEmployeeId({ db: opened.db, username: "owner" });
  await writeStoredFile({ filesDir, id: FILE_ID, bytes: JPEG_BYTES });
  await insertFileObject({ db: opened.db, id: FILE_ID, uploadedBy, mime: "image/jpeg", size: JPEG_BYTES.length });
  await insertFile({ db: opened.db, id: FILE_ID, uploadedBy, mime: "image/jpeg", size: JPEG_BYTES.length });
});

afterAll(async () => {
  await opened.db.destroy();
  await rm(filesDir, { recursive: true, force: true });
});

describe("receipt scanning in the server process", () => {
  test("starts without a key and answers that scanning is not set up", { timeout: 30_000 }, async ({ onTestFinished }) => {
    const { status, body, output } = await scanThroughProcess({ onTestFinished, extraEnv: { GEMINI_API_KEY: "" } });

    expect(status).toBe(503);
    expect(body).toEqual({ code: "receipt.scan_unavailable", message: "Receipt scanning isn't set up." });
    expect(output).not.toContain("stubbed");
  });

  test.for<{ name: string; extraEnv: Record<string, string>; model: string }>([
    { name: "the default model", extraEnv: { GEMINI_API_KEY: KEY }, model: "gemini-4-hydrogen" },
    { name: "the chosen model", extraEnv: { GEMINI_API_KEY: KEY, RECEIPT_OCR_MODEL: "gemini-test" }, model: "gemini-test" },
  ])("with a key asks $name and never prints the key", { timeout: 30_000 }, async ({ extraEnv, model }, { onTestFinished }) => {
    const { status, output } = await scanThroughProcess({ onTestFinished, extraEnv });

    expect(status).toBe(200);
    expect(output).toContain(`"stubbed":"https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent","isKeySent":true`);
    expect(output).not.toContain(KEY);
  });
});
