import type { TRpcKind } from "@wrs/contract/rpc/kinds";
import { sql } from "kysely";
import { describe, expect, inject, test } from "vitest";
import { runInTransaction } from "../../db/runInTransaction.ts";
import { openOwnDb } from "./support/openOwnDb.ts";

const MODES: { kind: TRpcKind; isolation: string; readOnlySetting: string }[] = [
  { kind: "read", isolation: "repeatable read", readOnlySetting: "on" },
  { kind: "write", isolation: "read committed", readOnlySetting: "off" },
  { kind: "quote", isolation: "read committed", readOnlySetting: "off" },
  { kind: "push", isolation: "read committed", readOnlySetting: "off" },
];

const toSerializableByDefaultUrl = (databaseUrl: string) => {
  const url = new URL(databaseUrl);
  url.searchParams.set("options", "-c default_transaction_isolation=serializable");

  return url.href;
};

describe("runInTransaction", () => {
  test.each(MODES)("runs a $kind as $isolation with read only $readOnlySetting", async ({ kind, isolation, readOnlySetting }) => {
    const db = openOwnDb(toSerializableByDefaultUrl(inject("nodeUrl")));

    const modes = await runInTransaction({
      db,
      kind,
      run: async (trx) => {
        const { rows } = await sql`
          select current_setting('transaction_isolation') as isolation, current_setting('transaction_read_only') as "readOnlySetting"
        `.execute(trx);

        return rows;
      },
    });

    expect(modes).toEqual([{ isolation, readOnlySetting }]);
  });
});
