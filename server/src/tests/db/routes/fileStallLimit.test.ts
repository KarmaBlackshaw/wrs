import { once } from "node:events";
import { connect } from "node:net";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, onTestFinished, test, vi } from "vitest";
import type * as FileConstants from "../../../constants/file.ts";
import { TEMP_DIR } from "../../../constants/file.ts";
import { listTree } from "../../unit/support/listTree.ts";
import { PNG_BYTES } from "../../unit/support/sampleBytes.ts";
import { logInCookies } from "../support/logInCookies.ts";
import { openFilesApp } from "../support/openFilesApp.ts";
import { toCookieHeader } from "../support/toCookieHeader.ts";

const ID = "00000000-0000-4000-8000-00000f300001";

const CLOSE_LIMIT_MS = 10_000;

vi.mock("../../../constants/file.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof FileConstants>();

  return { ...actual, UPLOAD_STALL_MS: 200 };
});

let opened: Awaited<ReturnType<typeof openFilesApp>>;
let ownerCookies: Record<string, string>;

beforeAll(async () => {
  opened = await openFilesApp();
  ownerCookies = await logInCookies({ app: opened.app, username: "owner" });
});

afterAll(async () => {
  await opened.close();
});

describe("stall limit of the real upload route", () => {
  test("half a body closes the connection without an answer and stores nothing", { timeout: CLOSE_LIMIT_MS }, async () => {
    const socket = connect({ host: "127.0.0.1", port: opened.port });
    const received: string[] = [];

    onTestFinished(() => {
      socket.destroy();
    });

    socket.on("data", (chunk: Buffer) => {
      received.push(chunk.toString());
    });

    await once(socket, "connect");
    const closed = once(socket, "close");

    const head = [
      `POST /api/files/${ID} HTTP/1.1`,
      "Host: x",
      `Cookie: ${toCookieHeader(ownerCookies)}`,
      "Content-Type: image/png",
      `Content-Length: ${PNG_BYTES.length * 2}`,
    ];

    socket.write(`${head.join("\r\n")}\r\n\r\n`);
    socket.write(PNG_BYTES);
    await closed;

    expect(received).toEqual([]);

    await vi.waitFor(async () => {
      const tmp = await listTree(join(opened.filesDir, TEMP_DIR));
      expect(tmp).toEqual([]);
    });

    const row = await opened.db.selectFrom("file_objects").select("id").where("id", "=", ID).executeTakeFirst();

    expect(row).toBeUndefined();
  });
});
