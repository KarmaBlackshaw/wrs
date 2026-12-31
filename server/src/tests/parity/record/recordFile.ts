import { Client } from "pg";
import type { TTestFile } from "./readTestFiles.ts";
import { readNotices } from "./readNotices.ts";

const NOTICE_PREFIX = "PARITY ";
// It tests the legacy_v0 tables, which the old database here does not have.
const STOPPING_FILE = "legacy_v0.test.sql";

export const recordFile = async ({ url, file, script, triggerCount }: TTestFile & { url: string; triggerCount: number }) => {
  const client = new Client(url);
  const messages: string[] = [];

  client.on("notice", ({ message }) => {
    if (message?.startsWith(NOTICE_PREFIX)) {
      messages.push(message.slice(NOTICE_PREFIX.length));
    }
  });

  await client.connect();

  try {
    await client.query(script);
  } catch (error) {
    if (file !== STOPPING_FILE) {
      throw new Error(`${file} stopped: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
    }
  } finally {
    await client.end();
  }

  return readNotices({ file, messages, triggerCount });
};
