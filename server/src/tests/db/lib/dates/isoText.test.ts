import { sql } from "kysely";
import { describe, expect, inject, test } from "vitest";
import { isoText } from "../../../../lib/dates/isoText.ts";
import { openOwnDb } from "../../support/openOwnDb.ts";

const INSTANT = "2026-01-01T16:30:00.123Z";

describe("isoText", () => {
  test("writes the UTC time when the session is in another time zone", async () => {
    const db = openOwnDb(inject("nodeUrl"));

    const row = await db.transaction().execute(async (trx) => {
      await sql`set local time zone 'Asia/Manila'`.execute(trx);

      return trx.selectNoFrom(isoText(sql<Date>`${INSTANT}::timestamptz`).as("text")).executeTakeFirstOrThrow();
    });

    expect(row).toEqual({ text: INSTANT });
  });
});
